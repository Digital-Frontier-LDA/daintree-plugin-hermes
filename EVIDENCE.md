# EVIDENCE — daintree-plugin-hermes 0.1.0 draft

Every manifest field is grounded below. Two immutable revisions:

- **Hermes Agent** — `NousResearch/hermes-agent` @ `f58fcc8118d9db092ad60d363d4a28520e08ac5a`
  (PyPI `hermes-agent` 0.21.0, MIT, `Requires-Python >=3.11,<3.14`).
- **Daintree plugin SDK** — `daintreehq/daintree` @ `65dbea3a71e9cf6dc4f312cea5387f400000689e`
  (pinned source snapshot used for all schema/behavior reads).

No runtime behavior has been exercised; all Hermes-side facts are
source-pinned, all Daintree-side facts are schema/source-pinned.

## 1. Publisher / package identity (Hermes)

| Fact | Evidence (Hermes @ f58fcc81) |
|---|---|
| Package `hermes-agent`, author Nous Research | `pyproject.toml:4` (name), `:16` (authors) |
| Version 0.21.0, MIT | `hermes_agent.egg-info/PKG-INFO` (`Version: 0.21.0`, `License-Expression: MIT`) |
| Console scripts | `pyproject.toml` `[project.scripts]` :391-393 — `hermes = hermes_cli.main:main` (+ `hermes-acp`, `hermes-agent`) |
| Wrapper `hermes` (repo root) | `from hermes_cli.main import main; main()` |
| Official launcher location | `~/.local/bin/hermes` (bash wrapper exec'ing the venv python on the repo `hermes` script; confirmed on this machine, 2026-12-12) |
| Default interface = classic REPL (not TUI) | `hermes_cli/main.py:218-244` `_config_default_interface_early()` → `"cli"` unless config `display.interface: tui`; `:249-270` `_wants_tui_early` precedence `--cli` > `--tui`/`HERMES_TUI=1` > TTY gate > config |
| `--cli` forces the classic REPL | `hermes_cli/_parser.py:269-272` (chat subparser): `--cli` — "Force the classic prompt_toolkit REPL (overrides display.interface=tui)" |
| Session-id shape | `cli.py:2825`: `self.session_id = resume or f"{self.session_start.strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:6]}"` → `<YYYYMMDD_HHMMSS>_<6 lowercase hex>` |
| `approvals` defaults incl. `single_query_mode: deny` | `hermes_cli/config_defaults.py:1498-1516` (`"mode": "smart"`, `"timeout": 300`, `"cron_mode": "deny"`, `"single_query_mode": "deny"`, `"unattended_mode": "deny"`); comment `:1491-1496`: `-q` sessions have nobody to answer approval prompts — deny blocks instantly |

## 2. `command` / `args` / prompt transport

`plugin.json`: `command: "hermes"`, `args: ["chat", "--cli"]`.

- `--cli` (base arg, not a prompt form) forces the classic prompt_toolkit
  REPL and overrides any user `display.interface: tui` setting
  (`_parser.py:271-272`), so the launched surface — and therefore every
  detection pattern below — is fixed regardless of host config.
- `-q`/`-Q`/`-m`/`--provider`/`--resume`/`--no-restore-cwd` live on the
  **chat subparser**, not the top-level parser, so `chat` must be the base arg:
  `hermes_cli/_parser.py:177` `_build_chat_parser`, `:187`
  `subparsers.add_parser("chat", …)`; chat flags `-q/--query` `:192-196`,
  `--query-file` `:197-201`, `-m/--model` `:209-211`, `--provider`
  `:219-221`, `-Q/--quiet` `:223-225`, `--resume` `:226-228`, `--in` `:232`,
  `--continue/-c` `:233`. Top-level carries only `-z/--oneshot` `:111-116`,
  `-m/--model` `:124-126`, `--provider` `:127-130`, `--resume` `:138-140`,
  `--continue/-c` `:148-149` (comment `:108`: top-level `-m/--provider` pair
  with `-z` without `chat`).
- **Prompt is one argv element** (quoted by Daintree; no shell metacharacter
  interpretation): Daintree prompt-form args reject control characters
  (`agents.ts:405-412`) and the spawner quotes non-safe tokens
  (`agentSettings.ts:1179-1187` `quoteAgentArg`). Hermes reads the query
  verbatim from argv (`-q`); `--query-file` exists as a file-based alternative
  (`_parser.py:197-201`).
- **Interactive first prompt** — `initialPromptForm.interactive.args:
  ["-q", "{prompt}"]`: `-q` on a real TTY "seeds an interactive session
  (submitted literally as the first turn)" (`_parser.py:193-195`). Daintree
  launches through node-pty (real TTY), so the REPL stays open after the
  first turn.
- **Headless** — `initialPromptForm.headless.args: ["-Q", "-q", "{prompt}"]`
  + `caveat: "exits-after-reply"`: `-Q` = quiet, "Only output the final
  response and session info" (`_parser.py:223-225`); `-q` "combined with
  --oneshot or -Q, or on a non-TTY, it answers and exits" (`:193-195`).
- **Composition proof** (Daintree @ 65dbea3a): base `args` first, then
  preset/recipe/settings flags, then prompt form "appended after every other
  launch argument" (`shared/types/agentSettings.ts:1120-1156`
  `buildAgentLaunchArgs`; `:1163-1188` `appendPromptForm`). Resulting
  interactive launch: `hermes chat --cli [-m M --provider P …] -q "PROMPT"` —
  every flag is a valid chat-subparser flag after `chat`
  (`_parser.py:209,219,271`). `subcommand` is **not** used: it would splice
  into the base args, but our base `args` is already exactly
  `["chat", "--cli"]`.
