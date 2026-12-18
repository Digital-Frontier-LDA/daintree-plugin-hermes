#!/bin/bash
# Start a Hermes worker only when its guard is present, exact, executable and registered.
# Installed as ~/.local/bin/hermes-worker, the command of the plugin's "hermes-worker" agent.
# Hermes has no startup check of its own: it skips a missing or unapproved hook with a warning
# and runs on (agent/shell_hooks.py:154-182).
# Uses its own profile folder, so the person's ~/.hermes is never read or changed.
set -u
umask 077
refuse() { echo "worker-launch: $1; refusing to start (fail-closed)" >&2; exit 1; }
sha() { if command -v shasum >/dev/null; then shasum -a 256 "$1"; else sha256sum "$1"; fi 2>/dev/null | cut -d' ' -f1; }

[ -n "${HOME:-}" ] && [ -d "$HOME" ] || refuse "HOME is not a folder"
D="$HOME/.daintree/ga-shared/policy/hermes-worker-guard"
G="$D/hermes-worker-guard.sh"
C="$D/hermes-worker-config.yaml"
B="$HOME/.local/bin/hermes"
# Hermes trusts HERMES_HOME only in the form <root>/profiles/<name> (hermes_cli/main.py:444-453).
R="$HOME/.daintree/hermes-worker"
H="$R/profiles/worker"

# Any HERMES_ variable can switch hooks off or move the config: HERMES_SAFE_MODE,
# HERMES_IGNORE_USER_CONFIG, HERMES_HOME, HERMES_MANAGED_DIR.
[ -z "$(compgen -e | grep '^HERMES_')" ] || refuse "a HERMES_ variable is set"
[ ! -e /etc/hermes ] || refuse "a managed Hermes config exists"

# Only a prompt or an explicit resume. --safe-mode, --ignore-user-config and -p would drop the guard.
# Hermes looks for -p/--profile= anywhere in its arguments, so a prompt may not start with a dash.
case "$#:${1:-}:${2:-}" in
  0::) ;;
  2:-q:-*) refuse "prompt starts with a dash" ;;
  2:-q:*) ;;
  3:-Q:-q) case "$3" in -*) refuse "prompt starts with a dash" ;; esac ;;
  3:--no-restore-cwd:--resume)
    printf '%s\n' "$3" | grep -Eqx '[0-9]{8}_[0-9]{6}_[0-9a-f]{6}' || refuse "bad session id" ;;
  *) refuse "arguments not allowed" ;;
esac

[ -f "$G" ] && [ ! -L "$G" ] && [ -r "$G" ] || refuse "guard missing or unreadable"
[ -x "$G" ] || refuse "guard not executable"
[ "$(sha "$G")" = "a90ef6a56804bfda48e9832d86de8db5d133bfcf16070f0ff6c3601655cf50de" ] || refuse "guard hash mismatch"
[ -f "$C" ] && [ ! -L "$C" ] && [ -r "$C" ] || refuse "config missing or unreadable"
[ "$(sha "$C")" = "fd94fabdf1b12a5cacc6c3aa715aad292ec97f48134a6c0cbd8a6c46c34bf126" ] || refuse "config hash mismatch"
PATH=/opt/homebrew/bin:/usr/bin:/bin command -v jq >/dev/null || refuse "jq missing"
[ -x "$B" ] || refuse "hermes missing"
[ -n "${FLYNN_API_KEY:-}" ] || refuse "FLYNN_API_KEY not set by the host helper"

for p in "$R" "$R/profiles" "$H"; do [ ! -L "$p" ] || refuse "worker profile is a symlink"; done
mkdir -p "$H" || refuse "cannot create the worker profile"
[ ! -e "$H/.env" ] && [ ! -L "$H/.env" ] || refuse "the worker profile has a .env"
# Written fresh on every start, so an edited or stale profile config cannot survive.
cp "$C" "$H/config.yaml.new" && mv -f "$H/config.yaml.new" "$H/config.yaml" || refuse "cannot write the profile config"
printf '{"approvals":[{"event":"pre_tool_call","command":"%s"}]}\n' '~/.daintree/ga-shared/policy/hermes-worker-guard/hermes-worker-guard.sh' > "$H/allow.new" &&
  mv -f "$H/allow.new" "$H/shell-hooks-allowlist.json" || refuse "cannot write the hook approval"
[ "$(sha "$H/config.yaml")" = "fd94fabdf1b12a5cacc6c3aa715aad292ec97f48134a6c0cbd8a6c46c34bf126" ] || refuse "profile config mismatch"

export HERMES_HOME="$H"
exec "$B" chat --cli --provider custom --base-url https://api.flynn.digitalfrontier.so \
  -m qwen3.8-27b-thinking --reasoning high "$@"
