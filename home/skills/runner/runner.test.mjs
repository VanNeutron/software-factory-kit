// The backlog runner (runner.mjs) with a fake `claude` command: no network, no real session.
// Run: node --test home/skills/runner/runner.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseQueue, setStatus, acquireLock, ensureState, applyResult, loop as runLoop, waitForEvent, treeRssKb, withBrowserLock, docsNeed, checkNightly, newestNightly, failedTests, otherRunners, memoryRoots, logFacts, hostConfig, projectConfig } from './runner.mjs';

const QUEUE = '# Runner queue\n\n## [open] a1: The first item\nDone when: x.\n\n## [open] b2: The second item\nDone when: y.\n\n## [done] c3: An old item\n';

const PROJECT = { name: 'Test', portEnv: 'APP_PORT', portBase: 8810, portStep: 10, nightlyWorkflow: 'tests.yml', docsFiles: ['docs/backlog.md', 'docs/HANDOVER.md'], docsSizeTest: 'tests/docs-size.test.js' };

// One session at a time, as the tests of the order need. RUN-12 tests more than one.
const loop = (o = {}) => runLoop({ PARALLEL: 1, ...o });

// The fake session. FAKE_MODE says what it does with its item (the id is in the prompt); FAKE_MODE_<id> says it
// for one item. FAKE_DOCS 'need' or 'none' adds a "Docs need" line to the note.
const FAKE = `#!/usr/bin/env node
const fs = require('fs'); const path = require('path');
const id = process.argv[process.argv.indexOf('-p') + 1].match(/Your item is "([^"]+)"/)[1];
const dir = process.env.RUNNER_STATE_DIR; const mode = process.env['FAKE_MODE_' + id] || process.env.FAKE_MODE;
const q = path.join(dir, 'queue.md');
const docs = { need: '  Docs need: backlog X1 gets the result of ' + id + '.\\n', none: '  Docs need: none\\n' }[process.env.FAKE_DOCS] || '';
const mark = (st) => fs.writeFileSync(path.join(dir, 'results', id + '.md'), 'status: ' + st + '\\n- the note of ' + id + '\\n' + docs + (st === 'blocked' ? '--- question\\nQuestion: which one for ' + id + '?\\n' : ''));
if (mode === 'pair') { fs.appendFileSync(path.join(dir, 'events.txt'), 'start ' + id + ' ' + process.cwd() + ' ' + process.env.APP_PORT + ' ' + process.env.RUNNER_STATE_DIR + '\\n'); setTimeout(() => { fs.appendFileSync(path.join(dir, 'events.txt'), 'end ' + id + '\\n'); mark('done'); }, 400); }
fs.appendFileSync(path.join(dir, 'calls.txt'), id + ' ' + process.argv.join(' ') + '\\n');
if (id === 'docs-session') fs.writeFileSync(path.join(dir, 'docs-prompt.txt'), process.argv[process.argv.indexOf('-p') + 1]);
if (mode === 'done') mark('done');
if (mode === 'block') mark('blocked');
if (mode === 'direct') fs.writeFileSync(q, fs.readFileSync(q, 'utf8').replace('## [open] ' + id + ':', '## [done] ' + id + ':'));
if (mode === 'auth') console.log(JSON.stringify({ type: 'result', is_error: true, result: 'Failed to authenticate: OAuth session expired' }));
if (mode === 'sleep') setTimeout(() => {}, 60000);
if (mode === 'slow') { fs.appendFileSync(path.join(dir, 'events.txt'), 'start ' + id + '\\n'); setTimeout(() => { fs.appendFileSync(path.join(dir, 'events.txt'), 'end ' + id + '\\n'); mark('done'); }, 1500); }
if (mode === 'merge') fs.writeFileSync(path.join(dir, 'results', id + '.md'), 'status: done\\n- the note of ' + id + '\\n');
`;

// The fake \`gh\`: it prints gh-runs.json of the state folder for \`run list\` and gh-log.txt for \`run view --log-failed\`.
// A shell script, not Node.js: the runner reads it at each start, and a slow start changes the timing of the other tests.
const FAKE_GH = `#!/bin/sh
echo "$*" >> "$RUNNER_STATE_DIR/gh-calls.txt"
if [ "$2" = list ]; then exec cat "$RUNNER_STATE_DIR/gh-runs.json"; else exec cat "$RUNNER_STATE_DIR/gh-log.txt"; fi
`;

