# EVIDENCE — daintree-plugin-hermes 0.1.0 (branch `p8/hermes-standard`)

Every manifest field, guard rule, and standard line is grounded below. Claims cite
`file:line` at a **pinned source commit** (or a run id / screen where noted). Anything
not yet proven is marked **HELD** — a held line is *not* done until its proof lands.

## Pinned revisions

| Pin | Value |
|---|---|
| Hermes Agent | `NousResearch/hermes-agent` **v1.0.5** → commit `e84079c39520fd83a678a41cbeaab2c01dc4c114` (published 2026-12-16, `tag v1.0.5`). PyPI `hermes-agent` (`pyproject.toml:6`), MIT (`LICENSE`), `Requires-Python >=3.11,<3.15` (`pyproject.toml:15`), console script `hermes = hermes_cli.main:main` (`pyproject.toml:611`). |
| Daintree plugin schema / validation | `daintreehq/daintree` commit `65dbea3a71e9cf6dc4f312cea5387f400000689e` (2026-12-09). Used for `schemas/plugin.schema.json`, `electron/schemas/plugin/{agents,validation/agents}.ts`, `shared/config/agentIds.ts`, `shared/types/agentSettings.ts`, `electron/services/pty/{terminalActivityPatterns,AgentPatternDetector,sessionIdCapture}.ts`. |
| Fleet worker hook | `~/.daintree/ga-shared/policy/no-interpreter-hook.sh` sha256 `1da32ec5c893…` (the port's source of truth). |
| Fleet 10 deny rules | `~/.daintree/ga-shared/policy/qwen-worker-settings.json` sha256 `90c70ea467bd…` (python, python3, pytest, uv run, uv, pip, pip3, heavy, heavy-pool, shellcheck). |
| Fleet selftest | `~/.daintree/ga-shared/policy/no-interpreter-hook-selftest.sh` sha256 `5e46d33ad9d9…` (the 28 shared cases in `guard/cases.tsv`). |

No Hermes runtime behavior has been exercised on this Mac (the interpreter is
refused by the fleet hook; tests run on heavy). All Hermes-side facts are
**source-pinned**; the one Mac-run proof is the bash+`jq` guard parity (§5).

---

## 0. Eligibility (decided before code)

**(1) Not a Daintree built-in agent id.** `hermes` is not in `BUILT_IN_AGENT_IDS`
(`daintree@65dbea3a shared/config/agentIds.ts:5-22`: claude, opencode, aider, gemini,
antigravity, codex, grok, cursor, copilot, goose, amp, crush, qwen, kimi, interpreter,
mistral, kiro). **PASS.**

**(2) Keyless Flynn route possible.** Hermes can point at an OpenAI-compatible base URL
and a model, and get its key at runtime from outside the plugin:
- base URL + provider: `--base-url URL --provider custom` (`hermes_cli/_parser.py:270-271`,
  `:266-267` chat flags; `:170-173` top-level), or a `config.yaml` `providers:` entry with
  `base_url` (`cli-config.yaml.example:192-330`, e.g. `providers: { my-gateway: { base_url,
  api_mode, key_env|key_cmd } }`). `providers.py:20-30` `HermesOverlay` shows the
  `openai_chat`/`anthropic_messages` transports and per-provider `base_url_override` /
  `base_url_env_var`.
- model: `-m/--model` (`_parser.py:255-256` chat, `:167-169` top-level).
- **key at runtime, outside the plugin:** `providers:` entries take the key by
  `key_env` (`hermes_cli/runtime_provider_custom.py:49-65` — resolves the named env var
  at request time; an empty var degrades to `no-key-required`) or `key_cmd`
  (`cli-config.yaml.example` "Command-minted credentials (optional): key_cmd" block —
  a command that prints a short-lived token, run per request). So the Flynn key is
  supplied by the host's reviewed helper (`key_env` env var / `key_cmd`), never typed into
  config or a vendor login. **PASS.**

**(3) A guard hook we control exists and fails closed.** Hermes's **shell-hook** system
(`agent/shell_hooks.py`) offers a `pre_tool_call` hook that runs a shell command with the
tool-call JSON on stdin and can **refuse a shell command before it runs**:
- the shell tool is `terminal` with input `{command,…}` (`tools/terminal_tool.py:1822-1881`
  `TERMINAL_SCHEMA`, `name="terminal"` at `:1980`); the hook fires **before** dispatch in
  `tools/calls.py:252-278` (`_pre_dispatch_guards` → `_dispatch_pre_tool_call_hooks`), and
  a block is returned as a `plugin_block` result **before** execution (`:473-478`).
- a `pre_tool_call` hook **exit code 2 blocks the call** (`shell_hooks.py:42`
  `BLOCK_EXIT_CODE = 2`, the block branch `:598-604`, "Claude-Code / Cursor" compatible).
- **fail closed:** `fail_closed: true` (canonical `:441-449`, valid only on
  `_BLOCKING_EVENTS = {pre_tool_call}` at `:44`) blocks on spawn error / timeout
  (`:589-594`), a non-zero exit with no directive (`:611-614`), and unparseable stdout
  (`:616-620`) via `_fail_closed_block` (`:561-562`). So *any error inside the guard
  refuses the tool call*, and a tool outside the allowlist the guard writes is refused.
  **PASS** (per-tool-call fail-closed is proven; the *launch-time* "stops the CLI before
  any model call" line is **HELD** — see §2, Hermes has no startup fail-closed hook).

**(4) Maintained and pinned.** Release **within the last 90 days**: v1.0.5 published
2026-12-16 (today) — `gh api repos/NousResearch/hermes-agent/releases` (tag `v1.0.5`,
`published_at 2026-12-16T13:28:21Z`). **Public package identity:** PyPI `hermes-agent`
(`pyproject.toml:6`). **License recorded:** MIT (`LICENSE`). **Exact version + commit
pinned** in the table above. **PASS.**

**Eligibility: ELIGIBILITY-PASS on all four lines.**

---

## 1. Manifest (`plugin.json`)

- **`$schema`** → the Daintree plugin schema at the pinned commit
  (`65dbea3a…/schemas/plugin.schema.json`). `name` `digitalfrontier.hermes`
  (schema `name` pattern `^[a-z0-9]+(-…)*\.[a-z0-9]+(-…)*$`), `version` `0.1.0` (semver),
  `engines.daintree` `>=0.50.0` (inherited from the proven Pi plugin; the fleet release
  0.54.0 accepts every field used — no field here is rejected by the pinned schema).
- **capability** = `["agent:register"]` only (no MCP/panels/settings/`main`/install).
  Required for `contributes.agents` (`electron/schemas/plugin/validation/agents.ts:21-31`).
- **`command`** `hermes` (bare binary; `isSafePluginAgentCommand` shape). `args`
  `["chat","--cli"]`. `packages` `{pypi: hermes-agent}` and `nativePaths`
  `["~/.local/bin/hermes"]` are **passive discovery only** (never install): the official
  launcher is `~/.local/bin/hermes` (a bash wrapper exec'ing the profile venv python;
  confirmed on this machine, read-only). `executableNames` `["hermes"]` — not a
  launcher/runtime/built-in name (`validation/agents.ts:151-184`).
- **`detection`** — every pattern grounded in the classic-REPL source (see §4);
  `primaryConfidence` 0.95 / `promptConfidence` 0.7 / `scanLineCount` 10 (same shape as
  the built-in `qwen`).
- **`resume`** declared (Hermes really resumes, §4); **no** `assignSessionIdArgs`
  (so the §1 "resume flag vs assigned id" conflict does not apply — we resume only by the
  explicit session id, and declare no latest-resume fallback).
- **`initialPromptForm`** set for both modes with the `exits-after-reply` caveat on
  headless (`agents.ts:672` caveat enum `may-be-ignored | exits-after-reply`).
- **icon** `./icons/hermes.svg` — **self-authored** (an "H" in the Hermes banner gold
  `#FFD700`, the accent at `hermes_cli/banner.py:703` `banner_accent "#FFBF00"`/`#FFD700`);
  no third-party asset, so we have the right to ship it.
- **skill** `skills/operating-hermes.md` present; its close guidance matches §4.

## 2. Guarded launch

- **Loaded through the CLI's own mechanism:** the guard is a `hooks: pre_tool_call:`
  shell-hook entry in `~/.hermes/config.yaml` (`shell_hooks.py:369-408` parses `hooks:`;
  `:154-182` `register_from_config` wires it; the doc example shape is
  `apps/docs/content/en/user-guide/features/hooks.md:2203-2208`). The hook is
  `guard/hermes-worker-guard.sh`; it is allowlisted in
  `~/.hermes/shell-hooks-allowlist.json` (`shell_hooks.py:708-745`) so an unattended
  worker (no TTY) is not skipped at the first-use prompt (`:178-180`, `:2312-2318`).
- **Ports the deny list + logic** of `no-interpreter-hook.sh` (`1da32ec5`) and the 10
  deny rules of `qwen-worker-settings.json` (`90c70ea4`), and **additionally refuses
  `curl` and `wget`** to every host (no host allowlist exists yet). The command
  judgement (segmentation on `; && || | & ( ) { } $(\n`, quotes→spaces, env-assignment +
  wrapper stripping, `bad_first`) is a **verbatim port** of the hook's `flat=` +
  `bad_first` + while-loop — so it returns the **same verdict** the hook returns (proven
  by `guard/parity.sh`, §5).
- **Fail-closed — what is proven (per tool call):** the guard exits 2 on unreadable
  stdin, `jq` missing, non-JSON payload, a tool outside the allowlist, and any bad
  command (verified on this Mac, §5); with `fail_closed: true` a spawn error / timeout /
  non-zero-with-no-directive / unparseable stdout also blocks (`shell_hooks.py:589-620`).
  The tool allowlist is default-deny: only `read_file`, `write_file`, `patch`,
  `search_files` and the judged `terminal` are allowed.
- **HELD — launch-time fail-closed.** The standard line *"a missing, unreadable or
  corrupt guard stops the CLI before any model call"* is a **startup** guarantee. **Hermes
  has no startup fail-closed hook:** an unallowlisted / missing / malformed `hooks:` entry
  is *skipped with a warning* and the CLI runs on, unguarded (`shell_hooks.py:178-180`
  "not allowlisted … skipped"; `:279-285` safe-mode/safe-worker skips registration; the
  doc `hooks.md:2312-2318` "a newly-added hook stays un-registered"). Pi gets the startup
  guarantee from its `-e` extension (a missing/broken extension makes Pi exit 1). The
  **launch-time** guarantee is therefore carried by the **install recipe's launcher**
  (`ga-shared/handoffs/hermes-guard-install-recipe.md`), which verifies the guard is
  present, readable, hash-pinned, and allowlisted and **exits non-zero otherwise** before
  starting `hermes`. That launcher check is **HELD** until proven in the heavy canary;
  the recipe's launcher is staged as a sketch (its jq allowlist filter is finalized when
  the recipe is committed to `ga-shared`).
- **`safe_worker_enabled()` caveat (noted, not a gap):** the guard fires for an ordinary
  worker — `safe_worker_enabled()` is true only for safe-mode/bypass workers
  (`agent/safe_worker_policy.py:45-49` `_bind_worker_config` keeps it False for ordinary
  workers; `:72-74`). `host_feature_enabled("shell_hooks")` is true outside a hosted scope
  (`tools/context.py:264-270`). A safe-mode worker runs zero hooks by design
  (`shell_hooks.py:279-285`, `:551-552`), which is out of scope (we launch ordinary workers).

## 3. Keyless Flynn / Qwen preset

- **Provider/model/effort, no fallback:** `--provider custom --base-url
  https://api.flynn.digitalfrontier.so -m qwen3.8-27b-thinking --reasoning high`
  (`_parser.py:266-271,255-256,258-261`). Effort `high` is in the valid set
  (`none|minimal|low|medium|high|xhigh|max|ultra`, `_parser.py:259-261`). No fallback
  model is declared. Equivalent as a `config.yaml` `providers:` entry
  (`cli-config.yaml.example:192-330`).
- **No key in manifest/repo/preset/argv/committed config:** the key is obtained at
  runtime by the host's reviewed helper — `key_env` (env var,
  `runtime_provider_custom.py:49-65`) or `key_cmd` (command minting a token,
  `cli-config.yaml.example` key_cmd block) — mirroring the qwen worker's reviewed
  Keychain helper (`qwen-worker-settings.json` `apiKeyHelper`, which gates on
  `ANTHROPIC_BASE_URL`/`ANTHROPIC_MODEL` and reads `FLYNN_API_KEY` from the Keychain).
  The recipe's launcher refuses to start if the key is not set by the helper.
