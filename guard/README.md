# Hermes worker guard

A Hermes `pre_tool_call` shell hook that makes a Hermes worker refuse, fail-closed,
the commands the fleet's Claude Code worker hook refuses. It ports
`~/.daintree/ga-shared/policy/no-interpreter-hook.sh` (sha256 `1da32ec5…`), which
also covers the 10 deny rules of `qwen-worker-settings.json` (`90c70ea4…`:
python, python3, pytest, uv run, uv, pip, pip3, heavy, heavy-pool, shellcheck).

Hermes's own guard mechanism is the **shell-hook** system (`agent/shell_hooks.py`):
a `hooks: pre_tool_call:` entry in `~/.hermes/config.yaml` runs a shell command with
the tool-call JSON on stdin; exit code **2** blocks the call (Claude-Code/Cursor
compatible), and `fail_closed: true` additionally blocks on spawn error, timeout,
or unparseable output. This guard is that shell command.

| File | Role |
|---|---|
| `hermes-worker-guard.sh` | The hook: a tool allowlist + a verbatim port of the hook's command judgement (segmentation, env-assignment/wrapper stripping, `bad_first`), plus curl/wget. |
| `cases.tsv` | Shared cases: the hook selftest's 28 (`5e46d33a`), plus extras (the 46 `hook`/`both` rows, plus the `guard` additions). |
| `parity.sh` | Runs **both** the real fleet hook and this guard over `cases.tsv` (bash + jq) and proves they agree. **Ran on this Mac 2026-12-16: `parity: pass=58 fail=0`.** |
| `mutants/no-denylist.sh`, `mutants/no-failclosed.sh` | Two deliberately weakened guards; each must diverge from the real guard (caught by `test/worker-guard.test.mjs`, mutation-check block). |
| `../test/worker-guard.test.mjs` | `node --test` suite (on heavy): guard parity, tool allowlist, fail-closed, and the mutation check. |

## Launch

```
hermes chat --cli --provider custom --base-url https://api.flynn.digitalfrontier.so \
  -m qwen3.8-27b-thinking --reasoning high --accept-hooks
```

The guard is **not** a launch flag — it is the `hooks: pre_tool_call:` config entry
(allowlisted, see the install recipe in `ga-shared/handoffs/`). `--accept-hooks`
auto-approves the guard's `(event, command)` pair for an unattended worker (no TTY
prompt); it is the documented headless consent path (`shell_hooks.py` `_resolve_effective_accept`).

## What it refuses

- **Tools (allowlist, default-deny):** only `read_file`, `write_file`, `patch`,
  `search_files` (file tools) and `terminal` (judged below) are permitted. Every
  other tool — `execute_code`, `web_search`, `delegate_task`, `browser_*`, `memory`,
  `todo_list`, MCP tools, unknown names — is refused (`exit 2`). This is the
  fail-closed net: anything not explicitly a file tool or the judged terminal is refused.
- **`terminal` commands:** the first word of every command segment (split on `;`,
  `&&`, `||`, `|`, `&`, `( ) { }`, `$(` and newlines, with quotes treated as spaces)
  after stripping `NAME=value` and the wrappers `bash sh zsh dash ksh env exec xargs
  nohup time command builtin source . sudo nice timeout`.
  - Refused: `python*`, `pytest`, `py.test`, `pip*`, `uv`, `uvx`, `heavy`,
    `heavy-pool`, `shellcheck`, `unittest`, `node`, `ruby`, `perl`, `deno`, `bun`,
    `*-tests.sh`, `*_test.sh`, `*.py`.
  - **Beyond the hook:** `curl` and `wget`, always. No host allowlist exists yet, so
    "unknown hosts" is every host; adding one needs a GA decision.
  - `bash -n` / `sh -n` (syntax-check only) and reading files that mention these words
    stay allowed.

## Fail-closed — what is proven and what is not

**Proven (per tool call):**
- The guard exits **2** on: unreadable stdin, `jq` missing, non-JSON payload, a tool
  outside the allowlist, and any command the ported policy judges bad. A `pre_tool_call`
  exit 2 blocks the call — *with or without* `fail_closed` (`shell_hooks.py`
  `_evaluate_result`, the `BLOCK_EXIT_CODE` branch).
- With `fail_closed: true`, a spawn error, timeout, non-zero exit with no directive, or
  unparseable stdout also blocks (`_fail_closed_block`). So a crash inside the guard
  refuses the call rather than allowing it.

**Not met by the plugin (recorded, not papered over):** the standard's line
*"a missing, unreadable or corrupt guard stops the CLI before any model call"* is a
**launch-time** guarantee that Pi gets from its `-e` extension (a missing/broken
extension makes Pi exit 1 before the session starts). **Hermes has no startup
fail-closed hook**: an unallowlisted, missing, or malformed `hooks:` entry is *skipped
with a warning* (`shell_hooks.py` `register_from_config`, the "not allowlisted … skipped"
log), and the CLI runs on — unguarded. The shell-hook mechanism is per-tool-call
fail-closed only.

Therefore the **launch-time** fail-closed (don't start a worker without the guard) is
carried by the per-Mac install recipe / its launcher, not by the manifest or the hook:
the recipe (a) pins the guard file by sha256 and makes it `0444`, (b) allowlists the
`(event, command)` pair, and (c) its launch wrapper verifies the guard is present,
readable, and allowlisted and exits non-zero otherwise — so a worker is never started
without it. This launcher check is a recipe responsibility, to be proven in the
heavy canary, and is marked **held** in `EVIDENCE.md`.

## Known gaps (shared with the hook, kept for parity)

The guard judges words, not what bash will execute. Allowed by both the hook and the
guard: `eval node -v`, `"no"de -v` (quotes become spaces, so the first word is `no`),
`npm test` / `npx …` (run node indirectly), a script written with `write_file` and run
with `sh script.sh`, and `!command` typed by a person. Closing them needs an OS-level
sandbox or a shared rule change, for both the hook and the guard.
