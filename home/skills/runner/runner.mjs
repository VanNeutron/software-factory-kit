// The backlog runner: the outer loop for autonomous work, one copy for all projects. For each open item of the
// queue of a project it starts one new headless Claude Code session in its own git worktree. No session keeps
// memory: the queue, PROGRESS.md, BLOCKED.md and git hold all of it. Only the runner writes these three files:
// a session writes its result to results/<id>.md, and the runner copies it. Read README.md beside this file first.
//
// Three sources give the settings:
//   SETTINGS below                           the limits that are the same everywhere;
//   home/hosts/<host>/runner.json            the memory budget and the number of sessions of ONE MACHINE;
//   <project>/.claude/runner.json            what is specific to ONE PROJECT (optional).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SETTINGS = {
  // PERMISSION MODE of each headless session. 'auto': a classifier judges each command (use this on a machine of
  // the owner). 'bypassPermissions': no check at all (only for a machine and an account made for the runner).
  PERMISSION_MODE: 'auto',
  MODEL: 'opus', // the model of the session that manages one item
  MAX_RUNS: 60, // stop after this number of sessions
  MEMORY_CHECK_S: 15, // the time between two measurements of the memory
  MAX_FAILURES_IN_A_ROW: 3, // stop after this number of sessions in a row that changed no item
  RUN_TIME_LIMIT_MIN: 120, // stop one session after this time
  USAGE_WAIT_MIN: 30, // the wait after a session met the usage limit
  MAX_USAGE_WAITS: 8, // stop after this number of waits in a row
  QUEUE_CHECK_S: 30, // while sessions run, the time between two reads of the queue: a new open item gets a free lane
  NIGHTLY_CHECK_MIN: 60, // the time between two reads of the newest scheduled run (a project with `nightlyWorkflow`)
};

// What a project can set in .claude/runner.json. Each key is optional.
const PROJECT_DEFAULTS = {
  name: '', // the name in a notification; the default is the name of the folder
  base: 'origin/main', // the start of each worktree. A name with no "origin/" is a LOCAL branch: local mode, no push
  autoMerge: false, // true: a session merges its own change when the review is done and the check is green
  portEnv: '', // the name of an environment variable that gives each lane its own port, for example "APP_PORT"
  portBase: 0, // the port of lane 0
  portStep: 1, // the distance between the ports of two lanes
  docsFiles: ['docs/backlog.md', 'docs/HANDOVER.md'], // the only files that the docs session can change
  docsSizeTest: '', // the test that holds the size limits of the docs, if the project has one
  nightlyWorkflow: '', // a workflow file with a scheduled run on the default branch; a red run adds one open item
};

const HERE = path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
const isTest = () => Boolean(process.env.RUNNER_CLAUDE_BIN);
const claudeBin = () => process.env.RUNNER_CLAUDE_BIN || 'claude';
const ghBin = () => process.env.RUNNER_GH_BIN || 'gh';
// Only a test can replace ps: a wrong program here would turn the memory guard off.
const psBin = () => (isTest() && process.env.RUNNER_PS_BIN) || 'ps';