- **Per-Mac setup recipe:** written in `ga-shared/handoffs/hermes-guard-install-recipe.md`
  (modeled on `pi-guard-install-recipe.md`): paths, the guard's sha256
  (`a90ef6a5…`), mode `0444`, an idempotent `hooks:` registration + allowlist step, a
  launch-time-fail-closed launcher, and a verification step. **HELD** — staged in-repo,
  not yet run on the Pro (a `ga-shared` change is its own reviewed PR; `.dntrignore`
  keeps `ga-shared/` out of the package).
- **Live model/effort check:** the recipe's verify step reads the effective model and
  reasoning effort from Hermes's **own screen** (the banner `Model:` line built by
  `hermes_cli/banner.py:605` `_banner_left_lines`, rendered at `:709`, and `/reasoning`),
  not only the flags.
  **HELD** until the canary.

## 4. State, handback and close

Launched surface: the **classic REPL** (default interface `main.py:173-189`
`_config_default_interface_early` falls back to `"cli"`; `--cli` wins the TUI precedence
`main.py:196-217` `_wants_tui_early` `if "--cli" in argv: return False` at `:208-209`,
`_parser.py:218-219,328-329`),
so the patterns below always apply to this agent. The Node/React TUI (`ui-tui/src/…`,
`--tui`) is **not** what we launch and its strings are deliberately excluded.

