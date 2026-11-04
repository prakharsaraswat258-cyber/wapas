---
name: build-phase
description: Builds one phase from plans/. Run as /build-phase with a phase name or number, or alone for the next unfinished phase.
disable-model-invocation: true
---

Requested phase: $ARGUMENTS

Build exactly one phase, then stop.

1. **Find it.** Match the request to a file in `plans/`. If none was named, use the first unfinished phase in `plans/STATUS.md`.
2. **Check before starting.** Read the phase file and `plans/STATUS.md`. If the folder isn't a Git repository yet (phase 1 only), run `git init` and commit the kit as it is before changing anything. Stop and ask if an earlier phase isn't done, a decision is missing, the phase conflicts with the code, a "Before you start" item isn't ready, or there are uncommitted changes.
3. **Start.** Set the phase to `building` in `plans/STATUS.md`, then create an empty `plans/.building` file.
4. **Build.** Follow the phase file and use the skills it lists. If one isn't available, say so and continue without it. Read the docs it lists before writing code that uses them; never invent an API. Build nothing from "Not in this phase". If the plan is wrong, stop and ask.
5. **Check.** Run every "Done when" item and show the command and its output. For anything visible, run the app and look at it at phone width (390 × 844). Fix failures. Never weaken, skip or delete a test to pass. After three failed attempts on the same problem, stop and explain.
6. **Review.** Ask the `reviewer` subagent to compare the changes with the phase file. Fix real gaps, then run the checks again.
7. **Finish.** Delete `plans/.building`. In `plans/STATUS.md`, mark the phase `done`, add the date, and note changes from the plan and anything later phases need. Commit locally. Never push unless asked.
8. **Report.** Say what a person can now do, show the evidence, and say what to try by hand. Then tell the user to start a new session and run `/build-phase`.

To pause for a question during a build, delete `plans/.building` first, because the hook blocks finishing while that file exists. Create it again when you resume.