// The main folder of the repository of the current folder, also when the current folder is a worktree.
let rootCache = '';
function root() {
  if (process.env.RUNNER_ROOT) return process.env.RUNNER_ROOT;
  if (!rootCache) {
    try {
      rootCache = path.dirname(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
    } catch { console.error('Start the runner in the folder of a git repository.'); process.exit(2); }
  }
  return rootCache;
}
const stateDir = () => process.env.RUNNER_STATE_DIR || path.join(root(), '.runner');
const file = (name) => path.join(stateDir(), name);
const worktrees = () => path.join(root(), '..', '.worktrees', path.basename(root()));
// One entry for each active runner of this machine: the budget of the memory and of the sessions is for all of them.
const registryDir = () => process.env.RUNNER_REGISTRY_DIR || (isTest() ? file('registry') : path.join(os.homedir(), '.claude', 'runner-active'));
// The local time, as the notes of the sessions use it.
const now = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace('T', ' ');

export function projectConfig() {
  let own = {};
  try { own = JSON.parse(fs.readFileSync(path.join(root(), '.claude', 'runner.json'), 'utf8')); } catch (e) {
    if (e.code !== 'ENOENT') throw new Error(`.claude/runner.json is not valid JSON: ${e.message}`);
  }
  const cfg = { ...PROJECT_DEFAULTS, ...own };
  if (!cfg.name) cfg.name = path.basename(root());
  // The port variable is the only name that a project gives to the environment of a session: it must not replace a system one.
  if (cfg.portEnv && (!/^[A-Z][A-Z0-9_]*_PORT$/.test(cfg.portEnv))) throw new Error('.claude/runner.json: "portEnv" must be a name in capitals that ends with _PORT');
  return cfg;
}
const defaultBranch = (cfg) => (cfg.base.startsWith('origin/') ? cfg.base.slice(7) : 'main');

// The budget of this machine, or null. No budget, no run: the product "sessions x memory" must be known first
// (~/.claude/rules/memory-budget.md).
export function hostConfig() {
  const p = process.env.RUNNER_HOST_CONFIG || path.join(HERE, '..', '..', 'hosts', os.hostname().split('.')[0], 'runner.json');
  try {
    const h = JSON.parse(fs.readFileSync(p, 'utf8'));
    return h.parallel >= 1 && h.memoryTargetGb > 0 && h.memoryCeilingGb >= h.memoryTargetGb ? h : null;
  } catch { return null; }
}

const QUEUE_TEMPLATE = `# Runner queue

The runner takes the first item that is marked [open]. The marks are: [open], [done], [blocked] and
[waiting] (a pull request waits for the owner). An item is one heading and the lines below it:

    ## [open] short-id: What to do, in one line
    Done when: a test that is true or false.
    Backlog: the item in the backlog of the project, if there is one.

`;

export function ensureState() {
  fs.mkdirSync(file('logs'), { recursive: true });
  fs.mkdirSync(file('results'), { recursive: true });
  fs.mkdirSync(file('sessions'), { recursive: true });
  const make = (name, text) => { if (!fs.existsSync(file(name))) fs.writeFileSync(file(name), text); };
  make('queue.md', QUEUE_TEMPLATE);
  make('PROGRESS.md', '# Progress\n\nEach session adds a short note here. The newest note is the last one.\n');
  make('BLOCKED.md', '# Blocked\n\nEach entry is a question for the owner. Answer it, then set the item back to [open] in queue.md.\n');
}

const ITEM = /^## \[(open|done|blocked|waiting)\] ([A-Za-z0-9._-]+): (.*)$/;

export function parseQueue(text) {
  const items = [];
  for (const l of text.split('\n')) {
    const m = l.match(ITEM);
    if (m) { items.push({ status: m[1], id: m[2], title: m[3], backlog: '' }); continue; }
    const b = items.length && l.match(/^Backlog:\s*(.+)$/);
    if (b && !items[items.length - 1].backlog) items[items.length - 1].backlog = b[1].trim();
  }
  return items;
}

export function setStatus(text, id, status) {
  return text.split('\n').map((l) => {
    const m = l.match(ITEM);
    return m && m[2] === id ? `## [${status}] ${m[2]}: ${m[3]}` : l;
  }).join('\n');
}

const readQueue = () => parseQueue(fs.readFileSync(file('queue.md'), 'utf8'));

// The start time of a process, or '' when the process is gone.
function startOf(pid) {
  try { return execFileSync('ps', ['-p', String(pid), '-o', 'lstart='], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; }
}

// The process number of the live runner of this project, or 0. The lock holds the number and the start time of
// the runner, because after a crash or a restart the system can give the old number to another process.
function runnerPid() {
  try {
    const [pid, ...start] = fs.readFileSync(file('runner.pid'), 'utf8').split(' ');
    const live = startOf(Number(pid));
    return live && live === start.join(' ') ? Number(pid) : 0;
  } catch { return 0; }
}

// One runner at a time for each project. A lock of a process that is gone is replaced.
export function acquireLock(pid = process.pid) {
  for (let i = 0; i < 2; i++) {
    try { fs.writeFileSync(file('runner.pid'), `${pid} ${startOf(pid)}`, { flag: 'wx' }); return true; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (runnerPid()) return false;
      fs.rmSync(file('runner.pid'), { force: true });
    }
  }
  return false;
}

// The registry of the machine. Each runner writes its number of sessions; a runner that is gone is removed.
function register(sessions) {
  fs.mkdirSync(registryDir(), { recursive: true });
  fs.writeFileSync(path.join(registryDir(), `${process.pid}.json`), JSON.stringify({ pid: process.pid, start: startOf(process.pid), root: root(), sessions }));
}
const unregister = () => fs.rmSync(path.join(registryDir(), `${process.pid}.json`), { force: true });
export function otherRunners() {
  let names = [];
  try { names = fs.readdirSync(registryDir()).filter((n) => n.endsWith('.json')); } catch { return []; }
  const live = [];
  for (const name of names) {
    const p = path.join(registryDir(), name);
    try {
      const r = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (r.pid === process.pid) continue;
      if (startOf(r.pid) && startOf(r.pid) === r.start) live.push(r); else fs.rmSync(p, { force: true });
    } catch { /* another runner writes it in this moment */ }
  }
  return live;
}

let lastNightly = ''; // the result of the last read of the scheduled runs, for `status`
let lastMemory = null; // the last measurement, for `status` and a dashboard
function writeStatus(s) { fs.writeFileSync(file('status.json'), JSON.stringify({ project: root(), pid: process.pid, ...s, memory: lastMemory, nightly: lastNightly, at: now() }, null, 1)); }
function readStatus() { try { return JSON.parse(fs.readFileSync(file('status.json'), 'utf8')); } catch { return null; } }

function notify(message, name) {
  if (isTest() || process.platform !== 'darwin') return;
  const script = 'on run argv\ndisplay notification (item 1 of argv) with title (item 2 of argv) sound name "Glass"\nend run';
  spawn('osascript', ['-e', script, message, `${name} runner`], { stdio: 'ignore', detached: true }).unref();
}

function killGroup(child, signal) { try { process.kill(-child.pid, signal); } catch { /* it is gone */ } }

// The last result line of a session log, or null. The log is the stream-json output of `claude -p`.
function lastResult(logPath) {
  let found = null;
  for (const line of fs.readFileSync(logPath, 'utf8').split('\n')) {
    if (!line.includes('"type":"result"')) continue;
    try { found = JSON.parse(line); } catch { /* not a full line */ }
  }
  return found;
}

// From the end of a session log: the model, and the last tool call as a short text ("Bash: run the tests").
export function logFacts(logPath) {
  const facts = {};
  let text = '';
  try {
    const size = fs.statSync(logPath).size; const fd = fs.openSync(logPath, 'r');
    const head = Buffer.alloc(Math.min(size, 4096)); fs.readSync(fd, head, 0, head.length, 0);
    const tail = Buffer.alloc(Math.min(size, 65536)); fs.readSync(fd, tail, 0, tail.length, size - tail.length);
    fs.closeSync(fd);
    const model = head.toString('utf8').match(/"model":"([^"]+)"/); if (model) facts.model = model[1];
    text = tail.toString('utf8');
  } catch { return facts; }
  for (const line of text.split('\n').reverse()) {
    if (!line.includes('"tool_use"')) continue;
    try {
      const use = JSON.parse(line).message.content.filter((c) => c.type === 'tool_use').pop();
      const i = use.input || {};
      facts.activity = `${use.name}: ${String(i.description || i.file_path || i.pattern || i.command || '').slice(0, 80)}`.replace(/: $/, '');
      break;
    } catch { /* a cut line, or not a tool call */ }
  }
  return facts;
}

const active = new Map(); // the id of an item -> the process of its session
const records = new Map(); // the id of an item -> the status record of its session

// The status record of one session: .runner/sessions/<name of its log>.json. The runner writes it at the start,
// at each read of the queue and at the end. A dashboard can read it.
function record(id, patch) {
  const r = records.get(id);
  if (!r) return;
  Object.assign(r, patch, { at: new Date().toISOString() });
  fs.writeFileSync(file(`sessions/${r.name}.json`), JSON.stringify(r, null, 1));
}

// The branch, the number of commits and the push state of a worktree, read with git. {} when git cannot say.
function gitFacts(cwd, base) {
  if (isTest()) return {};
  const g = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 }).trim();
  try {
    const branch = g('branch', '--show-current');
    const commits = Number(g('rev-list', '--count', `${base}..HEAD`));
    let pushed = false;
    if (branch) { try { g('rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}`); pushed = true; } catch { /* not pushed */ } }
    return { branch: branch || undefined, commits, pushed, stage: pushed ? 'ci' : commits ? 'committed' : 'building' };
  } catch { return {}; }
}

function refreshRecords(base) {
  for (const [id, r] of records) if (!r.end) record(id, { ...gitFacts(r.worktree, base), ...logFacts(path.join(stateDir(), r.log)) });
}

// The worktree of an item: a session works there, not in the main folder. A worktree that an earlier session
// left is used again.
function worktreeOf(item, base) {
  if (isTest()) { const dir = file(`worktrees/${item.id}`); fs.mkdirSync(dir, { recursive: true }); return dir; }
  const dir = path.join(worktrees(), `runner-${item.id}`);
  if (fs.existsSync(dir)) return dir;
  const git = (...args) => execFileSync('git', args, { cwd: root(), stdio: 'ignore', timeout: 60000 }); // the memory guard does not run during this call
  for (let i = 0; ; i++) { // a git command of another session can hold the lock of the repo for a moment
    try { if (base.startsWith('origin/')) git('fetch', 'origin', base.slice(7), '--quiet'); git('worktree', 'add', '--detach', dir, base); return dir; } catch (e) {
      if (i) throw e;
      execFileSync('sleep', ['3']);
    }
  }
}

// Remove a worktree. Git refuses when the worktree holds a change that is not committed: it then stays for the
// owner. A branch with commits stays in the repository after its worktree goes, so no committed work is lost.
function removeWorktree(dir) {
  try {
    if (isTest()) fs.rmSync(dir, { recursive: true, force: true });
    else execFileSync('git', ['worktree', 'remove', dir], { cwd: root(), stdio: 'ignore' });
    return true;
  } catch { return false; }
}

// The memory of some processes and of each process that they started, in kilobytes. rows: [pid, ppid, pgid, rss].
// groups: the process groups seen in the tree. A shell of a session starts its own group, so a server that lost
// its parent is still counted by its group. The caller keeps the set between two measurements.
export function treeRssKb(rows, roots, groups = new Set()) {
  const inTree = new Set(roots);
  for (let grew = true; grew;) {
    grew = false;
    for (const [pid, ppid, pgid] of rows) {
      if (inTree.has(pid) || !(inTree.has(ppid) || groups.has(pgid) || roots.includes(pgid))) continue;
      inTree.add(pid); groups.add(pgid); grew = true;
    }
  }
  return rows.reduce((sum, [pid, , , rss]) => sum + (inTree.has(pid) ? rss : 0), 0);
}

const groupsSeen = new Set(); // the process groups of all sessions of this runner
// The processes whose trees the guard measures: this runner, each other live runner of the machine, and the sessions.
export const memoryRoots = () => [process.pid, ...otherRunners().map((r) => r.pid), ...[...active.values()].map((c) => c.pid)];

// The memory of ALL runners of this machine with their sessions, in GB: the budget is for the machine, not for
// one project. It also records the peak of each session of this runner in its status record. A failed read gives
// null: the guard cannot see the memory, so the caller stops the run.
function memoryGb() {
  try {
    const rows = execFileSync(psBin(), ['-axo', 'pid=,ppid=,pgid=,rss='], { encoding: 'utf8' }).trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
    // A list without this process is not a real answer of ps.
    if (!rows.some((r) => r[0] === process.pid)) return null;
    for (const [id, child] of active) {
      const gb = treeRssKb(rows, [child.pid]) / 1048576; const r = records.get(id);
      if (r && gb > (r.peakRssGb || 0)) r.peakRssGb = Number(gb.toFixed(2));
    }
    return treeRssKb(rows, memoryRoots(), groupsSeen) / 1048576;
  } catch { return null; }
}

function runSession(item, run, lane, settings, cfg, extra = '') {
  const name = `run-${now().replace(/[: ]/g, '-')}-${String(run).padStart(3, '0')}-${item.id}`;
  const logPath = file(`logs/${name}.jsonl`);
  const done = (r) => ({ item, lane, logPath, code: -1, timedOut: false, notSignedIn: false, usageLimit: false, ...r });
  let cwd;
  try { cwd = worktreeOf(item, settings.BASE); } catch (e) {
    fs.writeFileSync(logPath, `The runner made no worktree for this item: ${e.message}\n`);
    return Promise.resolve(done({}));
  }
  const runCmd = path.join(HERE, 'run');
  const prompt = `Run ${run} of the backlog runner. Read ${path.join(HERE, 'instructions.md')} and follow it exactly. `
    + 'Then read .claude/runner.md in your worktree, if it is there: it holds the rules of this project, and it wins where the two differ. '
    + `State folder: ${stateDir()}. Main folder: ${root()}. Your worktree: ${cwd}. Base: ${settings.BASE}. `
    + `AUTO_MERGE=${settings.AUTO_MERGE ? 'yes' : 'no'}. The runner command: ${runCmd}. `
    + `Your item is "${item.id}". Do this one item only, then stop.${extra}`;
  // No variable of the calling session, and no API key: a session uses the sign-in of the owner, not a paid key.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CLAUDE') && !k.startsWith('ANTHROPIC_')));
  env.RUNNER_STATE_DIR = stateDir(); // `run browser` in a worktree must use the one lock of all sessions
  if (cfg.portEnv) env[cfg.portEnv] = String(cfg.portBase + cfg.portStep * lane); // each lane has its own port
  fs.rmSync(file(`results/${item.id}.md`), { force: true }); // a result of an earlier session is not the result of this one
  const log = fs.openSync(logPath, 'w');
  const child = spawn(claudeBin(), ['-p', prompt, '--permission-mode', settings.PERMISSION_MODE,
    '--permission-prompts', 'none', '--strict-mcp-config', '--model', settings.MODEL, '--output-format', 'stream-json', '--verbose'],
  { cwd, env, detached: true, stdio: ['ignore', log, log] });
  active.set(item.id, child);
  records.set(item.id, { name, project: root(), item: item.id, title: item.title, backlog: item.backlog || '', run, lane,
    pid: child.pid, model: settings.MODEL, worktree: cwd, log: path.relative(stateDir(), logPath), start: new Date().toISOString(), stage: 'building' });
  record(item.id, {});
  return new Promise((resolve) => {
    let timedOut = false; let ended = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup(child, 'SIGTERM');
      setTimeout(() => killGroup(child, 'SIGKILL'), 10000).unref();
    }, settings.RUN_TIME_LIMIT_MIN * 60000);
    const end = (code) => {
      if (ended) return;
      ended = true;
      killGroup(child, 'SIGTERM'); // a server that the session left must not hold a port for the next one
      clearTimeout(timer); fs.closeSync(log); active.delete(item.id);
      const result = lastResult(logPath);
      const text = result && result.is_error ? String(result.result || '') : '';
      resolve(done({ code, timedOut, cwd, costUsd: result ? result.total_cost_usd : undefined, notSignedIn: /authenticate|not logged in|\/login/i.test(text),
        usageLimit: /usage limit|rate limit/i.test(text) }));
    };
    child.on('error', () => end(-1));
    child.on('exit', end);
  });
}