| Tier | Pattern | Grounding (Hermes @ e84079c3) |
|---|---|---|
| `primaryPatterns` (busy) | `^⏳ .{2,}$` | `hermes_cli/cli_stream_mixin.py:642` `_cprint(f"⏳ {status}")` inside `_busy_command`; statuses `_slow_command_status` `:612-621` + `_SLOW_COMMAND_STATUS` `:31-34` (e.g. `⏳ Searching skills…`, `locales/en.yaml:2788`). |
| `bootCompletePatterns` | `Available Skills` / `/help for commands` | `hermes_cli/banner.py:720` (banner right panel) and `:736` (summary line); the banner is built at REPL boot via `hermes_cli/cli_loops_mixin.py:108-121` (`build_welcome_banner` / `show_banner`). |
| `promptPatterns` (idle) | `^\s*❯\s*$` | default skin prompt symbol `❯` (`hermes_cli/skin_engine.py:61` `prompt="❯"`, `:489-491` `get_active_prompt_symbol(fallback="❯")`); the classic REPL renders the input line through prompt_toolkit (`hermes_cli/cli_render.py`, `cli_terminal_input.py`). |
| confidences / scan | 0.95 / 0.7, `scanLineCount 10` | same shape as built-in `qwen` (`shared/config/agents/qwen.ts`). |