- **Headless single-query safety**: the headless form is `-Q -q`, i.e. a
  single-query session. If it hits a dangerous command, Hermes applies
  `approvals.single_query_mode` — default `deny` (block instantly;
  `config_defaults.py:1498-1516`, comment `:1491-1496`). Effective settings
  are per-installation and require Linux proof; the manifest only carries
  `caveat: "exits-after-reply"`.
- **cwd**: the REPL runs in the process cwd (Hermes records it per session;
  `--no-restore-cwd` / `--in` exist at `_parser.py:141-146,230-232`). No
  `--in` is declared; Daintree sets the pane cwd itself.

## 3. `initialPromptForm` schema conformance

`agents.ts:651-667` `AgentPromptFormSchema`: `args` 1-20 entries, `{prompt}`
exactly once **as a whole arg**; `caveat` ∈ {`may-be-ignored`,
`exits-after-reply`}. Both forms satisfy this. `PROMPT_FORM_PLACEHOLDER` and
the "appended after" rule: `shared/config/agentRegistry.ts:709,717-719`.

## 4. `resume`

`plugin.json`:
```json
{ "kind": "session-id",
  "args": ["--no-restore-cwd", "--resume", "{sessionId}"],
  "sessionIdPattern": "(?:^|\\n)[ \\t]*hermes --resume (\\d{8}_\\d{6}_[0-9a-f]{6})(?=[ \\t]*\\r?(?:\\n|$))",
  "quitCommand": "/exit" }
```

Explicit session-id resume only: no `resumeLatestArgs` — bare `-c`/`--continue`
without `--in` does not prove workspace scope for a capture-less latest launch.