// Copy the result of a session from results/<id>.md into the queue, PROGRESS.md and BLOCKED.md. The file starts
// with "status: done", "waiting", "blocked" or "open", then holds the note. For a blocked item, the question
// comes after a line "--- question". Only the runner writes the three files, so two sessions cannot write at
// the same time. The runner writes its own clock time at the start of the note: a time that the session wrote
// there is replaced, because a session can write a wrong time.
// It returns the status, the note and the question, or null when there is no result file.
export function applyResult(item) {
  const p = file(`results/${item.id}.md`);
  if (!fs.existsSync(p)) return null;
  const text = fs.readFileSync(p, 'utf8'); fs.rmSync(p);
  const m = text.match(/^status:\s*(done|waiting|blocked|open)\s*$/m);
  if (!m) { fs.appendFileSync(file('PROGRESS.md'), `\n- ${now()}, the runner: the result file of item ${item.id} has no status line.\n`); return null; }
  const [note, question] = text.replace(m[0], '').split(/^--- question\s*$/m).map((t) => t.trim());
  if (note) fs.appendFileSync(file('PROGRESS.md'), `\n- ${now()}, ${note.replace(/^-\s*(?:\d{4}-\d{2}-\d{2}[ T]\d{1,2}:\d{2}(?::\d{2})?\s*,\s*)?/, '')}\n`);
  if (m[1] === 'blocked') fs.appendFileSync(file('BLOCKED.md'), `\n## ${item.id}: ${item.title}\n${question || 'The session gave no question. Read its note in PROGRESS.md.'}\n`);
  fs.writeFileSync(file('queue.md'), setStatus(fs.readFileSync(file('queue.md'), 'utf8'), item.id, m[1]));
  return { status: m[1], note: note || '', question: question || '' };
}