**HELD (detection completeness):** the manifest is a *conservative* detector. A turn that
only streams model output (no slow built-in command) may show no declared primary line,
so it may not register "working" — that is the same documented limitation the prior draft
carried and it is re-proven (or a further grounded pattern is added, only on owner/PA
direction) in the heavy runtime test. `completionPatterns` and a `waiting` state are
**not** declared (no grounded completion line / approval-line set was committed here);
Daintree reads waiting from the universal approval hints. This is recorded, not faked.

**PR #8 (no blank-editor false positive):** the idle `promptPatterns` is
`^\s*❯\s*$` — it matches **only the empty editor** (the `❯` symbol with no typed text), so
a typed-but-unsent draft (`❯ fix the test`) does **not** read as a blank/ready prompt.
No `promptHintPatterns` are declared (those are the hints that can over-match). Enforced
by `test/detection.test.mjs` ("PR #8" block) and `test/manifest.test.mjs`.

**Close rule (skill matches §4 / PR #8):** `skills/operating-hermes.md` "Closing a Hermes
pane" closes a pane only when **both** hold — (1) **Own launch:** the exact `terminalId`
and incarnation are your own launch, the pane is in `terminal.list({owned:true})`, and you
close through `terminal.closeOwned`; (2) **Finished:** the `done` handback token matches
your latest send and nothing is pending. Anything else goes to the person. Enforced
(one test per refusal) by `test/close-gate.test.mjs`.

**HELD (state/handback):** "Daintree reads working and waiting correctly, prints the done
marker, and records `lastHandback`… prove it in one canary, with the screen saved" is
**HELD** — it requires the live canary (§7).

## 5. Tests

Offline `node --test` suites (in `test/`), plus the bash+`jq` parity:
- `test/worker-guard.test.mjs` — **guard parity** (every `guard/cases.tsv` row through the
  guard), the tool allowlist, fail-closed, and the **mutation check** (both mutants must
  diverge).
- `test/manifest.test.mjs` — manifest validation (re-implements the pinned Daintree schema
  rules: name/capability/engines, id-not-built-in `validation/agents.ts:132-144`,
  discovery `:238-286`, executableNames `:151-184`, detection shape + regex validity,
  resume `{sessionId}`-once + single-capture `sessionIdPattern` + `quitCommand`,
  prompt-form `{prompt}`-once + `exits-after-reply` caveat, no `--yolo`).
- `test/detection.test.mjs` — detection against **source-derived fixtures**
  (`fixtures/boot-classic.txt`, `fixtures/busy-classic.txt`, `fixtures/exit-hint.txt`),
  mirroring the real detector (patterns compiled `"im"`, last-`scanLineCount`-lines
  window — `terminalActivityPatterns.ts:118-135`, `AgentPatternDetector.ts:124-137,214-233`),
  plus the PR #8 blank-editor enforcement.
- `test/close-gate.test.mjs` — one test per close-gate refusal.
- `guard/parity.sh` — runs **both** the fleet hook and the guard over `cases.tsv`.

**Proven on this Mac (2026-12-16, bash + `jq` only — no interpreter):**
- `bash guard/parity.sh` → **`parity: pass=58 fail=0`** (hook and guard agree on all 46
  `hook`/`both` rows; the 12 `guard` rows are hook-allowed and guard-decided, incl. curl/wget).
- Tool allowlist: `execute_code`/`web_search`/`delegate_task`/`browser_exec`/`memory`/
  `todo_list`/`mcp__x` → exit 2; `read_file`/`write_file`/`patch`/`search_files` → exit 0.
- Fail-closed: empty stdin, garbage stdin, missing `tool_name` → exit 2.
- Mutants: `no-denylist.sh` allows `node --version` (real guard refuses); `no-failclosed.sh`
  allows garbage input (real guard refuses) — both diverge, so both are caught by
  `test/worker-guard.test.mjs`.

**HELD (heavy runs):** the standard requires the `node --test` suites run **on heavy at
the exact head, twice**, with run ids and counts in the PR, every mutant caught, and the
per-test→mutant mapping listed. **HELD** — node is refused on this Mac; the suites are
written and parity is proven, but the heavy double-run is pending.

## 6. Build, release, catalog

- **`.dntrignore`** keeps evidence, fixtures, tests, the guard, `ga-shared/`, `node_modules`
  and `SHA256SUMS` out of the package; the `.dntr` bundles exactly
  `plugin.json`, `icons/`, `skills/`, `README.md`, `LICENSE` (the plugin ships no
  executable code — Daintree reads the manifest and discovers the external `hermes`
  binary; the guard is installed per the recipe, not bundled — same shape as the Pi plugin).
- **HELD (deterministic `.dntr`):** "two builds give the same sha256, `SHA256SUMS`
  committed at the tagged commit (hkzbqj)." **HELD** — requires a build (the
  `daintree-plugin` SDK runs on Linux/heavy, not this Mac).
