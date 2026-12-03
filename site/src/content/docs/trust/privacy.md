---
title: What it reads, stores and sends
description: Exactly what Scintle reads on your machine, what it keeps, and what leaves it.
---

## What it reads

- **Claude's own folder, `~/.claude`**: your session transcripts and the plans Claude saves.
- **Folders you add, and nothing else.** There's no scanning of your disk, your repos or your work folders. See [Folders Scintle reads](/scintle/using/folders/).

Nothing is read with a model until you say yes on the consent screen.

## What it stores

A folder at `~/.local/share/scintle` (or `$XDG_DATA_HOME/scintle`), readable only by you. Its database, `scintle.db`, holds:

- the redacted text of your sessions, while their transcripts exist. When Claude Code deletes a transcript, its text is deleted here too.
- your ideas, their events, and a short redacted quote and excerpt for each event. These stay after the transcript is gone; they're the history.
- digests of documents in folders you added, until you remove the folder.

Beside it: the logos drawn for your ideas, research reports you asked for, the server's log, and the usage-sharing setting.

**Redaction happens before anything is stored or sent.** It removes provider API keys and tokens, private keys, JWTs, bearer tokens, secret-named assignments (`DB_PASSWORD=…`, `"password": "…"`), credentials in URLs, email addresses and your username in paths. It never guesses from randomness alone, so commit hashes and IDs survive as evidence. It's tested against a synthetic history full of secrets on every change.

## What it sends

- **To your own `claude` command.** Scintle runs `claude -p` with your login, so text goes to Anthropic under your account, exactly as when you chat. At most 200 calls a day by default, counting every call below, including the ones you start. Each call takes its place under the limit before it's sent, so actions running at the same time can't go past it. It does this to:
  - read your sessions and documents into ideas, after you say yes;
  - draw a logo for an idea, after you say yes;
  - answer a question you type in ⌘K, when you ask;
  - research an idea, when you press **Research**.

  Your yes covers the first two. Saying no stops them before the next call. ⌘K and **Research** run only when you start them, whether reading is on or off, and a Research already running finishes its calls.

  These calls get none of your MCP servers, settings or hooks, and can't ask for more. Only Research's search and reading steps get a tool, the one each step needs (below); every other call has none.
- **Into your own Claude chats, through the companion.** When a prompt names one of your ideas, Scintle adds one line to it: the idea's name and ID, and that Claude can look up its history. If Claude does, the history becomes part of that chat, which goes to Anthropic like the rest of it. Nothing is added for a name mentioned only in a path or a quote. Turn it off with `/scintle companion off`.
- **To the web, only when you press Research.** Research makes three calls, so the one that reads pages never sees your idea:
  1. A web search, with the idea's brief. Search words come from your idea.
  2. Reading the pages that search returned, and only those sites. This call isn't told your idea.
  3. Writing the report, with no tools at all.
- **An anonymous daily count, only if you said yes.** Off by default. See [Telemetry](/scintle/trust/telemetry/).
- **Nothing else.** The board is served from `127.0.0.1`. It opens with a one-time link from `/scintle`, refuses requests from other pages, and nothing on it loads from the internet.

## This website

This documentation site runs no analytics and sets no cookies. It's hosted on GitHub Pages, which keeps its own server logs under [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## Deleting everything

Run `/scintle forget` in Claude Code, or delete the folder yourself:

```sh
rm -rf ~/.local/share/scintle
```

Uninstalling the plugin does **not** delete this folder, so your idea history survives a reinstall. See [Updating and uninstalling](/scintle/help/updating/).