function setup(mode, docs = '', modes = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'runner-'));
  for (const k of Object.keys(process.env)) if (k.startsWith('FAKE_MODE_')) delete process.env[k];
  for (const [id, m] of Object.entries(modes)) process.env[`FAKE_MODE_${id}`] = m;
  process.env.FAKE_DOCS = docs;
  const bin = path.join(dir, 'fake-claude');
  fs.writeFileSync(bin, FAKE, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'fake-gh'), FAKE_GH, { mode: 0o755 });
  process.env.RUNNER_STATE_DIR = dir; process.env.RUNNER_CLAUDE_BIN = bin; process.env.FAKE_MODE = mode;
  process.env.RUNNER_GH_BIN = path.join(dir, 'fake-gh');
  // A project folder with its settings, and a machine budget that no test process reaches.
  const project = path.join(dir, 'project');
  fs.mkdirSync(path.join(project, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(project, '.claude', 'runner.json'), JSON.stringify(PROJECT));
  fs.writeFileSync(path.join(dir, 'host.json'), JSON.stringify({ parallel: 1, memoryTargetGb: 1e6, memoryCeilingGb: 1e6 }));
  process.env.RUNNER_ROOT = project; process.env.RUNNER_HOST_CONFIG = path.join(dir, 'host.json');
  ensureState();
  fs.writeFileSync(path.join(dir, 'queue.md'), QUEUE);
  const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8');
  return { dir, read, calls: () => (fs.existsSync(path.join(dir, 'calls.txt')) ? read('calls.txt').trim().split('\n') : []) };
}

test('RUN-1 the queue parser reads each mark, and setStatus changes one item only', () => {
  assert.deepEqual(parseQueue(QUEUE).map((i) => `${i.id}=${i.status}`), ['a1=open', 'b2=open', 'c3=done']);
  const after = parseQueue(setStatus(QUEUE, 'b2', 'blocked'));
  assert.deepEqual(after.map((i) => i.status), ['open', 'blocked', 'done']);
  assert.equal(after[1].title, 'The second item');
});

test('RUN-2 one session for each open item, in order, then the stop "no open item"', async () => {
  const t = setup('done');
  assert.equal(await loop(), 'the queue has no open item');
  assert.deepEqual(t.calls().map((c) => c.split(' ')[0]), ['a1', 'b2']);
  assert.match(t.calls()[0], /--permission-mode auto --permission-prompts none --strict-mcp-config/);
  assert.deepEqual(parseQueue(t.read('queue.md')).map((i) => i.status), ['done', 'done', 'done']);
  assert.equal(fs.readdirSync(path.join(t.dir, 'logs')).filter((f) => f.startsWith('run-')).length, 2);
  assert.ok(!fs.existsSync(path.join(t.dir, 'runner.pid')), 'the lock is released');
});