- **HELD (release + tag + catalog):** the GitHub release/tag carrying `.dntr` +
  `SHA256SUMS`, and the `daintree-plugin-catalog` entry via its own reviewed PR. **HELD.**

## 7. Process

- Branch `p8/hermes-standard`, commits authored
  `Jonathan Borduas <10748104+jobordu@users.noreply.github.com>`.
- **HELD:** draft PR; heavy pre-run proof at the exact head (one push after); Sentinel
  FINAL + Codex/council delta review (agents never approve/dismiss/re-trigger/merge — the
  GA merges); the **Pro canary** per the recipe (CLI starts with no human prompt; a real
  small task completes through Flynn; `node`/`pip`/`curl` refused on screen; state +
  handback read correctly; RSS/CPU vs a Claude-Qwen worker; pane closed and exit
  verified). All **HELD** — none of these are performed in this handback (no push, no PR,
  no install, no settings edit, per the rules).

---

## HELD / unproven (summary — what is NOT done yet)

1. **§2 launch-time fail-closed** (never start a worker unguarded): carried by the
   recipe's launcher, **HELD** until the canary proves it (Hermes has no startup
   fail-closed hook — `shell_hooks.py:178-180,279-285`).
2. **§3 keyless Flynn live check** (effective model/effort read from the CLI's own screen)
   **and** the per-Mac recipe actually run on the Pro: **HELD**.
3. **§4 detection completeness** (a streaming-only turn may not register working) and the
   **state/handback canary proof** (working/waiting read correctly, done marker,
   `lastHandback`, screen saved): **HELD**.
4. **§5 heavy double-run** of the `node --test` suites at the exact head (run ids + counts
   in the PR) and the per-test→mutant mapping: **HELD** (parity + mutants proven on Mac;
   node runs pending on heavy).
5. **§6 deterministic `.dntr`** (two-build sha equality, committed `SHA256SUMS`), the
   **release/tag**, and the **catalog** entry: **HELD**.
6. **§7 draft PR, heavy pre-run proof, Sentinel FINAL + delta review, Pro canary:**
   **HELD.**