// The names of the failed tests in the log of a run (the Playwright list reporter: "  1) [project] › file › name").
export function failedTests(log) {
  const names = new Set();
  for (const line of log.split('\n')) {
    const m = line.match(/\s\d+\) (\[[\w-]+\] › .*?)[\s─]*$/);
    if (m) names.add(m[1]);
  }
  return [...names];
}

const gh = (args) => execFileSync(ghBin(), args, { cwd: root(), encoding: 'utf8', timeout: 60000, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });

// The newest completed run of the schedule or of a start by hand, or null. A cancelled or skipped run gives no
// result, so the run before it counts. A scheduled run on a commit that an older run had can skip its
// tests and still end "success", so it also gives no result. The one exception is the run on a Monday (UTC): a
// project can run its full suite on that day, so that run counts also on an old commit.
const RED = ['failure', 'timed_out', 'startup_failure'];
export function newestNightly(runs) {
  const done = runs.filter((r) => ['schedule', 'workflow_dispatch'].includes(r.event) && r.status === 'completed' && (r.conclusion === 'success' || RED.includes(r.conclusion)))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const testedNothing = (r) => r.event === 'schedule' && new Date(r.createdAt).getUTCDay() !== 1
    && done.some((o) => o.createdAt < r.createdAt && o.headSha === r.headSha);
  return done.find((r) => !testedNothing(r)) || null;
}

