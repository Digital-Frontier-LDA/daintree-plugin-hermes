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

| File (fleet home) | sha256 | mode |
|---|---|---|
| `~/.daintree/ga-shared/policy/hermes-worker-guard/hermes-worker-guard.sh` | `a90ef6a56804bfda48e9832d86de8db5d133bfcf16070f0ff6c3601655cf50de` | `0444` |
| `~/.daintree/ga-shared/policy/hermes-worker-guard/hermes-worker-launch.sh` | *staged: compute at PR head* | `0444` |

The guard is a single self-contained bash script (bash + jq only, no other files).
The launcher below is the launch-time fail-closed wrapper.

## Steps, per Mac (Pro, Mini, Air)

1. **Check Hermes:** the launcher is the official one at `~/.local/bin/hermes`
   (execs the profile venv python). Note the installed version for the record
   (do not run `hermes --version` to probe it here; read the egg-info on the box).
   The guard does not depend on a specific version — it depends only on Hermes's
   `pre_tool_call` shell-hook contract (exit 2 blocks; `fail_closed` blocks on
   error/timeout/garbage), pinned at `v1.0.5` commit `e84079c3…`.
2. **Fetch the exact commit** into a fresh temp folder (`mktemp -d`), never the live
   checkout:
   `git clone --no-checkout https://github.com/Digital-Frontier-LDA/daintree-plugin-hermes.git "$T" && git -C "$T" checkout <HEAD> -- guard/hermes-worker-guard.sh`
3. **Copy to the pinned folder:** `D=~/.daintree/ga-shared/policy/hermes-worker-guard`;
   `mkdir -p "$D"`; copy the script there as `hermes-worker-guard.sh`; write the
   launcher (below) as `hermes-worker-launch.sh`.
4. **Make them read-only:** `chmod 0444 "$D"/hermes-worker-guard.sh "$D"/hermes-worker-launch.sh`.
5. **Check hashes:** `shasum -a 256 "$D"/hermes-worker-guard.sh "$D"/hermes-worker-launch.sh`
   must equal the table (guard above; launcher computed at PR head). On any mismatch,
   delete the copies and stop.
6. **Register the hook** in `~/.hermes/config.yaml` (idempotent — do not clobber other
   keys):
   ```yaml
   hooks:
     pre_tool_call:
       - command: "~/.daintree/ga-shared/policy/hermes-worker-guard/hermes-worker-guard.sh"
         fail_closed: true
         timeout: 30
   ```
7. **Allowlist the pair** (an unattended worker has no TTY to answer the first-use
   prompt). Append to `~/.hermes/shell-hooks-allowlist.json` (`{"approvals":[…]}`),
   keeping any existing entries:
   ```json
   { "event": "pre_tool_call",
     "command": "~/.daintree/ga-shared/policy/hermes-worker-guard/hermes-worker-guard.sh",
     "approved_at": "<UTC now>" }
   ```
   (The exact `command` string must match step 6 byte-for-byte — the allowlist keys on
   the command string, not the script hash.)
8. **Remove the temp folder** (`rm -rf "$T"`).

## Launcher (launch-time fail-closed) — `hermes-worker-launch.sh`

Every Hermes worker is started through this, never `hermes` directly. It verifies the
guard is present, readable, and allowlisted, and exits non-zero otherwise, so a worker
is never started unguarded (the guarantee the hook itself cannot provide).

```bash
#!/usr/bin/env bash
# Launch-time fail-closed for a Hermes worker: refuse to start unless the guard is
# present, readable, and allowlisted. (Hermes has no startup fail-closed hook.)
set -u
D=~/.daintree/ga-shared/policy/hermes-worker-guard
G="$D/hermes-worker-guard.sh"
A=~/.hermes/shell-hooks-allowlist.json
[ -r "$G" ] || { echo "worker-launch: guard missing or unreadable; refusing to start (fail-closed)" >&2; exit 1; }
# sha256 of the guard must equal the pinned value (recipe table).
h=$(shasum -a 256 "$G" | cut -d' ' -f1)
[ "$h" = "a90ef6a56804bfda48e9832d86de8db5d133bfcf16070f0ff6c3601655cf50de" ] || { echo "worker-launch: guard hash mismatch; refusing to start (fail-closed)" >&2; exit 1; }
# The (event, command) pair must be allowlisted (jq only).
jq -e --arg c "$G" '.approvals[] | select(.event=="pre_tool_call" and .command==($c|sub("^~"; (input|split("["[0] // "~")))))' "$A" >/dev/null 2>&1 \
  || { echo "worker-launch: guard not allowlisted; refusing to start (fail-closed)" >&2; exit 1; }
# The key comes from the host's reviewed helper at runtime — never argv/config.
# (Example; the real helper is the reviewed Keychain helper, same as the qwen worker.)
: "${FLYNN_API_KEY:?FLYNN_API_KEY must be set by the launcher's reviewed helper}"
exec hermes chat --cli --provider custom \
  --base-url https://api.flynn.digitalfrontier.so \
  -m qwen3.8-27b-thinking --reasoning high \
  --accept-hooks "$@"
```
(The allowlist check above is illustrative; the exact jq filter is finalized when the
launcher is committed, and proven in the canary.)

## Verify (once per Mac, after install)

1. **Launch-time fail-closed:** run the launcher with the guard moved aside (or the
   allowlist entry removed) — it must print `refusing to start (fail-closed)` and exit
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
4. **Record:** append Mac name, Hermes version, the two hashes and the screen path to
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
