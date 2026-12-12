---
description: How to operate the Nous Research Hermes Agent CLI (hermes) — launch, sessions, resume, models, flags.
---

# Operating Hermes

Hermes Agent (Nous Research) is a Python agent CLI. PyPI package `hermes-agent`,
console script `hermes`. The default interface is the classic prompt_toolkit REPL
(`hermes chat`); a separate Node/React TUI exists behind `--tui` and is not what
Daintree launches.

## Launch

- `hermes` / `hermes chat` — open the interactive REPL in the current directory.
- `hermes chat -q "PROMPT"` — seed the first turn. On a real TTY the prompt is
  submitted literally as the first turn and the REPL stays open (this is what
  Daintree's interactive prompt form uses). On non-TTY stdio, or combined with
  `-Q`, it answers and exits.
- `hermes chat -Q -q "PROMPT"` — quiet headless: suppress banner, spinner and
  tool previews; print only the final response and session info, then exit.
  Note: a single-query (`-q`) session that hits a dangerous command is
  governed by `approvals.single_query_mode` in `config.yaml` — the default is
  `deny` (block instantly, agent finds another way); an unattended single-query
  run has nobody to answer an approval prompt, so it blocks for the full
  timeout otherwise.
- `--query-file PATH` reads a single query from a file (or `-` for stdin) and is
  mutually exclusive with `-q`; nothing is shell-interpreted.

## Sessions and resume

- Session IDs are `<YYYYMMDD_HHMMSS>_<6 lowercase hex>` (e.g.
  `20250305_091523_abcd12`), generated as timestamp + `uuid4().hex[:6]`.
- On exit the REPL prints `Resume this session with:` / `  hermes --resume <id>`
  (plus a `Session:` line).
- `hermes --resume <id>` — resume a session by id.
- `hermes --resume <title>` — resume by title.
- `--no-restore-cwd` — don't cd into the resumed session's recorded working
  directory; `--in DIR` scopes resume lookups to a workspace directory.
  (Daintree's resume form uses `hermes chat --cli --no-restore-cwd --resume <id>`
  so the pane stays in its own directory.)
- In the REPL, `/resume <id|title|number>` lists/resumes; `/exit` (or `/quit`)
  ends the session and prints the resume hint.

## Model and provider

- `hermes -m MODEL` — model override for this invocation (e.g.
  `anthropic/claude-sonnet-4`); also settable via `HERMES_INFERENCE_MODEL`.
- `hermes --provider NAME` — provider override (built-in or user-defined from
  `config.yaml providers:`). The persistent provider lives in `config.yaml`
  (`model.provider`); `hermes setup` configures it.
- `--reasoning LEVEL` — reasoning effort for this run (none…ultra).
- `--toolsets A,B` — enable specific toolsets for the run.
- `-s/--skills` — preload skills (repeatable).

## Behavior and approvals

- Normal runs keep all confirmations: dangerous commands raise an approval
  prompt with choices once / session / always / deny (plus view when the command
  is long). An approval timeout denies the command.
- The classic REPL shows a live status line while a turn runs (tool icon + label
  + elapsed timer, e.g. `  ⚡ Reading file  ( 12.3s · 412)`) and `⏳ <status>`
  for slow built-in commands.
- `--yolo` exists but intentionally bypasses approvals — Daintree does not
  declare or pass it.

## Notes for automation

- Headless runs (`chat --cli -Q -q`) answer a single query and exit. Interactive
  launches stay attached.
- For a named Hermes profile, use the profile-qualified resume hint Hermes
  prints on exit.