// For a project with `nightlyWorkflow`: read the newest scheduled run once (at the start of the runner and each
// NIGHTLY_CHECK_MIN). Red, and no item for that run in the queue or in PROGRESS.md: one [open] item at the end of
// the queue. Green or no run: nothing.
export function checkNightly(cfg = projectConfig()) {
  if (!cfg.nightlyWorkflow) return;
  const branch = defaultBranch(cfg);
  let run;
  try {
    run = newestNightly(JSON.parse(gh(['run', 'list', '--workflow', cfg.nightlyWorkflow, '--branch', branch, '--status', 'completed', '--limit', '30',
      '--json', 'databaseId,headSha,status,conclusion,createdAt,event,url'])));
  } catch { lastNightly = `the read failed (${now()})`; return; } // no network for a moment: the next read is in one hour
  if (!run) { lastNightly = `no completed scheduled run (read ${now()})`; return; }
  const sha7 = run.headSha.slice(0, 7);
  lastNightly = `run ${run.databaseId} on ${sha7} is ${RED.includes(run.conclusion) ? 'red' : 'green'} (read ${now()})`;
  if (!RED.includes(run.conclusion)) return;
  const id = `nightly-red-${run.databaseId}`;
  const known = new RegExp(`\\b(nightly|browser)-red-${run.databaseId}\\b`); // "browser-red" was the id of the older runner
  if (known.test(fs.readFileSync(file('queue.md'), 'utf8')) || known.test(fs.readFileSync(file('PROGRESS.md'), 'utf8'))) return;
  let names = [];
  try { names = failedTests(gh(['run', 'view', String(run.databaseId), '--log-failed'])); } catch { /* the item says so */ }
  const item = `\n## [open] ${id}: Fix or revert at once: the ${cfg.nightlyWorkflow} run ${run.databaseId} on ${branch} is red (commit ${sha7})\n`
    + `Added by the runner at ${now()}. Run: ${run.url}. Event: ${run.event}. Commit of the run: ${run.headSha}.\n`
    + `Failed tests: ${names.length ? names.slice(0, 10).join('; ') : 'not read from the log; read the run'}.\n`
    + 'Do: find the cause and fix it, or revert the merge that caused it, at once, and tell the owner in your note. '
    + 'Done when: the failed tests pass in a local run, and the fix or the revert is merged.\n'
    + 'Backlog: none.\n';
  fs.appendFileSync(file('queue.md'), item); // an append, so an edit of the owner during the read of the log stays
  fs.appendFileSync(file('PROGRESS.md'), `\n- ${now()}, the runner: the ${cfg.nightlyWorkflow} run ${run.databaseId} on ${branch} (${run.event}, ${sha7}) is red. It added the item ${id}.\n`);
  notify(`The scheduled tests are red on ${branch}. The runner added ${id}.`, cfg.name);
}

// The docs session (instructions.md, section 6): one more session at the end of a run that ended because the
// queue has no open item. It gets the "Docs need" lines of the notes of this run ("Docs need: none" is not one)
// and the notes. A queue with the line "Docs session: off" switches it off.
const DOCS_ITEM = { id: 'docs-session', title: 'The docs session: write the "Docs need" lines of this run into the docs' };
export const docsNeed = (notes) => notes.flatMap((n) => n.split('\n'))
  .map((l) => l.trim().replace(/^-\s*/, '')).filter((l) => /^Docs need:/i.test(l) && !/^Docs need:\s*none\.?$/i.test(l));
const docsOff = () => /^Docs session:\s*off\s*$/mi.test(fs.readFileSync(file('queue.md'), 'utf8'));
const docsPrompt = (lines, notes, cfg) => ' Your item is not in queue.md: you are the docs session of this run (section 6 of instructions.md).'
  + ' Write the "Docs need" lines below into the docs in one change of tier Light, on a docs/ branch, and merge it by section 4.'
  + ` Rules: change only ${cfg.docsFiles.join(', ')} and the spec files that a line names.`
  + ' Check each line against the change that its note names before you write it.'
  + ' Record no owner decision that a note does not quote with the words of the owner and the date.'
  + `${cfg.docsSizeTest ? ` Keep the size limits of ${cfg.docsSizeTest}.` : ''} Remove a done item and add no history.`
  + ' If a line needs a judgement, do not write it: list it in your note.'
  + `\n\nThe "Docs need" lines:\n${lines.map((l) => `- ${l}`).join('\n')}\n\nThe notes of this run:\n${notes.join('\n\n')}\n`;

function blockByRunner(item, logPath) {
  fs.writeFileSync(file('queue.md'), setStatus(fs.readFileSync(file('queue.md'), 'utf8'), item.id, 'blocked'));
  fs.appendFileSync(file('BLOCKED.md'), `\n## ${item.id}: ${item.title}\n- ${now()}, the runner: two sessions ended `
    + `and did not change this item. Read the log ${path.relative(stateDir(), logPath)}. `
    + 'Options: make the item smaller, make it clearer, or remove it.\n');
}