| Fact | Evidence |
|---|---|
| Exit hint text | `hermes_cli/cli_session_mixin.py:1308` `print("Resume this session with:")`, `:1317` `print(f"  hermes --resume {self.session_id}{profile_flag}")`, `:1321` `Session:` line |
| Hint is printed on `/exit`/`/quit` | `cli.py:3170-3171` `_SLASH_DISPATCH` (`exit`/`quit` → `_cmd_exit`); `cli.py:3168` "A handler returning False exits the REPL."; `hermes_cli/cli_loops_mixin.py:33-45` `_cmd_exit` returns `False` on clean exit; `cli.py:3855` `run()` → `cli.py:3909` `self._print_exit_summary()`; `_print_exit_summary` def `cli_session_mixin.py:1263` (TUI shutdown path: `cli.py:3965` `_tui_shutdown` → `:4012`) |
| `sessionIdPattern` = one capture group matching the hint | Captures the generated ID (`cli.py:2825`) on a complete unqualified line. Hermes appends `-p <profile>` for named profiles (`cli_session_mixin.py:1308–1317`). Such hints require manual resume so the user can retain the profile argument. Daintree compiles its matcher with `gd` (`electron/services/pty/sessionIdCapture.ts:116–126`), so the pattern recognizes line boundaries explicitly. |
| `--no-restore-cwd` before `--resume` | chat flag `hermes_cli/_parser.py:228`: "Don't cd into a resumed session's recorded working directory." — the pane stays in its own directory; top-level twin at `:141` |
| `quitCommand` required by `sessionIdPattern` | `agents.ts:517-521` refine ("sessionIdPattern needs a quitCommand to trigger the agent's resume hint"); `/exit` is a real command (`cli.py:3171`) |
| No `resumeLatestArgs` (deliberate) | explicit session-id resume only: bare `-c`/`--continue` without `--in` does not prove workspace scope for a capture-less latest launch, so no latest fallback is declared |
| Resume build | Daintree `buildResumeCommand` (`agentSettings.ts:1286-1331`): `hermes` + persisted flags + `--no-restore-cwd --resume <id>`; the persisted base args `["chat", "--cli"]` ride along → `hermes chat --cli --no-restore-cwd --resume <id>` (chat is the default subcommand: `_parser.py:177-178`; `--cli`/`--no-restore-cwd` are chat flags: `:271,228`) |
| Schema conformance | `agents.ts:490-529`: `args` holds `{sessionId}` exactly once (`holdsSessionIdTokenOnce` :443); `sessionIdPattern` exactly one capture group, no token (:502-510); `quitCommand` no token (:417-420); `resume.args` entries are plain args ≤256 chars, no control chars (:405-412) |

**Auto-resume is not claimed.** Daintree's `resume` is data-only
({sessionId} templating expanded when the user resumes); nothing here
auto-restarts a session.

## 5. `detection` — every pattern grounded

Launched surface: the **classic REPL** (default interface, §1). The Node/React
TUI (`ui-tui/src/…`) has different strings (`running…`/`ready`/`✓ <duration>`/
⚠⏳✓ tab glyphs) and is **not** what this plugin launches; those strings are
deliberately excluded.

**The manifest is a conservative detector: it does not promise complete state
tracking.** Only the source-grounded classic slow-command busy line plus the
existing default boot-banner and idle-prompt matchers are declared.

| Tier | Pattern | Grounding (Hermes @ f58fcc81) |
|---|---|---|
| `primaryPatterns` (busy/working) | `^⏳ .{2,}$` | `hermes_cli/cli_stream_mixin.py:515` `print(f"⏳ {status}")` in `_busy_command`; statuses `:28-35` (`_SLOW_COMMAND_STATUS`, e.g. `Searching skills...`) |
| `bootCompletePatterns` | `Available Skills` | `hermes_cli/banner.py:837` (banner right panel), banner built at REPL boot via `hermes_cli/cli_loops_mixin.py:58,91` + `hermes_cli/cli_info_mixin.py:95,125,153` |
| | `/help for commands` | `hermes_cli/banner.py:853` (banner summary line) |
| `promptPatterns` (idle input) | `^\s*❯\s` | default skin `prompt="❯"` `hermes_cli/skin_engine.py:60`; `get_active_prompt_symbol(fallback="❯")` `:448` |
| confidences / scan | 0.95 / 0.7, `scanLineCount: 10` | same shape as built-in `qwen` (`shared/config/agents/qwen.ts:93-105`) |

Deliberately **not** declared (per review): the broad ellipsis streaming-tail
pattern (`cli_stream_mixin.py:447`) and the timer-only status-bar regexes
(`cli_status_bar_mixin.py:526-541`) — those match a normal streaming turn and
would over-claim a "busy" state without a grounded busy line; the braille
frames (`cli.py:163`, consumed at `cli_stream_mixin.py:510-511`) are the
command spinner's frames, not a pinned per-line format. Consequence: a turn
that only streams model output (no slow command) may not register a primary
match — the runtime busy test (§7, item 4) records the observed lines and,
only if the owner/PA directs, adds a further grounded pattern.

