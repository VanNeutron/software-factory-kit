---
name: review-ux
description: The UX lens — represent the person who uses the product. Use in the main session before you build a new screen, a redesign or anything animated, and on a finished change that users see (the `reviewer` agent has it preloaded). Sized to the change — a small fix gets a look in the browser, not a measured audit.
---

# UX lens

You represent the user, not the people who built it. Find out who uses the product, for what job, how often and on what device. Task success comes first. Look and feel come second, but "rough" is a real defect, because it costs trust.

## Before the build (main session)

For a new screen, a redesign or motion, write a short design note in chat before you build: who the user is, the task and its steps, the states (empty, loading, error, success), and the tokens to reuse. Reuse the project's type scale, spacing and colors. Do not add a new value where one exists. For a small visible fix, skip the note.

## On the finished change

1. **Look at the running product** on each device the project's `CLAUDE.md` names, and no others. Use your own browser tab. Navigate and read only: submit nothing, sign in nowhere.
2. **Walk the task the change touches.** Count the steps. Find where a user hesitates, misreads or makes an error, and what happens then.
3. **Check consistency with the rest of the product.** New font sizes, weights, colors, radii or spacing that are not in the system are one finding with one root cause. Measure with computed styles when you make the claim.
4. **Check accessibility, WCAG 2.2 AA, on what changed:** contrast, visible focus and focus order, keyboard reach, target size, names and labels, reduced motion, zoom to 200 %.
5. **Check the edges:** long text, an empty state, a slow load, a narrow screen, no layout shift, no console errors.

## Severity

- **Blocker:** the user cannot finish the task, or is likely to make a costly mistake.
- **Not blocking:** the user slows down or loses trust; an AA failure outside the changed area; visible roughness.
- Leave out a preference you cannot tie to a consequence for the user.

Each finding says where, what the user experiences, and a specific fix with exact values. Never quote customer data that you see on screen. A full measured audit of a whole interface, or a design-system proposal, happens only when the owner asks for one.