// The loop. It returns the reason of the stop.
export async function loop(overrides = {}) {
  ensureState();
  const cfg = projectConfig();
  const host = hostConfig() || (isTest() ? { parallel: 1, memoryTargetGb: Infinity, memoryCeilingGb: Infinity } : null);
  if (!host) return `no memory budget for this machine: make home/hosts/${os.hostname().split('.')[0]}/runner.json in your config repo (README.md of the runner)`;
  const settings = { ...SETTINGS, PARALLEL: host.parallel, MEMORY_TARGET_GB: host.memoryTargetGb, MEMORY_LIMIT_GB: host.memoryCeilingGb,
    AUTO_MERGE: cfg.autoMerge, BASE: cfg.base, ...overrides };
  if (!acquireLock()) return 'another runner is active';
  let runs = 0; let failures = 0; let waits = 0; let pauseUntil = 0; let halt = ''; const failuresOf = {};
  const notes = []; // the notes of the sessions of this run, for the docs session
  const running = new Map(); // the id of an item -> the promise of its session
  const lanes = Array.from({ length: settings.PARALLEL }, (_, i) => i);
  const killAll = () => { for (const child of active.values()) { killGroup(child, 'SIGTERM'); setTimeout(() => killGroup(child, 'SIGKILL'), 10000).unref(); } };
  register(0);
  console.log(`${now()} start: ${root()}; at most ${settings.PARALLEL} session(s) on this machine; memory target ${settings.MEMORY_TARGET_GB} GB, ceiling ${settings.MEMORY_LIMIT_GB} GB, for all runners together.`);
  checkNightly(cfg); // before the memory guard starts: the read is one gh call that holds the loop for a moment
  let nextNightlyCheck = Date.now() + settings.NIGHTLY_CHECK_MIN * 60000;
  let memory = 0;
  const measure = () => {
    const read = memoryGb();
    if (read === null) {
      // No measurement is not a low measurement: treat it as above the ceiling.
      memory = Infinity; lastMemory = null;
      if (!halt) { halt = 'the memory guard could not read the memory of the processes (ps failed)'; console.log(`${now()} ${halt}`); killAll(); }
      return;
    }
    memory = read;
    lastMemory = { gb: Number(memory.toFixed(2)), targetGb: settings.MEMORY_TARGET_GB, ceilingGb: settings.MEMORY_LIMIT_GB };
    if (memory > settings.MEMORY_LIMIT_GB && !halt) { halt = `the runners of this machine used ${memory.toFixed(1)} GB of memory, above the limit of ${settings.MEMORY_LIMIT_GB} GB`; killAll(); }
  };
  const guard = setInterval(measure, settings.MEMORY_CHECK_S * 1000);
  const stop = (reason) => {
    clearInterval(guard); unregister();
    if (!isTest()) { try { execFileSync('git', ['worktree', 'prune'], { cwd: root(), stdio: 'ignore' }); } catch { /* not a blocker */ } }
    fs.appendFileSync(file('PROGRESS.md'), `\n- ${now()}, the runner stopped after ${runs} session(s): ${reason}.\n`);
    writeStatus({ state: 'stopped', reason, runs });
    fs.rmSync(file('runner.pid'), { force: true }); fs.rmSync(file('STOP'), { force: true });
    notify(`The runner stopped: ${reason}.`, cfg.name);
    return reason;
  };
  const show = (state) => { register(running.size); writeStatus({ state, runs, parallel: settings.PARALLEL, sessions: [...running.keys()] }); };
  // The end of one session: its result, its status record and its worktree.
  const finish = (r, res) => {
    const after = readQueue().find((i) => i.id === r.item.id);
    const status = res ? res.status : (after && after.status !== 'open' ? after.status : 'no result');
    const kept = r.cwd && status !== 'open' && status !== 'no result' && !removeWorktree(r.cwd);
    if (kept) fs.appendFileSync(file('PROGRESS.md'), `  The runner: the worktree ${r.cwd} holds a change and stays.\n`);
    record(r.item.id, { ...(r.cwd ? gitFacts(r.cwd, settings.BASE) : {}), ...logFacts(r.logPath), end: new Date().toISOString(), result: r.timedOut ? 'time limit' : status,
      stage: status === 'done' ? 'merged' : status, costUsd: r.costUsd, worktreeLeft: Boolean(r.cwd && fs.existsSync(r.cwd)),
      blocker: res && res.status === 'blocked' ? res.question : undefined });
    records.delete(r.item.id);
    return after;
  };
  process.on('SIGTERM', () => { killAll(); stop('the owner stopped it at once'); process.exit(0); });
  if (!isTest() && process.platform === 'darwin') spawn('caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore', detached: true }).unref();
  const sleep = (ms) => { let t; const p = new Promise((res) => { t = setTimeout(res, ms, null); }); p.cancel = () => clearTimeout(t); return p; };
  for (;;) {
    if (Date.now() >= nextNightlyCheck) { checkNightly(cfg); nextNightlyCheck = Date.now() + settings.NIGHTLY_CHECK_MIN * 60000; }
    while (!halt && running.size < settings.PARALLEL && Date.now() >= pauseUntil) { // start a session in each free lane
      if (fs.existsSync(file('STOP'))) { halt = 'the owner stopped it'; break; }
      const item = readQueue().find((i) => i.status === 'open' && !running.has(i.id));
      if (!item) break;
      if (runs >= settings.MAX_RUNS) { halt = `the limit of ${settings.MAX_RUNS} sessions`; break; }
      // The budget of the machine: the sessions of all runners together, and no new session above the memory target.
      // Claim the place first, then count: two runners that look at the same moment both see the claim of the other
      // and both wait for the next read of the queue, so the limit holds.
      register(running.size + 1);
      const others = otherRunners().reduce((n, r) => n + (r.sessions || 0), 0);
      if (running.size + others > 0) measure();
      if (running.size + others >= settings.PARALLEL || halt || (running.size + others > 0 && memory > settings.MEMORY_TARGET_GB)) { register(running.size); break; }
      runs++;
      running.set(item.id, runSession(item, runs, lanes.shift(), settings, cfg));
      show('running');
    }
    if (!running.size) {
      if (halt) return stop(halt);
      if (fs.existsSync(file('STOP'))) return stop('the owner stopped it');
      const items = readQueue();
      const openItem = items.some((i) => i.status === 'open');
      if (!openItem) {
        if (items.some((i) => i.status === 'blocked')) return stop('each remaining item is blocked');
        const lines = docsNeed(notes);
        if (lines.length && !docsOff()) { // the docs session runs alone: no other session of this runner is active
          runs++; register(1); // the other runners of the machine count the docs session
          const p = runSession(DOCS_ITEM, runs, lanes[0], settings, cfg, docsPrompt(lines, notes, cfg));
          writeStatus({ state: 'docs session', runs, sessions: [DOCS_ITEM.id] });
          const r = await p;
          const res = applyResult(DOCS_ITEM);
          if (!res) fs.appendFileSync(file('PROGRESS.md'), `\n- ${now()}, the runner: the docs session ended and wrote no result. Log: ${path.relative(stateDir(), r.logPath)}.\n`);
          if (res && res.status === 'blocked') notify('Blocked: the docs session. Read BLOCKED.md.', cfg.name);
          finish(r, res);
        }
        return stop(halt || 'the queue has no open item');
      }
      show(Date.now() < pauseUntil ? 'waiting for the usage limit' : 'waiting for a free place on this machine');
      await new Promise((res) => setTimeout(res, Math.max(1000, Math.min(pauseUntil - Date.now(), settings.QUEUE_CHECK_S * 1000))));
      continue;
    }
    // A session that ends, or the next read of the queue: an item that was added while sessions run gets a free lane.
    const tick = sleep(settings.QUEUE_CHECK_S * 1000);
    const r = await Promise.race([...running.values(), tick]);
    tick.cancel();
    if (!r) { refreshRecords(settings.BASE); continue; }
    running.delete(r.item.id); lanes.push(r.lane);
    const res = applyResult(r.item);
    if (res) notes.push(`${r.item.id}: ${res.note}`);
    const { item } = r;
    const after = finish(r, res);
    show(running.size ? 'running' : 'between sessions');
    if (after && after.status === 'blocked') notify(`Blocked: ${item.id}. Read BLOCKED.md.`, cfg.name);
    if (halt) continue; // the sessions that remain end, then the runner stops
    if (r.notSignedIn) { halt = 'Claude is not signed in on this machine (run "claude auth login" in a terminal)'; killAll(); continue; }
    if (r.usageLimit) {
      if (Date.now() < pauseUntil) continue; // a second session met the same limit
      if (++waits > settings.MAX_USAGE_WAITS) { halt = 'the usage limit did not clear'; continue; }
      pauseUntil = Date.now() + settings.USAGE_WAIT_MIN * 60000;
      show('waiting for the usage limit');
      continue;
    }
    waits = 0;
    if (!after || after.status !== 'open') { failures = 0; continue; }
    failures++; failuresOf[item.id] = (failuresOf[item.id] || 0) + 1;
    fs.appendFileSync(file('PROGRESS.md'), `\n- ${now()}, the runner: a session ended and did not change item `
      + `${item.id}${r.timedOut ? ' (the time limit)' : ''}. Log: ${path.relative(stateDir(), r.logPath)}.\n`);
    if (failuresOf[item.id] >= 2) { blockByRunner(item, r.logPath); notify(`Blocked: ${item.id}. Read BLOCKED.md.`, cfg.name); }
    if (failures >= settings.MAX_FAILURES_IN_A_ROW) halt = `${failures} sessions in a row changed no item`;
  }
}

