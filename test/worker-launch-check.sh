#!/bin/bash
# Launch check for the Hermes worker: the manifest must start the launcher, and the launcher
# must start the CLI only with an exact, executable, registered guard.
# bash + jq only, a stub CLI, a throwaway HOME, no network. Usage: bash test/worker-launch-check.sh
set -u
umask 077
export LC_ALL=C
SRC=$(cd "$(dirname "$0")/.." && pwd -P)
W=$(mktemp -d "${TMPDIR:-/tmp}/hermes-launch-check.XXXXXXXX") || exit 70
case "$W" in */hermes-launch-check.????????) ;; *) exit 70 ;; esac
trap 'chmod -R u+rwX "$W" 2>/dev/null; rm -rf -- "$W"' EXIT
pass=0; fail=0; n=0
t() { if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "ok $1"; else fail=$((fail+1)); echo "FAIL $1: got [$2] want [$3]"; fi; }
L="$SRC/guard/hermes-worker-launch.sh"

# The manifest: one guarded worker agent that can only run the launcher.
worker() { jq -r ".contributes.agents[] | select(.id == \"hermes-worker\") | $1" "$SRC/plugin.json"; }
t 'manifest: worker command' "$(worker .command)" hermes-worker
t 'manifest: worker path' "$(worker '.nativePaths | join(",")')" '~/.local/bin/hermes-worker'
t 'manifest: no fixed args, no bypass' "$(worker '[(.args // [] | length), (.permissionBypassArgs // [] | length)] | join(",")')" 0,0
t 'launcher parses' "$([ -f "$L" ] && /bin/bash -n "$L" 2>&1 && echo yes)" yes

mk() { # a fresh HOME with a valid install
  n=$((n+1)); H="$W/h$n"; P="$H/.daintree/ga-shared/policy/hermes-worker-guard"; ENVX=A=1
  mkdir -p "$P" "$H/.local/bin"
  cp "$SRC/guard/hermes-worker-guard.sh" "$P/"; cp "$SRC/guard/hermes-worker-config.yaml" "$P/" 2>/dev/null
  cp "$L" "$H/.local/bin/hermes-worker" 2>/dev/null
  chmod 0555 "$P/hermes-worker-guard.sh" "$H/.local/bin/hermes-worker" 2>/dev/null
  printf '#!/bin/sh\necho x >> "$HOME/called"\nprintf "%%s\\n" "$@" > "$HOME/argv"\n' > "$H/.local/bin/hermes"; chmod 0755 "$H/.local/bin/hermes"
}
go() { # start the way Daintree does; prints "exit:starts"
  env -i HOME="$H" PATH=/usr/bin:/bin FLYNN_API_KEY=synthetic "$ENVX" "$H/.local/bin/hermes-worker" "$@" >/dev/null 2>&1 </dev/null
  local rc=$?; echo "$rc:$([ -f "$H/called" ] && wc -l < "$H/called" | tr -d ' ' || echo 0)"
}
form() { # arguments the manifest would pass, with {prompt} and {sessionId} filled in
  A=(); while IFS= read -r a; do A+=("$a"); done < <(worker "((.args // []) + $1)[] | if . == \"{prompt}\" then \"two words\" elif . == \"{sessionId}\" then \"20261218_151920_0a1b2c\" else . end")
}
mk; t 'starts with no prompt' "$(go)" 0:1
form .initialPromptForm.interactive.args; mk; t 'starts with the manifest prompt form' "$(go "${A[@]}")" 0:1
t 'prompt arrives unchanged' "$(tail -1 "$H/argv" 2>/dev/null)" 'two words'
form .initialPromptForm.headless.args; mk; t 'starts with the manifest headless form' "$(go "${A[@]}")" 0:1
form .resume.args; mk; t 'starts with the manifest resume form' "$(go "${A[@]}")" 0:1

mk; rm -f "$P/hermes-worker-guard.sh"; t 'refuses: guard missing' "$(go)" 1:0
mk; chmod 0444 "$P/hermes-worker-guard.sh"; t 'refuses: guard not executable' "$(go)" 1:0
mk; chmod 0755 "$P/hermes-worker-guard.sh"; echo '#' >> "$P/hermes-worker-guard.sh"; t 'refuses: guard changed' "$(go)" 1:0
mk; echo 'hooks: {}' > "$P/hermes-worker-config.yaml"; t 'refuses: hook not registered' "$(go)" 1:0
mk; ENVX=HERMES_SAFE_MODE=1; t 'refuses: HERMES_SAFE_MODE' "$(go)" 1:0
for a in --safe-mode --ignore-user-config --yolo; do mk; t "refuses: $a" "$(go "$a")" 1:0; done
mk; t 'refuses: prompt that is a flag' "$(go -q --profile=other)" 1:0
mk; t 'refuses: headless prompt that is a flag' "$(go -Q -q --safe-mode)" 1:0
echo "worker-launch-check: pass=$pass fail=$fail"
[ "$fail" = 0 ] && [ "$pass" = 19 ]
