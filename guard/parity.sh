#!/bin/bash
# Parity check: runs BOTH the shared fleet hook (ga-shared/policy/no-interpreter-hook.sh)
# and this plugin's guard (guard/hermes-worker-guard.sh) over guard/cases.tsv.
#   - rows with source hook|both must get the SAME verdict from the hook AND the guard;
#   - rows with source guard must be ALLOWED by the hook but REFUSED by the guard
#     (they are the guard's additions: curl/wget, plus the tool-allowlist rows).
# The guard is fed a Hermes `pre_tool_call` payload {tool_name:"terminal", tool_input:{command}}.
# bash + jq only, no interpreter — so this may run on the Mac.
# Usage: bash guard/parity.sh [path-to-no-interpreter-hook.sh] [path-to-hermes-worker-guard.sh]
H=${1:-$HOME/.daintree/ga-shared/policy/no-interpreter-hook.sh}
G=${2:-"$(cd "$(dirname "$0")" && pwd)/hermes-worker-guard.sh"}
C="$(cd "$(dirname "$0")" && pwd)/cases.tsv"
[ -r "$H" ] && [ -r "$C" ] && [ -r "$G" ] || { echo "parity: missing hook, guard or cases"; exit 2; }
pass=0; fail=0
while IFS=$'\t' read -r want src cmd; do
  case "$want" in allow|refuse) ;; *) continue ;; esac
  cmd=${cmd//\\n/$'\n'}
  jhook=$(jq -n --arg c "$cmd" '{tool_name:"Bash",tool_input:{command:$c}}')
  jguard=$(jq -n --arg c "$cmd" '{tool_name:"terminal",tool_input:{command:$c}}')
  printf '%s' "$jhook"  | bash "$H" 2>/dev/null; rh=$?
  printf '%s' "$jguard" | bash "$G" 2>/dev/null; rg=$?
  case "$rh" in 0) hgot=allow ;; 2) hgot=refuse ;; *) hgot=error ;; esac
  case "$rg" in 0) ggot=allow ;; 2) ggot=refuse ;; *) ggot=error ;; esac
  if [ "$src" = guard ]; then
    # guard-only rows: the hook must ALLOW (the guard adds the refusal on top of the
    # hook), and the guard must return the row's own verdict (refuse for curl/wget,
    # allow for the "reading mentions these words" cases).
    [ "$hgot" = allow ] || { fail=$((fail+1)); echo "FAIL hook-allow src=$src got=$hgot: $cmd"; continue; }
  fi
  if [ "$ggot" = "$want" ] && { [ "$src" = guard ] || [ "$hgot" = "$want" ]; }; then pass=$((pass+1))
  else fail=$((fail+1)); echo "FAIL src=$src want=$want hook=$hgot guard=$ggot: $cmd"; fi
done < "$C"
echo "parity: pass=$pass fail=$fail (hook+guard must agree; guard rows also must be hook-allowed)"
[ "$fail" = 0 ] && [ "$pass" -gt 0 ]