// One heavy run at a time for all sessions of the MACHINE (machine.md: browser checks one at a time): `run browser
// <command>` waits for the lock, runs the command and gives its exit code. The lock is a folder with the process
// number of its holder. A lock of a process that is gone is replaced.
export async function withBrowserLock(argv, pollMs = 5000) {
  fs.mkdirSync(registryDir(), { recursive: true });
  const dir = path.join(registryDir(), 'browser.lock'); const pidFile = path.join(dir, 'pid');
  for (;;) {
    try { fs.mkdirSync(dir); fs.writeFileSync(pidFile, String(process.pid)); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let holder = 0; let age = 0;
      try { holder = Number(fs.readFileSync(pidFile, 'utf8')); } catch { /* the holder writes it in a moment */ }
      try { age = Date.now() - fs.statSync(dir).mtimeMs; } catch { continue; }
      if ((holder && !startOf(holder)) || (!holder && age > 10000)) { fs.rmSync(dir, { recursive: true, force: true }); continue; }
      await new Promise((res) => setTimeout(res, pollMs));
    }
  }
  const release = () => fs.rmSync(dir, { recursive: true, force: true });
  return new Promise((resolve) => {
    const child = spawn(argv[0], argv.slice(1), { stdio: 'inherit' });
    for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => child.kill(sig));
    child.on('error', () => { release(); resolve(127); });
    child.on('exit', (code) => { release(); resolve(code == null ? 1 : code); });
  });
}

// The logs of the sessions hold each command and each file that a session read. They must not go into git.
function stateIsIgnored() {
  if (process.env.RUNNER_STATE_DIR) return true;
  try { execFileSync('git', ['check-ignore', '-q', '.runner/'], { cwd: root(), stdio: 'ignore' }); return true; } catch { return false; }
}

