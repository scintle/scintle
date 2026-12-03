---
title: Changelog
description: What changed in each Scintle release.
---

## 0.1.13

- The "✦ Scintle saved …" row above the prompt goes away on your next prompt, or after 2 minutes. Everything it names stays on the board.
- The daily cap of model calls holds when actions overlap. Each call takes its place under the cap before it's sent, so two ⌘K questions at once, or an Ask during Research, can't go past it. Research holds all three of its calls while it runs and gives back any it doesn't send. Thanks again to [karanb192](https://github.com/karanb192).
- The privacy page now says what your yes to reading covers: reading and logos. ⌘K and Research run only when you start them, and a Research already running finishes.

## 0.1.12

- A quiet **Star** button on the board, and one in Help and feedback.
- Scintle asks for a GitHub star once, ever: on the board once it has found 5 ideas, or in Claude Code after it has given Claude an idea's history 3 times, whichever comes first.

## 0.1.11

- ⌘K Ask and Research now count toward the daily cap of model calls, like everything else. At the cap, Ask says so and Research doesn't start until its three calls fit. Thanks to [karanb192](https://github.com/karanb192) for spotting it.

## 0.1.10

**Security.** Fixes for six findings reported privately by [crenshawdev](https://github.com/crenshawdev) (GHSA-632g-22hp-9g2q). Thank you.

- `/scintle:plan` can only run its own brief command, and only you can start it; Claude can't run it on its own. The brief is handed to Claude as a record to read, not instructions to follow.
- Links inside a folder you added are skipped, so a link can't make Scintle read a file outside that folder or stop the server from starting.
- A whole document is redacted before it's shortened, so a cut can't leave part of a private key behind. Redaction also catches quoted keys such as `"password": "…"` and `.netrc` passwords, and runs again once over text stored earlier.
- The board opens with a one-time link and a session that ends when the server stops, instead of a lasting token. Hooks, `/scintle` and the companion check that the server they reach is Scintle's before sending anything.
- The board refuses requests from other pages on your machine, even ones served from another `127.0.0.1` port.
- Model calls run in a folder inside Scintle's own data folder, not in the shared temp folder.

**Also:**
- `npx scintle install` shows clear next steps after installing, and Ctrl+D at its question means no.
- The "where you left off" line cuts a long quote at a word, with an ellipsis.

## 0.1.9

- The README has its own Usage section.

## 0.1.8

- A clearer description and keywords in the plugin listing, and a rewritten README.

## 0.1.7

- If `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` or a cloud provider is set where Claude Code starts, its `claude -p` bills that instead of your Claude plan. Scintle now says so on the consent card and at the top of the board, with how to switch back.
- The project menu's Folders, Usage sharing and Help and feedback lose their trailing dots.

## 0.1.6

- Plan implementation shows the idea's story instead of a raw brief: how it got here, its lifecycle, decisions and dead ends with the words behind them, and what Claude will be asked. Copy brief, the `/scintle:plan` command and Plan in a new session sit on one row.
- The description now says it plainly: Scintle finds your ideas on its own; you never type one in.

## 0.1.5

- The "saved" line above the prompt says it's Scintle, names the idea and the kinds of update ("Scintle saved from this chat: a research report, a linked doc +2 more on Scintle"), and its **Open timeline** button lands on the first of those moments on the board, not the top of the idea.

## 0.1.4

- With an idea open, Replay plays just that idea's story, and the replay feed shows even with an idea open.
- The line under your prompt tells where an idea came from ("merged from …"), says "Pick it up" when you're coming back to one, and shows one line per story, not one for each parent.
- Fixes: dates in warnings were a day early west of UTC; decisions recorded with only a quote showed no text in the band and the line.

## 0.1.3

- Two commands: `/scintle` and `/scintle:plan` (`/scintle:dashboard` stands in for `/scintle` where Claude Code doesn't load mods). The rest are words after `/scintle`: `add`, `sync`, `stop`, `companion`, `telemetry`, `forget` (they were `/scintle:add` and so on).
- `/scintle:plan` on its own opens a picker of your ideas.
- The Claude Code companion ships in the plugin, on by default: Claude can look up an idea you name, a line under your prompt shows what it found, and it warns when you're about to repeat something you dropped. `/scintle companion off` turns it off.
- Usage sharing asks on a later day, not at first run, and says which features were used.
- Turning reading off now stops an import already running, before its next model call.
- Every model call runs with no tools, MCP servers, settings or hooks, and can't ask for more; a test holds this.
- Research is three calls: a web search, then reading only the pages that search returned (without your idea), then writing the report with no tools.
- The usage-sharing question is one short line.

## 0.1.2

- `/scintle` opens the board as written. It was only reachable as `/scintle:scintle`; it is now a skill, which Claude Code runs by its bare name. Claude never opens the board on its own.

## 0.1.1

- Dropping an idea asks an optional "Anything to remember?" in your own words; it shows on the timeline.
- `/scintle:plan` briefs now include how the idea ended or paused (dropped, parked, released), with the reason.
- "Plan in a new session" in the plan dialog opens a terminal running `/scintle:plan` in the idea's folder (macOS Terminal, or `x-terminal-emulator` on Linux), and copies the command when it can't.
- Board links like `#idea=I-010` open that idea.
- Local endpoints for a Claude Code companion (find an idea by name or topic, read its history), token-protected like the rest; nothing calls them yet.
- `npx scintle install` is published to npm.

## 0.1.0 (beta)

The first public beta.

- An idea board built from your Claude Code sessions: stable IDs, typed history, lineage.
- Lineage (River and Constellation) with replay and scrubbing, and a lifecycle Board.
- Corrections with undo; drop reasons; questions instead of guesses on merges, pivots and revivals.
- Folders you add are read for plans and specs.
- `/scintle:plan` hands an idea's history to Claude's planner.
- Opt-in anonymous daily usage count, with no ID.
- Help and feedback with copyable, redacted diagnostics.
- `/scintle:forget` deletes everything Scintle stored.
