---
name: dashboard
# /scintle itself is the companion's command (hooks/companion.tsx); this is the same thing for sessions where mods don't load.
description: Open your Scintle idea board, or run one of its commands (add, sync, stop, companion, telemetry, forget)
argument-hint: "[add | sync | stop | companion | telemetry | forget]"
# Only the person opens the board; Claude never does it on its own.
disable-model-invocation: true
# Exactly the command below, so nothing else runs unasked in this turn (GHSA-632g-22hp-9g2q).
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/server/run.mjs" slash:*)
---

!`node "${CLAUDE_PLUGIN_ROOT}/server/run.mjs" slash $ARGUMENTS`

Repeat the text above to the user exactly, and nothing else. Never run this command again yourself.