function start() {
  if (!stateIsIgnored()) return console.log('Not started: add the line ".runner/" to the .gitignore of this project first. The logs of the sessions must not go into git.');
  if (!hostConfig()) return console.log(`Not started: this machine has no memory budget. Make home/hosts/${os.hostname().split('.')[0]}/runner.json in your config repo.`);
  ensureState();
  if (runnerPid()) return console.log('The runner is active already. Use "status".');
  const out = fs.openSync(file('logs/runner.log'), 'a');
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'loop'], { cwd: root(), detached: true, stdio: ['ignore', out, out] });
  child.unref();
  console.log(`The runner started in the background (process ${child.pid}). It continues after you close the terminal.`);
}

function stopCommand(atOnce) {
  const pid = runnerPid();
  if (!pid) return console.log('The runner is not active.');
  if (atOnce) { process.kill(pid, 'SIGTERM'); return console.log('The runner and its sessions stop now. An item can be half done: read PROGRESS.md.'); }
  fs.writeFileSync(file('STOP'), '');
  console.log('The runner starts no new session and stops when each active session ends. Use "stop now" to stop at once.');
}

// Wait for the next event of the runner: a stop, or one more blocked item. After the line of the event, one
// line "DONE: <id>." for each item that became done during the wait. A session in the Claude app runs
// this in the background and reports the result, which reaches the owner's phone through Remote Control.
export async function waitForEvent(intervalMs = 5000, graceMs = 5000) {
  ensureState();
  const blocked = () => readQueue().filter((i) => i.status === 'blocked').map((i) => i.id);
  const done = () => readQueue().filter((i) => i.status === 'done').map((i) => i.id);
  const doneBefore = done();
  const withDone = (line) => [line, ...done().filter((id) => !doneBefore.includes(id)).map((id) => `DONE: ${id}.`)].join('\n');
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  let before = blocked();
  for (let t = 0; !runnerPid() && t < graceMs; t += 250) await sleep(250); // a runner that just started
  for (;;) {
    const nowBlocked = blocked();
    const fresh = nowBlocked.filter((id) => !before.includes(id));
    before = before.filter((id) => nowBlocked.includes(id)); // an item that the owner opened again can block again
    if (fresh.length) return withDone(`BLOCKED: ${fresh.join(', ')}. The question is in ${file('BLOCKED.md')}. ${runnerPid() ? 'The runner is still active.' : 'The runner is not active.'}`);
    if (!runnerPid()) { const s = readStatus(); return withDone(`STOPPED: ${s && s.reason ? s.reason : 'the runner is not active'}. The notes are in ${file('PROGRESS.md')}.`); }
    await sleep(intervalMs);
  }
}

function status() {
  ensureState();
  const s = readStatus(); const pid = runnerPid(); const items = readQueue(); const cfg = projectConfig(); const host = hostConfig();
  const count = (st) => items.filter((i) => i.status === st).length;
  console.log(`Project: ${root()} (base ${cfg.base}, ${cfg.base.startsWith('origin/') ? 'pull requests' : 'LOCAL mode, no push'}, auto-merge ${cfg.autoMerge ? 'on' : 'off'}).`);
  console.log(host ? `Machine: at most ${host.parallel} session(s), memory target ${host.memoryTargetGb} GB, ceiling ${host.memoryCeilingGb} GB, for all runners together.` : 'Machine: NO memory budget. The runner does not start.');
  console.log(pid ? `The runner is ACTIVE (process ${pid}).` : 'The runner is NOT active.');
  if (s) console.log(pid ? `Now: state "${s.state}", ${s.runs} session(s) started, active items: ${(s.sessions || []).join(', ') || 'none'}${s.memory ? `, memory ${s.memory.gb} GB` : ''} (${s.at}).`
    : `Last stop: ${s.reason || s.state} (${s.at}).`);
  const others = otherRunners();
  if (others.length) console.log(`Other active runners on this machine: ${others.map((r) => `${path.basename(r.root)} (${r.sessions} session(s))`).join(', ')}.`);
  console.log(`Queue: ${count('open')} open, ${count('done')} done, ${count('blocked')} blocked, ${count('waiting')} waiting for your merge.`);
  if (cfg.nightlyWorkflow) console.log(`Scheduled run of ${cfg.nightlyWorkflow}: ${s && s.nightly ? s.nightly : 'not read yet'}.`);
  let left = [];
  try { left = fs.readdirSync(worktrees()).filter((d) => d.startsWith('runner-')); } catch { /* no worktree folder */ }
  if (left.length) console.log(`Worktrees on disk: ${left.join(', ')}.`);
  console.log(`\nThe last notes of ${file('PROGRESS.md')}:`);
  console.log(fs.readFileSync(file('PROGRESS.md'), 'utf8').trim().split('\n').slice(-12).join('\n'));
  if (count('blocked')) console.log(`\nRead ${file('BLOCKED.md')}: ${count('blocked')} item(s) wait for your answer.`);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  if (cmd === 'start') start();
  else if (cmd === 'stop') stopCommand(arg === 'now');
  else if (cmd === 'status') status();
  else if (cmd === 'wait') waitForEvent().then((line) => console.log(line));
  else if (cmd === 'browser' && arg) withBrowserLock([arg, ...rest]).then((code) => process.exit(code));
  else if (cmd === 'loop') loop().then((reason) => console.log(`${now()} stopped: ${reason}`));
  else console.log('Use, in the folder of a project: ~/.claude/skills/runner/run start | stop | stop now | status | wait | browser <command>');
}