test('RUN-3 an item that two sessions did not change is blocked by the runner, with an entry in BLOCKED.md', async () => {
  const t = setup('nothing');
  assert.equal(await loop({ MAX_FAILURES_IN_A_ROW: 9 }), 'each remaining item is blocked');
  assert.deepEqual(t.calls().map((c) => c.split(' ')[0]), ['a1', 'a1', 'b2', 'b2']);
  assert.deepEqual(parseQueue(t.read('queue.md')).map((i) => i.status), ['blocked', 'blocked', 'done']);
  assert.match(t.read('BLOCKED.md'), /## a1: The first item/);
  assert.match(t.read('BLOCKED.md'), /## b2: The second item/);
});

test('RUN-4 the runner stops after the limit of failures in a row, and after the limit of sessions', async () => {
  let t = setup('nothing');
  assert.equal(await loop({ MAX_FAILURES_IN_A_ROW: 1 }), '1 sessions in a row changed no item');
  assert.equal(t.calls().length, 1);
  t = setup('done');
  assert.equal(await loop({ MAX_RUNS: 1 }), 'the limit of 1 sessions');
  assert.equal(t.calls().length, 1);
  assert.deepEqual(parseQueue(t.read('queue.md')).map((i) => i.status), ['done', 'open', 'done']);
});

test('RUN-5 a session that blocks its item does not count as a failure, and the next item starts', async () => {
  const t = setup('block');
  assert.equal(await loop({ MAX_FAILURES_IN_A_ROW: 1 }), 'each remaining item is blocked');
  assert.deepEqual(t.calls().map((c) => c.split(' ')[0]), ['a1', 'b2']);
  assert.match(t.read('BLOCKED.md'), /## a1: The first item\nQuestion: which one for a1\?/);
  assert.match(t.read('PROGRESS.md'), /^- \d{4}-\d\d-\d\d \d\d:\d\d, the note of b2$/m);
});

test('RUN-6 a second runner does not start while the first one holds the lock; a dead lock is replaced', async () => {
  const t = setup('done');
  assert.equal(acquireLock(process.pid), true);
  assert.equal(await loop(), 'another runner is active');
  assert.equal(t.calls().length, 0, 'the second runner started no session');
  assert.deepEqual(parseQueue(t.read('queue.md')).map((i) => i.status), ['open', 'open', 'done']);
  fs.writeFileSync(path.join(t.dir, 'runner.pid'), '999999999');
  assert.equal(await loop(), 'the queue has no open item');
});

test('RUN-7 a session over the time limit is stopped and counts as a failure', async () => {
  const t = setup('sleep');
  const t0 = Date.now();
  assert.match(await loop({ RUN_TIME_LIMIT_MIN: 0.005, MAX_FAILURES_IN_A_ROW: 1 }), /in a row changed no item/);
  assert.ok(Date.now() - t0 < 20000, 'the runner did not wait for the session');
  assert.match(t.read('PROGRESS.md'), /did not change item a1 \(the time limit\)/);
});

test('RUN-8 a session that is not signed in stops the runner at once', async () => {
  const t = setup('auth');
  assert.match(await loop(), /not signed in/);
  assert.equal(t.calls().length, 1);
});

test('RUN-9 the STOP file stops the runner before the next session', async () => {
  const t = setup('done');
  fs.writeFileSync(path.join(t.dir, 'STOP'), '');
  assert.equal(await loop(), 'the owner stopped it');
  assert.equal(t.calls().length, 0);
  assert.ok(!fs.existsSync(path.join(t.dir, 'STOP')));
});

test('RUN-10 wait returns when an item becomes blocked while the runner is active, and when the runner is not active', async () => {
  const t = setup('done');
  assert.match(await waitForEvent(20, 0), /^STOPPED: the runner is not active/);
  assert.equal(acquireLock(process.pid), true);
  setTimeout(() => fs.writeFileSync(path.join(t.dir, 'queue.md'), setStatus(t.read('queue.md'), 'b2', 'blocked')), 100);
  const t0 = Date.now();
  assert.match(await waitForEvent(20, 0), /^BLOCKED: b2\. .*The runner is still active\./);
  assert.ok(Date.now() - t0 >= 90, 'wait did not return before the item was blocked');
  fs.rmSync(path.join(t.dir, 'runner.pid'));
  fs.writeFileSync(path.join(t.dir, 'status.json'), JSON.stringify({ state: 'stopped', reason: 'the queue has no open item' }));
  assert.match(await waitForEvent(20, 0), /^STOPPED: the queue has no open item\./);
  // One line for each item that became done during the wait, after the line of the event.
  assert.equal(acquireLock(process.pid), true);
  setTimeout(() => {
    fs.writeFileSync(path.join(t.dir, 'queue.md'), setStatus(t.read('queue.md'), 'a1', 'done'));
    fs.rmSync(path.join(t.dir, 'runner.pid'));
  }, 100);
  const lines = (await waitForEvent(20, 0)).split('\n');
  assert.match(lines[0], /^STOPPED: /);
  assert.deepEqual(lines.slice(1), ['DONE: a1.'], 'c3 was done before the wait');
});

test('RUN-11 a lock with the number of a live process but another start time is an old lock: the runner replaces it', async () => {
  const t = setup('done');
  fs.writeFileSync(path.join(t.dir, 'runner.pid'), `${process.pid} Thu Jan  1 00:00:00 1970`);
  assert.equal(await loop(), 'the queue has no open item');
  assert.equal(t.calls().length, 2);
});

test('RUN-12 two sessions run at the same time, each in its own folder and with its own test ports', async () => {
  const t = setup('pair');
  assert.equal(await runLoop({ PARALLEL: 2 }), 'the queue has no open item');
  const ev = t.read('events.txt').trim().split('\n').map((l) => l.split(' '));
  assert.deepEqual(ev.map((e) => e[0]), ['start', 'start', 'end', 'end'], 'the second session started before the first one ended');
  const [a, b] = ev.slice(0, 2);
  assert.notEqual(a[2], b[2], 'two folders');
  assert.ok(a[2].endsWith(path.join('worktrees', a[1])) && b[2].endsWith(path.join('worktrees', b[1])));
  assert.deepEqual([a[3], b[3]].sort(), ['8810', '8820']);
  assert.deepEqual([a[4], b[4]], [t.dir, t.dir], 'each session gets the state folder of the runner, for the one browser lock');
  assert.deepEqual(parseQueue(t.read('queue.md')).map((i) => i.status), ['done', 'done', 'done']);
  assert.ok(!fs.existsSync(path.join(t.dir, 'worktrees', 'a1')), 'the folder of a done item is removed');
  assert.match(t.read('PROGRESS.md'), /^- \d{4}-\d\d-\d\d \d\d:\d\d, the note of a1$/m);
});

test('RUN-13 with PARALLEL 1 the second session starts only after the first one ended', async () => {
  const t = setup('pair');
  assert.equal(await loop(), 'the queue has no open item');
  assert.deepEqual(t.read('events.txt').trim().split('\n').map((l) => l.split(' ')[0]), ['start', 'end', 'start', 'end']);
});

test('RUN-14 above the memory limit the runner stops each session and itself', async () => {
  const t = setup('sleep');
  const t0 = Date.now();
  assert.match(await runLoop({ PARALLEL: 2, MEMORY_LIMIT_GB: 0.000001, MEMORY_CHECK_S: 0.2 }), /GB of memory, above the limit/);
  assert.ok(Date.now() - t0 < 20000, 'the runner did not wait for the sessions');
  assert.ok(t.calls().length <= 1, 'the second session did not start: the runner measures before each start');
  assert.deepEqual(parseQueue(t.read('queue.md')).map((i) => i.status), ['open', 'open', 'done']);
  // rows: [pid, ppid, pgid, rss]. 10 is a session; 11 is its child; 12 lost its parent but is in the group of 10;
  // 13 is a shell with its own group; 14 lost its parent but is in the group of 13; 20 is another program.
  const groups = new Set();
  assert.equal(treeRssKb([[10, 1, 10, 100], [11, 10, 10, 20], [12, 1, 10, 3], [13, 11, 13, 4000], [14, 1, 13, 7], [20, 1, 20, 50000]], [10], groups), 4130);
  assert.equal(treeRssKb([[14, 1, 13, 7], [20, 1, 20, 50000]], [], groups), 7, 'a server that stays after its session is still counted');
});

test('RUN-15 a session that changes the queue file itself is still read (the old way)', async () => {
  const t = setup('direct');
  assert.equal(await loop(), 'the queue has no open item');
  assert.equal(t.calls().length, 2);
});

test('RUN-16 the browser lock: a second command waits for the first; the lock of a dead process is replaced', async () => {
  const t = setup('done');
  const out = path.join(t.dir, 'order.txt');
  const cmd = (name, ms) => ['node', '-e', `const fs=require('fs');fs.appendFileSync(${JSON.stringify(out)},'start ${name}\\n');setTimeout(()=>fs.appendFileSync(${JSON.stringify(out)},'end ${name}\\n'),${ms})`];
  const first = withBrowserLock(cmd('a', 300), 20);
  await new Promise((res) => setTimeout(res, 50));
  assert.deepEqual(await Promise.all([first, withBrowserLock(cmd('b', 10), 20)]), [0, 0]);
  assert.deepEqual(t.read('order.txt').trim().split('\n'), ['start a', 'end a', 'start b', 'end b']);
  const lock = path.join(t.dir, 'registry', 'browser.lock'); // in the folder of the machine: one heavy run for all projects
  fs.mkdirSync(lock); fs.writeFileSync(path.join(lock, 'pid'), '999999999');
  assert.equal(await withBrowserLock(['node', '-e', 'process.exit(3)'], 20), 3);
  assert.ok(!fs.existsSync(lock), 'the lock is released');
  assert.deepEqual(otherRunners(), [], 'the lock folder is not a runner');
});

test('RUN-17 the runner writes the time of its own clock (local time) at the start of each note', () => {
  const t = setup('done');
  const oldTz = process.env.TZ;
  process.env.TZ = 'Asia/Kolkata'; // UTC+5:30, so a UTC time and a local time are not the same
  try {
    const p2 = (n) => String(n).padStart(2, '0');
    const clock = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
    const copy = (id, text) => {
      fs.writeFileSync(path.join(t.dir, 'results', `${id}.md`), text);
      const before = clock(); applyResult({ id, title: 'x' }); const after = clock();
      const line = t.read('PROGRESS.md').trim().split('\n').filter((l) => l.startsWith('- ')).pop();
      const time = line.slice(2, 18);
      assert.ok(time === before || time === after, `the note starts with the runner time: ${line}`);
      return line;
    };
    // A wrong time from the session (hours after the real time) is replaced; the rest of the note stays.
    const wrong = copy('a1', 'status: done\n- 1999-01-02 23:59, a1, tier Normal: the result.\n  The second line.\n');
    assert.match(wrong, /^- \d{4}-\d\d-\d\d \d\d:\d\d, a1, tier Normal: the result\.$/);
    assert.ok(!t.read('PROGRESS.md').includes('1999-01-02 23:59'), 'the time of the session is gone');
    assert.match(t.read('PROGRESS.md'), /tier Normal: the result\.\n {2}The second line\.\n/);
    // A note with no time gets the runner time; a blocked note keeps its question in BLOCKED.md.
    const plain = copy('b2', 'status: blocked\n- b2, tier Light: blocked.\n--- question\nWhich one?\n');
    assert.match(plain, /^- \d{4}-\d\d-\d\d \d\d:\d\d, b2, tier Light: blocked\.$/);
    assert.match(t.read('BLOCKED.md'), /## b2: x\nWhich one\?\n/);
    assert.deepEqual(parseQueue(t.read('queue.md')).map((i) => i.status), ['done', 'blocked', 'done']);
  } finally {
    if (oldTz === undefined) delete process.env.TZ; else process.env.TZ = oldTz;
  }
});

const docsCalls = (t) => t.calls().filter((c) => c.startsWith('docs-session '));

test('RUN-18 the docs session: one more session at the end of a run that emptied the queue, alone, with the "Docs need" lines and the notes', async () => {
  const t = setup('pair', 'need');
  assert.equal(await runLoop({ PARALLEL: 2 }), 'the queue has no open item');
  const ev = t.read('events.txt').trim().split('\n').map((l) => l.split(' '));
  assert.deepEqual(ev.map((e) => `${e[0]} ${e[1]}`).slice(4), ['start docs-session', 'end docs-session'], 'the docs session starts after each session ended');
  assert.equal(ev.filter((e) => e[0] === 'start').length, 3);
  assert.equal(docsCalls(t).length, 1, 'one time for each run, also when its own note has a "Docs need" line');
  const prompt = t.read('docs-prompt.txt');
  const lines = prompt.split('The "Docs need" lines:\n')[1].split('\n\nThe notes of this run:\n')[0].split('\n').sort();
  assert.deepEqual(lines, ['- Docs need: backlog X1 gets the result of a1.', '- Docs need: backlog X1 gets the result of b2.']);
  assert.match(prompt, /a1: - the note of a1\n {2}Docs need/);
  assert.match(prompt, /change only docs\/backlog\.md, docs\/HANDOVER\.md and the spec files/);
  assert.match(t.read('PROGRESS.md'), /, the note of docs-session\n/);
  assert.deepEqual(parseQueue(t.read('queue.md')).map((i) => i.status), ['done', 'done', 'done'], 'the queue does not change');
  assert.ok(!fs.existsSync(path.join(t.dir, 'worktrees', 'docs-session')), 'the folder of a done docs session is removed');
});

test('RUN-19 no docs session for "Docs need: none", for no line, or with "Docs session: off"', async () => {
  let t = setup('done', 'none');
  assert.equal(await loop(), 'the queue has no open item');
  assert.deepEqual(t.calls().map((c) => c.split(' ')[0]), ['a1', 'b2']);
  t = setup('done');
  assert.equal(await loop(), 'the queue has no open item');
  assert.equal(t.calls().length, 2);
  t = setup('done', 'need');
  fs.writeFileSync(path.join(t.dir, 'queue.md'), `${QUEUE}\nDocs session: off\n`);
  assert.equal(await loop(), 'the queue has no open item');
  assert.equal(t.calls().length, 2);
  assert.deepEqual(docsNeed(['x: - a\n  Docs need: none.\n  Docs need: the brief row', 'y: - Docs need: NONE']), ['Docs need: the brief row']);
});

test('RUN-20 no docs session when the run stopped for another reason: a block, the limit of sessions, sign-in, memory', async () => {
  let t = setup('block', 'need');
  assert.equal(await loop(), 'each remaining item is blocked');
  assert.equal(docsCalls(t).length, 0);
  t = setup('done', 'need');
  assert.equal(await loop({ MAX_RUNS: 1 }), 'the limit of 1 sessions');
  assert.equal(docsCalls(t).length, 0);
  t = setup('done', 'need', { b2: 'auth' });
  assert.match(await loop(), /not signed in/);
  assert.deepEqual(t.calls().map((c) => c.split(' ')[0]), ['a1', 'b2']);
  t = setup('done', 'need', { b2: 'sleep' });
  assert.match(await loop({ MEMORY_LIMIT_GB: 0.000001, MEMORY_CHECK_S: 0.5 }), /GB of memory, above the limit/);
  assert.deepEqual(t.calls().map((c) => c.split(' ')[0]), ['a1', 'b2']);
  assert.equal(parseQueue(t.read('queue.md'))[0].status, 'done', 'a1 has a "Docs need" line, so the test proves the stop');
});

// Fast reads of the queue, for the tests of the free lanes and of the read of the nightly Browser tests run.
const FAST = { QUEUE_CHECK_S: 0.05 };
const SHA = 'abcdef0123456789abcdef0123456789abcdef01';
const events = (t) => t.read('events.txt').trim().split('\n').map((l) => l.split(' ').slice(0, 2).join(' '));

test('RUN-21 an item added to the queue while a session runs starts in a free lane before that session ends', async () => {
  const t = setup('slow', '', { x9: 'pair' });
  fs.writeFileSync(path.join(t.dir, 'queue.md'), setStatus(QUEUE, 'b2', 'done'));
  const add = setInterval(() => { // add x9 when a1 runs, not at a fixed time: the start of a1 is slow on a busy machine
    if (!fs.existsSync(path.join(t.dir, 'events.txt')) || !t.read('events.txt').includes('start a1')) return;
    clearInterval(add); fs.appendFileSync(path.join(t.dir, 'queue.md'), '\n## [open] x9: An item added later\nDone when: z.\n');
  }, 20);
  assert.equal(await runLoop({ PARALLEL: 2, ...FAST }), 'the queue has no open item');
  clearInterval(add);
  const ev = events(t);
  assert.ok(ev.indexOf('start x9') > 0 && ev.indexOf('start x9') < ev.indexOf('end a1'), `x9 started while a1 ran: ${ev.join(', ')}`);
  assert.deepEqual(parseQueue(t.read('queue.md')).map((i) => `${i.id}=${i.status}`), ['a1=done', 'b2=done', 'c3=done', 'x9=done']);
});

test('RUN-22 PARALLEL is never exceeded with 8 open items', async () => {
  const t = setup('pair');
  const ids = ['i1', 'i2', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8'];
  fs.writeFileSync(path.join(t.dir, 'queue.md'), `# Runner queue\n\n${ids.map((id) => `## [open] ${id}: Item ${id}\nDone when: x.\n`).join('\n')}`);
  assert.equal(await runLoop({ PARALLEL: 3, ...FAST }), 'the queue has no open item');
  let now = 0; let most = 0;
  for (const e of events(t)) { now += e.startsWith('start') ? 1 : -1; most = Math.max(most, now); }
  assert.equal(most, 3, 'at most 3 sessions at one time, and the lanes were used');
  assert.equal(events(t).filter((e) => e.startsWith('start')).length, 8);
  assert.ok(parseQueue(t.read('queue.md')).every((i) => i.status === 'done'));
});

// The queue of the tests of the nightly read holds other items (waiting, done): they must stay as they are.
const WATCH_QUEUE = setStatus(setStatus(QUEUE, 'b2', 'waiting'), 'c3', 'done');
const runsFile = (t, runs) => fs.writeFileSync(path.join(t.dir, 'gh-runs.json'), JSON.stringify(runs));
const run = (conclusion, event = 'schedule', id = 777, createdAt = '2026-11-21T08:00:00Z', status = 'completed') => ({ databaseId: id, headSha: SHA, status, conclusion, createdAt, event, url: `https://example.invalid/runs/${id}` });
const ghCalls = (t) => (fs.existsSync(path.join(t.dir, 'gh-calls.txt')) ? t.read('gh-calls.txt').trim().split('\n') : []);
const LOG = 'test\tRun npm test\t2026-11-21T19:40:17Z   1) [web] › tests/api.spec.js:103:1 › the API answers ─────\n';

test('RUN-23 a merge adds no watch and no "not read" line; the runner reads the nightly run one time and does not stay active', async () => {
  const t = setup('merge');
  process.env.FAKE_SHA = SHA;
  runsFile(t, []);
  assert.equal(await runLoop({ PARALLEL: 2, ...FAST }), 'the queue has no open item');
  assert.deepEqual(parseQueue(t.read('queue.md')).map((i) => `${i.id}=${i.status}`), ['a1=done', 'b2=done', 'c3=done']);
  const progress = t.read('PROGRESS.md');
  assert.match(progress, /, the note of a1\n/);
  assert.doesNotMatch(progress, /not read|watch/i);
  assert.equal(fs.existsSync(path.join(t.dir, 'watches.json')), false, 'no watch file');
  assert.deepEqual(ghCalls(t).map((c) => c.split(' ').slice(0, 2).join(' ')), ['run list'], 'one read at the start, and none for the two merges');
  assert.match(ghCalls(t)[0], /--workflow tests\.yml --branch main/);
});

test('RUN-24 a red nightly run adds exactly one open item, also when the runner reads it two times; the other items do not change', () => {
  const t = setup('done');
  fs.writeFileSync(path.join(t.dir, 'queue.md'), WATCH_QUEUE);
  fs.writeFileSync(path.join(t.dir, 'gh-log.txt'), LOG);
  runsFile(t, [run('failure')]);
  const before = t.read('queue.md');
  checkNightly();
  checkNightly();
  const text = t.read('queue.md');
  assert.ok(text.startsWith(before.replace(/\n*$/, '\n')), 'the text of the other items is unchanged');
  const items = parseQueue(text);
  assert.deepEqual(items.map((i) => `${i.id}=${i.status}`), ['a1=open', 'b2=waiting', 'c3=done', 'nightly-red-777=open'], 'exactly one item more');
  assert.equal(text.match(/nightly-red-777/g).length, 1, 'one item, not two');
  assert.match(text, /Run: https:\/\/example\.invalid\/runs\/777\. Event: schedule\./);
  assert.match(text, /Failed tests: \[web\] › tests\/api\.spec\.js:103:1 › the API answers\./);
  assert.match(text, /Fix or revert at once/);
  assert.doesNotMatch(text, /ask the owner first/, 'a fix or a revert merges with no yes of the owner');
  assert.equal(t.read('PROGRESS.md').match(/It added the item nightly-red-777\./g).length, 1);
  // An item of the older runner ("browser-red") for the same run is known too.
  fs.writeFileSync(path.join(t.dir, 'queue.md'), before.replace(/\n*$/, '\n') + '\n## [done] browser-red-777: An old item\n');
  { const p = t.read('PROGRESS.md'); fs.writeFileSync(path.join(t.dir, 'PROGRESS.md'), p.replace(/nightly-red-777/g, 'x')); checkNightly(); assert.ok(!t.read('queue.md').includes('nightly-red-777'), 'no second item for a run that the older runner handled'); fs.writeFileSync(path.join(t.dir, 'PROGRESS.md'), p); }
  // The owner removed the item from the queue: PROGRESS.md still names it, so a third read adds none.
  fs.writeFileSync(path.join(t.dir, 'queue.md'), before);
  checkNightly();
  assert.equal(t.read('queue.md'), before);
  // A red run, then a nightly run on the same commit that tested nothing (set=none) but ends "success": still red.
  runsFile(t, [run('success', 'schedule', 780, '2026-11-22T06:17:00Z'), run('failure', 'schedule', 779, '2026-11-21T06:17:00Z')]);
  checkNightly();
  assert.deepEqual(parseQueue(t.read('queue.md')).map((i) => i.id), ['a1', 'b2', 'c3', 'nightly-red-779']);
  fs.writeFileSync(path.join(t.dir, 'queue.md'), before);
  // A run that was started by hand on main counts too.
  runsFile(t, [run('failure', 'workflow_dispatch', 778, '2026-11-21T09:00:00Z'), run('failure')]);
  checkNightly();
  assert.deepEqual(parseQueue(t.read('queue.md')).map((i) => i.id), ['a1', 'b2', 'c3', 'nightly-red-778']);
});

test('RUN-25 a green newest run, no run, and a red run that is not the newest nightly result add nothing', () => {
  const t = setup('done');
  fs.writeFileSync(path.join(t.dir, 'queue.md'), WATCH_QUEUE);
  fs.writeFileSync(path.join(t.dir, 'gh-log.txt'), LOG);
  const progress = t.read('PROGRESS.md');
  for (const runs of [
    [run('success')],
    [],
    [{ ...run('success', 'schedule', 2, '2026-11-21T08:00:00Z'), headSha: 'f'.repeat(40) }, run('failure', 'schedule', 1, '2026-11-20T08:00:00Z')], // red before, green now on a new commit
    [run('failure', 'push', 3, '2026-11-21T09:00:00Z'), run('success')], // a push run is not read
    [run('cancelled', 'schedule', 4, '2026-11-21T09:00:00Z'), run('success')], // a cancelled run gives no result
  ]) {
    runsFile(t, runs);
    checkNightly();
    assert.equal(t.read('queue.md'), WATCH_QUEUE, JSON.stringify(runs));
    assert.equal(t.read('PROGRESS.md'), progress, JSON.stringify(runs));
  }
  assert.equal(newestNightly([run('failure', 'schedule', 5, '2026-11-21T08:00:00Z', 'in_progress')]), null, 'a run in progress gives no result');
  assert.equal(newestNightly([run('success', 'schedule', 9, '2026-11-23T06:17:00Z'), run('failure', 'schedule', 8, '2026-11-22T06:17:00Z')]).databaseId, 9, 'the run on a Monday (2026-11-23, UTC) can run the full suite: it counts on the same commit');
  assert.deepEqual(failedTests('x   1) [web-shell] › tests/a-shell.spec.js:5:1 › one ───\ny   1) [web-shell] › tests/a-shell.spec.js:5:1 › one \nz   2) [web] › tests/b.spec.js:9:1 › two\n'),
    ['[web-shell] › tests/a-shell.spec.js:5:1 › one', '[web] › tests/b.spec.js:9:1 › two']);
});

test('RUN-26 the runner reads the nightly run at its start and again each NIGHTLY_CHECK_MIN while a session runs; it runs the item of a red run', async () => {
  const t = setup('slow', '', { 'nightly-red-777': 'done' });
  fs.writeFileSync(path.join(t.dir, 'queue.md'), setStatus(QUEUE, 'b2', 'done'));
  fs.writeFileSync(path.join(t.dir, 'gh-log.txt'), LOG);
  runsFile(t, [run('success')]);
  setTimeout(() => runsFile(t, [run('failure')]), 300); // the run turns red while a1 runs (1.5 s)
  assert.equal(await runLoop({ PARALLEL: 1, ...FAST, NIGHTLY_CHECK_MIN: 0.005 }), 'the queue has no open item');
  assert.ok(ghCalls(t).filter((c) => c.startsWith('run list')).length >= 2, 'more than one read');
  assert.deepEqual(parseQueue(t.read('queue.md')).map((i) => `${i.id}=${i.status}`), ['a1=done', 'b2=done', 'c3=done', 'nightly-red-777=done']);
});

// ---- The budget of the machine, and the status records ----
const starts = (t) => t.read('events.txt').trim().split('\n').map((l) => l.split(' ')[0]);
const fakeRunner = (t, pid, start, sessions) => {
  fs.mkdirSync(path.join(t.dir, 'registry'), { recursive: true });
  fs.writeFileSync(path.join(t.dir, 'registry', `${pid}.json`), JSON.stringify({ pid, start, root: '/other/project', sessions }));
};
const lstart = (pid) => execFileSync('ps', ['-p', String(pid), '-o', 'lstart='], { encoding: 'utf8' }).trim();

test('RUN-27 the sessions of another runner of the machine count: with 1 session there and a limit of 2, this runner starts one at a time', async () => {
  const t = setup('pair');
  fakeRunner(t, process.ppid, lstart(process.ppid), 1);
  assert.deepEqual(otherRunners().map((r) => r.sessions), [1]);
  assert.ok(memoryRoots().includes(process.ppid), 'the memory guard measures the tree of the other runner too');
  assert.equal(await runLoop({ PARALLEL: 2, ...FAST }), 'the queue has no open item');
  assert.deepEqual(starts(t), ['start', 'end', 'start', 'end']);
  // Mutation check of the same setup: with no other runner, the two sessions run together (RUN-12).
});

test('RUN-28 a runner that is gone does not count, and its entry is removed', async () => {
  const t = setup('pair');
  fakeRunner(t, 999999999, 'Thu Jan  1 00:00:00 1970', 4);
  fakeRunner(t, process.ppid, 'Thu Jan  1 00:00:00 1970', 4); // a live process number with another start time
  assert.deepEqual(otherRunners(), []);
  assert.deepEqual(fs.readdirSync(path.join(t.dir, 'registry')), []);
  assert.equal(await runLoop({ PARALLEL: 2, ...FAST }), 'the queue has no open item');
  assert.deepEqual(starts(t), ['start', 'start', 'end', 'end']);
  assert.deepEqual(fs.readdirSync(path.join(t.dir, 'registry')), [], 'the runner removed its own entry at the stop');
});

test('RUN-29 above the memory target no second session starts, but the work goes on one at a time', async () => {
  const t = setup('pair');
  assert.equal(await runLoop({ PARALLEL: 2, MEMORY_TARGET_GB: 0.000001, ...FAST }), 'the queue has no open item');
  assert.deepEqual(starts(t), ['start', 'end', 'start', 'end']);
  assert.deepEqual(parseQueue(t.read('queue.md')).map((i) => i.status), ['done', 'done', 'done']);
});

test('RUN-30 each session has a status record: item, backlog id, process, times, stage, result, and the question of a blocked item', async () => {
  const t = setup('done', '', { b2: 'block' });
  fs.writeFileSync(path.join(t.dir, 'queue.md'), QUEUE.replace('Done when: x.', 'Done when: x.\nBacklog: W7 in docs/backlog.md.'));
  assert.equal(parseQueue(t.read('queue.md'))[0].backlog, 'W7 in docs/backlog.md.');
  assert.equal(await loop(), 'each remaining item is blocked');
  const recs = fs.readdirSync(path.join(t.dir, 'sessions')).sort().map((f) => JSON.parse(t.read(`sessions/${f}`)));
  assert.deepEqual(recs.map((r) => `${r.item}:${r.result}:${r.stage}`), ['a1:done:merged', 'b2:blocked:blocked']);
  const [a, b] = recs;
  assert.equal(a.backlog, 'W7 in docs/backlog.md.');
  assert.equal(a.project, process.env.RUNNER_ROOT);
  assert.ok(a.pid > 0 && a.model === 'opus' && a.run === 1 && a.log.startsWith('logs/run-'));
  assert.ok(Date.parse(a.end) >= Date.parse(a.start));
  assert.equal(a.worktreeLeft, false, 'the folder of a done item is removed');
  assert.equal(a.blocker, undefined);
  assert.equal(b.blocker, 'Question: which one for b2?');
  assert.equal(b.worktreeLeft, false, 'a blocked item with no change that is not committed leaves no folder');
  const status = JSON.parse(t.read('status.json'));
  assert.equal(status.project, process.env.RUNNER_ROOT);
  assert.equal(status.state, 'stopped');
});

test('RUN-31 the facts of a session log: the model and the last tool call; the budget file of a machine must be complete', () => {
  const t = setup('done');
  const log = path.join(t.dir, 'x.jsonl');
  fs.writeFileSync(log, `${JSON.stringify({ type: 'system', subtype: 'init', model: 'claude-opus-5-5' })}\n`
    + `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/a/b.js' } }] } })}\n`
    + `${JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'x' }, { type: 'tool_use', name: 'Bash', input: { command: 'npm test', description: 'Run the tests' } }] } })}\n`
    + '{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Cut');
  assert.deepEqual(logFacts(log), { model: 'claude-opus-5-5', activity: 'Bash: Run the tests' });
  assert.deepEqual(logFacts(path.join(t.dir, 'none.jsonl')), {});
  assert.equal(hostConfig().parallel, 1);
  for (const bad of ['{}', '{"parallel":4,"memoryTargetGb":14,"memoryCeilingGb":13}', '{"parallel":0,"memoryTargetGb":11,"memoryCeilingGb":13}', 'not json']) {
    fs.writeFileSync(path.join(t.dir, 'host.json'), bad);
    assert.equal(hostConfig(), null, bad);
  }
  assert.equal(projectConfig().autoMerge, false, 'with no setting, a session leaves its pull request for the owner');
  assert.equal(projectConfig().base, 'origin/main');
  for (const name of ['PATH', 'NODE_OPTIONS', 'app_port', 'DYLD_INSERT_LIBRARIES']) {
    fs.writeFileSync(path.join(process.env.RUNNER_ROOT, '.claude', 'runner.json'), JSON.stringify({ portEnv: name }));
    assert.throws(() => projectConfig(), /portEnv/, name);
  }
});

test('RUN-32 a failed read of the memory stops the runner, as a read above the ceiling does', async () => {
  const t = setup('sleep');
  process.env.RUNNER_PS_BIN = '/usr/bin/false';
  try {
    assert.match(await runLoop({ PARALLEL: 2, MEMORY_CHECK_S: 0.2 }), /the memory guard could not read the memory/);
    assert.ok(t.calls().length <= 1, 'no second session starts when the memory is not known');
  } finally { delete process.env.RUNNER_PS_BIN; }
});