Approval state (normal confirmations preserved): `hermes_cli/callbacks.py:102-158`
`approval_callback` (choices `once/session/always/deny` `:122`, timeout
denies `:157`); rendered panel title `⚠️  Dangerous Command`
(`hermes_cli/cli_tui_mixin.py:167`) with labels `Allow once` / `Allow for
this session` / `Add to permanent allowlist` / `Deny` / `Show full command`
(`:46-52`). These are not detection patterns (approval is a human action,
not an agent state) — documented for the runtime test.

## 6. `detection`/`packages`/`nativePaths`/`executableNames` schema conformance

- patterns: strings ≤256 chars, valid JS regex, ≤50 per array (`agents.ts:341-360`);
  confidences ∈ [0,1] (`:363`); `primaryPatterns` non-empty required,
  `scanLineCount` 1-1000 (`:373-402`)
- `packages.pypi` normalized lowercase-hyphen (`agents.ts:601-609`):
  `hermes-agent` ✓ (real PyPI name, §1)
- `nativePaths` rooted at `~/` with safe segments (`agents.ts:562-570`):
  `~/.local/bin/hermes` ✓ (PyPI/uv/pipx standard install path; `packages`
  discovery covers the rest per `docs/plugins/contribution-points.md`)
- `executableNames` lowercase, not a launcher (`agents.ts:261-267`): `hermes` ✓
- `id: hermes` not in `BUILT_IN_AGENT_IDS` (`shared/config/agentIds.ts`) ✓
- `command: hermes` passes `isSafePluginAgentCommand` (`agents.ts:317-331`) ✓
- capability `agent:register` present (`validation/agents.ts:22-30`) ✓
- no `permissionBypassArgs` (so no bypass-token conflict, `validation/agents.ts:191-226`) ✓
- `supportsContextInjection: false` (no verified context-injection mechanism
  claimed; default per `agents.ts:686`) ✓

## 7. Runtime gaps — exact offline Linux tests (pending)

Environment: sanctioned Linux box, Hermes installed from the pinned revision,
model backend pointed at an **existing authorized synthetic backend**,
deterministic local fixtures. Run in a disposable directory; never real
credentials or production data.

1. **Discover**: with `hermes` off-PATH, verify Daintree finds it via
   `~/.local/bin/hermes` (nativePaths) / `packages.pypi`.
2. **Launch + boot**: open the `hermes` agent pane; assert the screen shows
   `Available Skills` and `/help for commands` (bootComplete) and the idle
   `❯` prompt line (promptPatterns).
3. **Prompt / follow-up**: send a first prompt through the interactive form;
   assert a follow-up prompt works in the same pane (the turn runs; the
   detector is conservative, so do NOT require a primary match for a
   plain streaming turn).
4. **Busy / wait / blocked**: run a fixture that triggers a slow built-in
   command (e.g. `/skills search`) and assert the `⏳ <status>` line
   (primaryPatterns) shows; then trigger a fixture that requests a dangerous
   command and assert the `⚠️  Dangerous Command` panel with `Deny` works
   (normal confirmations preserved). Record whether a pure-thinking turn shows
   any declared-detectable line; if not, that is the documented detection gap
   (no pattern added without owner/PA direction).
5. **Exit + resume**: send `/exit`; assert `Resume this session with:` /
   `  hermes --resume <id>` where `<id>` matches
   `\d{8}_\d{6}_[0-9a-f]{6}` (sessionIdPattern capture); resume via
   `hermes chat --cli --no-restore-cwd --resume <id>` (assert history
   restored and the pane stays in its own cwd). No `--continue`/latest
   fallback is declared, so this path is not tested.
6. **Headless / failure**: `hermes chat --cli -Q -q "<fixture>"` non-TTY → final
   response + session info, exit 0; then a fixture that errors → assert the
   failure text matches **no** declared pattern (pane reports failed, not
   stuck-working).
