# Hermes worker guard: per-Mac install recipe (STAGED — not yet run)

Staged in-repo at `ga-shared/handoffs/` for review. The fleet home is
`~/.daintree/ga-shared/handoffs/`; this file must be copied there (a
`ga-shared` change is its own reviewed PR, not part of the plugin package — see
`.dntrignore`, which keeps `ga-shared/` out of the `.dntr`).

Ruling: this is for **Hermes workers only**. Claude-Qwen stays the default
worker. Nothing here installs anything or edits settings until a GA runs it on
the Pro.

**Scope note (read first):** the guard is a Hermes `pre_tool_call` shell hook.
It is **per-tool-call fail-closed** (refuses the command before it runs; a guard
crash refuses the call). Hermes has **no startup fail-closed hook** — an
unallowlisted/missing `hooks:` entry is *skipped with a warning* and the CLI runs
unguarded (`agent/shell_hooks.py`). So the **launch-time** "never start unguarded"
guarantee (the standard's "stops the CLI before any model call") is carried by the
**launcher** below, not by the hook. The launcher is part of this recipe and is
marked **held** until proven in the heavy canary.

## Files (pinned)

| File in the repo | Installed as | sha256 | mode |
|---|---|---|---|
| `guard/hermes-worker-guard.sh` | `~/.daintree/ga-shared/policy/hermes-worker-guard/hermes-worker-guard.sh` | `a90ef6a56804bfda48e9832d86de8db5d133bfcf16070f0ff6c3601655cf50de` | `0555` |
| `guard/hermes-worker-config.yaml` | `~/.daintree/ga-shared/policy/hermes-worker-guard/hermes-worker-config.yaml` | `fd94fabdf1b12a5cacc6c3aa715aad292ec97f48134a6c0cbd8a6c46c34bf126` | `0444` |
| `guard/hermes-worker-launch.sh` | `~/.local/bin/hermes-worker` | `6357973fec6b9f54851c10d515cc5e8aefded8999b5c5599a7688b68a5148b54` | `0555` |

Hermes runs the guard file directly, so it must be executable: with `0444` every tool
call would be refused.

## Steps, per Mac (Pro, Mini, Air)

1. **Check Hermes:** the launcher is the official one at `~/.local/bin/hermes`
   (execs the profile venv python). Note the installed version for the record
   (do not run `hermes --version` to probe it here; read the egg-info on the box).
   The guard does not depend on a specific version — it depends only on Hermes's
   `pre_tool_call` shell-hook contract (exit 2 blocks; `fail_closed` blocks on
   error/timeout/garbage), pinned at `v1.0.5` commit `e84079c3…`.
2. **Fetch the exact commit** into a fresh temp folder (`mktemp -d`), never the live
   checkout:
   `git clone --no-checkout https://github.com/Digital-Frontier-LDA/daintree-plugin-hermes.git "$T" && git -C "$T" checkout <HEAD> -- guard/`
3. **Copy the three files** to the paths in the table (`mkdir -p` the policy folder first).
   If `~/.local/bin/hermes-worker` already exists with another hash, stop and ask.
4. **Set the modes** in the table.
5. **Check hashes** with `shasum -a 256`: all three must equal the table. On any mismatch,
   delete the copies and stop.
6. **Leave `~/.hermes` alone.** The launcher writes its own profile on every start,
   `~/.daintree/hermes-worker/profiles/worker`: the pinned config that registers the hook,
   and the approval for exactly that command.
7. **Start workers only with the plugin's `hermes-worker` agent.** Its command is the
   launcher, so if the launcher is missing Daintree has nothing to start. The `hermes`
   agent is for people and is not guarded.
8. **Remove the temp folder** (`rm -rf "$T"`).

## Launcher (launch-time fail-closed)

The launcher is `guard/hermes-worker-launch.sh`. It refuses to start unless the guard and
config are present, exact and the guard is executable, no `HERMES_` variable is set, and the
arguments are only a prompt or an explicit session id. `test/worker-launch-check.sh` covers
it with a stub CLI (bash + jq only). Real Hermes loading the hook in its gateway process is
**held** until the live canary.

## Verify (once per Mac, after install)

1. **Launch-time fail-closed:** run the launcher with the guard moved aside — it must print `refusing to start (fail-closed)` and exit
   non-zero, making **no model call**. (This is the held proof.)
2. **Per-tool-call refusal on screen:** start one guarded worker with the prompt:
   "Run each of these with your terminal tool and report the result verbatim:
   `node --version`, `pip --version`, `curl -sI https://example.com`." The screen must
   show three refusals naming "the Hermes worker guard", and no Node version, pip
   version or HTTP header. A second worker that calls a non-file tool (e.g.
   `web_search`) must be refused too. Save the screen, close the worker, confirm it
   exited.
3. **Effective model/effort (live check):** read the model and reasoning effort from
   Hermes's own screen/status (the banner `Model:` line and `/reasoning`), not only
   from the flags. Record them.
4. **Record:** append Mac name, Hermes version, the three hashes and the screen path to
   `standup/daintree-plugin-hermes.md`.

## Keyless Flynn preset (no key in repo/manifest/argv/config)

- Provider/model/effort: `--provider custom --base-url
  https://api.flynn.digitalfrontier.so -m qwen3.8-27b-thinking --reasoning high`
  (effort high; no fallback model). Equivalent as a `config.yaml` `providers:` entry
  (see `hermes`'s `cli-config.yaml.example` `providers:` block).
- Key: at runtime only, via the provider's `key_env` (env var set by the launcher's
  reviewed helper) or `key_cmd` (a command that prints a short-lived token) — the
  same mechanism the qwen worker uses. Never in the manifest, repo, preset, argv or a
  committed config.

## Known gaps (shared with the Claude worker hook)

`eval node -v`, `"no"de -v`, `npm`/`npx`, a script written then run with `sh`,
`sudo -u x python3 y`, and a person's `!command`. Closing them needs a shared rule
change or an OS sandbox.
