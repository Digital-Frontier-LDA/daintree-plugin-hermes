---
description: How to operate the Nous Research Hermes Agent CLI (hermes) — launch, sessions, resume, models, flags, and the worker guard.
---

# Operating Hermes

Hermes Agent (Nous Research) is a Python agent CLI. PyPI package `hermes-agent`,
console script `hermes` (the launcher execs the profile venv python on the repo
`hermes` script; the official install location is `~/.local/bin/hermes`). The
default interface is the classic prompt_toolkit REPL (`hermes chat`); a separate
Node/React TUI exists behind `--tui` and is **not** what Daintree launches
(`--cli` forces the classic REPL, overriding any `display.interface: tui`).

## Launch

- `hermes` / `hermes chat` — open the interactive REPL in the current directory.
- `hermes chat -q "PROMPT"` — seed the first turn. On a real TTY the prompt is
  submitted literally as the first turn and the REPL stays open (this is what
  Daintree's interactive prompt form uses). On non-TTY stdio, or combined with
  `-Q`, it answers and exits.
- `hermes chat -Q -q "PROMPT"` — quiet headless: suppress banner, spinner and
  tool previews; print only the final response and session info, then exit.
  Note: a single-query (`-q`) session that hits a dangerous command is governed
  by `approvals.single_query_mode` in `config.yaml` — the default is `deny`
  (block instantly, the agent finds another way); an unattended single-query
  run has nobody to answer an approval prompt, so it would otherwise block for
  the full timeout.
- `--query-file PATH` reads a single query from a file (or `-` for stdin) and is
  mutually exclusive with `-q`; nothing is shell-interpreted.

## Sessions and resume

- Session IDs are `<YYYYMMDD_HHMMSS>_<6 lowercase hex>` (e.g.
  `20261216_103015_ab12cd`), generated as `strftime("%Y%m%d_%H%M%S")` +
  `uuid4().hex[:6]` (`session_rules/session_ids.py`).
- On exit the REPL prints `Resume this session with:` /
  `  hermes --resume <id>` (plus a `  hermes -c "<title>"` line). For a named
  (non-default) profile Hermes appends ` -p <profile>` to the hint; those
  sessions need manual resume so the profile is retained.
- `hermes --resume <id>` — resume a session by id (or title, or `latest`).
- `--no-restore-cwd` — don't cd into the resumed session's recorded working
  directory; `--in DIR` scopes resume lookups to a workspace directory.
  (Daintree's resume form uses `hermes chat --cli --no-restore-cwd --resume <id>`
  so the pane stays in its own directory.)
- In the REPL, `/exit` (or `/quit`) ends the session and prints the resume hint.

## Model and provider

- `hermes -m MODEL` — model for this run (e.g. `anthropic/claude-sonnet-4`);
  also settable via `HERMES_INFERENCE_MODEL`.
- `hermes --provider NAME` — provider override (built-in or a user-defined
  `config.yaml providers:` entry). The persistent provider lives in
  `config.yaml` (`model.provider`); `hermes setup` configures it.
- `--base-url URL --provider custom` — an explicit OpenAI-compatible endpoint
  for the `custom` provider; `--api-key` supplies a per-launch key (not
  persisted). A `providers:` entry may instead name the key by `key_env`
  (an environment variable) or mint it with `key_cmd` — so a key can be
  obtained at runtime from outside the plugin, never stored in argv/config.
- `--reasoning LEVEL` — reasoning effort for this run
  (none|minimal|low|medium|high|xhigh|max|ultra).
- `-t/--toolsets A,B` — enable specific toolsets; `-s/--skills` — preload
  skills (repeatable).

## Worker preset (keyless Flynn)

For a fleet worker, launch the `hermes-worker` agent, never `hermes`. Its launcher refuses to
start unless the guard is installed exactly (recipe in `ga-shared/handoffs/`), fixes the
provider, model and effort, and accepts only a first prompt or an explicit session id. A
prompt that starts with a dash is refused. The Flynn key comes from the host's reviewed
helper as `FLYNN_API_KEY`, never from the plugin or argv.

## Behavior and approvals

- Normal runs keep all confirmations: a dangerous command raises an approval
  prompt with choices once / session / always / deny (plus "show full command"
  when it is long); an approval timeout denies the command.
- The classic REPL shows `⏳ <status>` while a slow built-in command runs (e.g.
  `⏳ Searching skills...`) and an idle `❯` prompt when ready for input.
- `--yolo` exists but intentionally bypasses approvals — Daintree does not
  declare or pass it.

## Worker guard

A guarded worker runs under the Hermes `pre_tool_call` shell hook
(`guard/hermes-worker-guard.sh`): only the file tools and the judged `terminal`
tool are allowed, the interpreter/test-runner/heavy/curl/wget deny list is
enforced (a port of `ga-shared/policy/no-interpreter-hook.sh`), and any guard
error refuses the call (fail-closed per tool call). See `guard/README.md` for
what is and is not fail-closed, and the install recipe for the launch-time
"never start unguarded" check.

## Closing a Hermes pane (matches Daintree close guidance / PR #8)

Closing a Hermes worker pane is **only** when **both** of these hold:

- **Own launch:** the exact `terminalId` and incarnation are **your own** launch,
  the pane is in `terminal.list({ owned: true })`, and you close it through
  `terminal.closeOwned`. A pane you did not launch (or one you cannot identify as
  yours) is never closed by you.
- **Finished:** the `done` handback token matches your **latest** send, and
  nothing is pending.

**Anything else goes to the person.** That means: a pane that is not yours, a pane
that is yours but whose `done` token does not match your latest send (an old/foreign
handback), a pane with work still pending, or any ambiguity — all of it is left
open and handed to the person rather than closed. Daintree reads a pane's
working/waiting state from the detection patterns in `plugin.json` and records the
`lastHandback`; the close decision follows the two rules above and nothing inferred
from a blank editor (a typed-but-unsent draft is not a finished pane).

## Notes for automation

- Headless runs (`chat --cli -Q -q`) answer a single query and exit (the
  manifest's `exits-after-reply`). Interactive launches stay attached.
- For a named Hermes profile, use the profile-qualified resume hint Hermes
  prints on exit (Daintree resumes only the default-profile id shape
  `<8 digits>_<6 digits>_<6 hex>`).