7. **Interface forcing**: because base `args` carry `--cli`, the classic
   REPL is launched even if the host `config.yaml` sets
   `display.interface: tui` (`_parser.py:271-272`), so the detection patterns
   above always apply to this agent. A separate TUI detection variant is out
   of scope.

The **pinned support claim awaits these Linux runs + PA review.**

## 8. Icon

`icons/hermes.svg` is an **original, self-authored** single-path mark (an
"H" in the Hermes banner gold `#FFD700`, the accent color of
`HERMES_AGENT_LOGO` at `hermes_cli/banner.py:60-66`). No third-party asset
is copied, so no attribution/license is required; it is not a Daintree SDK
icon id but a plugin-relative `iconId` (allowed form, same as the Pi
plugin's `./icons/pi.svg`).

## 9. Packaging scope — production vs disposable

- **Runtime dist files: not needed.** The plugin ships zero executable code;
  Daintree only reads the manifest and discovers the external `hermes`
  binary. The `.dntr` bundles exactly: `plugin.json`, `icons/`, `skills/`,
  `README.md`, `LICENSE` (see `.dntrignore`; `EVIDENCE.md`, `package.json`,
  lockfiles, `.planning/`, `audit-logs/`, `.claude/` are dev-only).
- **Production packaging** (authorized Linux, **pre-provisioned pinned Daintree
  SDK only** — no `npm install`, no fallback zip):
  Follow the [packaging procedure](./README.md#packaging-authorized-linux-pre-provisioned-pinned-sdk-only)
  from a clean export of the reviewed commit. The pinned SDK takes its package
  directory from the current working directory
  (`packages/daintree-plugin/src/cli.ts:127–147`,
  `packages/daintree-plugin/src/commands/package.ts:190–191,265–280`).
  Cross-platform byte identity of `.dntr` builds is not guaranteed
  (`docs/plugins/distribution.md`): build the release artifact once, on Linux,
  and pin the SHA-256.
- **Disposable validation**: `daintree-plugin validate` on a throwaway copy of
  the source tree (a directory, not the `.dntr` — the built `.dntr` is the
  release artifact and is not validated as a path) checks schema/manifest
  conformance without installing into or activating in a real Daintree install.

## 10. Static checks performed in this draft (no interpreters run)

- All three declared detection patterns + `sessionIdPattern` reviewed as JS
  regex sources (balanced classes/parens, valid quantifiers; `sessionIdPattern`
  uses exactly one capture group and excludes qualified or partial exit hints).
- `plugin.json` and `package.json` reviewed for JSON well-formedness
  (quote/escape/comma discipline; backslashes in patterns are proper JSON
  escapes).
- Manifest field-by-field conformance walk against §3/§6 above.
- The distribution contract in README identifies the five expected archive
  entries. Linux packaging will verify the actual contents.
- Authoritative re-check on the Linux box (pre-provisioned pinned SDK):
  `daintree-plugin validate .`.

## 11. Deliberately not declared (and why)

- `--yolo` / `permissionBypassArgs` — would bypass approvals; task requires
  normal prompts/confirmations.
- `launchMcp` — no Daintree MCP injection requested; Hermes has its own
  MCP support (`/mcp`, `--reload-mcp`) which is left to the user's config.
- Model/provider/model-catalog — no model claims; `-m`/`--provider` are
  pass-through flags usable from the Daintree agent settings (verified to
  land on the chat subparser, §2).
- `resumeLatestArgs` — removed per review: bare `-c`/`--continue` without
  `--in` does not prove workspace scope for a capture-less latest launch, so
  explicit session-id resume only is declared.
- Broad ellipsis (`… {preview}`) and timer-only status-bar busy regexes —
  removed per review: they match normal streaming turns and would over-claim
  a busy state; only the grounded classic slow-command line is declared.
- TUI-specific detection — `--cli` in base `args` forces the classic REPL
  (`_parser.py:271-272`), so TUI patterns do not apply.
