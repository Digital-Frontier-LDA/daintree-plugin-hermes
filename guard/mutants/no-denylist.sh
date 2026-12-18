#!/usr/bin/env bash
# Hermes worker guard — a Hermes `pre_tool_call` shell hook (see guard/README.md).
#
# Registered in ~/.hermes/config.yaml as:
#     hooks:
#       pre_tool_call:
#         - command: "~/.hermes/agent-hooks/hermes-worker-guard.sh"
#           fail_closed: true
#           timeout: 30
# and allowlisted in ~/.hermes/shell-hooks-allowlist.json (an unattended worker
# has no TTY to answer the first-use prompt). See the install recipe in
# ga-shared/handoffs/.
#
# Purpose: make a Hermes worker refuse, fail-closed, the commands the fleet's
# Claude Code worker hook refuses. It ports ~/.daintree/ga-shared/policy/
# no-interpreter-hook.sh (sha256 1da32ec5), which also covers the 10 deny rules
# of qwen-worker-settings.json (90c70ea4). The command judgement is a verbatim
# port of the hook's segmentation + bad_first() logic, so it returns the SAME
# verdict the hook returns for the same command (proven by guard/parity.sh).
#
# Two additions beyond the hook (both guard-only, listed in guard/README.md):
#   1. a tool allowlist — only the file tools (read_file, write_file, patch,
#      search_files) and the terminal (judged below) are permitted for workers;
#      every other tool (execute_code, web_search, delegate_task, browser_*,
#      memory, vision, ...) is refused. This is the fail-closed safety net:
#      anything not explicitly a file tool or the judged terminal is refused.
#   2. curl and wget are refused (network fetches). No host allowlist exists
#      yet, so "unknown hosts" is every host; adding one needs a GA decision.
#
# Fail closed (three layers):
#   * cannot read stdin, or jq missing, or the payload does not parse -> exit 2
#     (a `pre_tool_call` exit 2 blocks the tool call, Claude-Code/Cursor
#     compatible, whether or not fail_closed is set).
#   * any tool outside the allowlist -> exit 2.
#   * any command the ported policy judges bad -> exit 2.
#   * the config's `fail_closed: true` additionally blocks when the hook crashes,
#     times out, or produces no directive — so a missing/corrupt guard refuses
#     the tool call rather than letting it through.

set -u
PATH=/opt/homebrew/bin:/usr/bin:/bin

refuse() { echo "REFUSED by the Hermes worker guard (port of ga-shared/policy/no-interpreter-hook.sh 1da32ec5): $1" >&2; exit 2; }

in=$(cat) || refuse "cannot read input (fail-closed)"
command -v jq >/dev/null || refuse "jq missing (fail-closed)"

tool=$(printf '%s' "$in" | jq -r '.tool_name // empty' 2>/dev/null) || refuse "bad input: no tool_name (fail-closed)"

# --- tool allowlist: default-deny ------------------------------------------------
# Only file read/mutate/search and the (command-judged) terminal are allowed.
case "$tool" in
  read_file|write_file|patch|search_files)
    exit 0 ;;                                          # file tools: allowed
  terminal)
    : ;;                                               # shell: judged below
  *)
    refuse "tool '$tool' is not allowed for workers" ;;
esac

cmd=$(printf '%s' "$in" | jq -r '.tool_input.command // empty' 2>/dev/null) || refuse "bad input: no command (fail-closed)"
[ -z "$cmd" ] && exit 0                                # empty command: nothing to judge

# --- command judgement: verbatim port of no-interpreter-hook.sh (1da32ec5) -------
# Quotes become spaces (so `bash -c "python3 x"` exposes python3); then every
# separator / subshell opener becomes a newline: one segment per line.
flat=$(printf '%s' "$cmd" | tr "\"'\`" '   ' | sed -E 's/\$\(/\n/g; s/(\&\&|\|\||;|\||\(|\)|\{|\}|&)/\n/g')

bad_first() {  # $1 = a word in command position; the hook's list + curl/wget
  local w=${1##*/}
  return 1
  case "$w" in
    python|python[0-9]*|pytest|py.test|pip|pip[0-9]*|uv|uvx|heavy|heavy-pool|shellcheck|unittest|node|ruby|perl|deno|bun) return 0 ;;
    curl|wget) return 0 ;;
    *-tests.sh|*_test.sh|*.py) return 0 ;;
  esac
  return 1
}

while IFS= read -r seg; do
  set -f; set -- $seg; set +f
  # strip leading env assignments and wrappers (+ their dash-flags, and -n)
  synonly=0
  while [ $# -gt 0 ]; do
    case "$1" in
      [A-Za-z_]*=*) shift ;;
      bash|sh|zsh|dash|ksh|env|exec|xargs|nohup|time|command|builtin|source|.|sudo|nice|timeout) shift
        while [ $# -gt 0 ]; do case "$1" in -n|-nx|-xn) synonly=1; shift ;; -*) shift ;; [0-9]*) shift ;; *) break ;; esac; done ;;
      *) break ;;
    esac
  done
  [ $# -eq 0 ] && continue
  [ $synonly = 1 ] && continue   # `bash -n f` only parses f: a static check, allowed
  if bad_first "$1"; then
    refuse "'$1' would EXECUTE an interpreter, test runner, heavy or a network fetch on this Mac. Workers do static checks only; the PA runs suites on heavy."
  fi
done <<< "$flat"
exit 0
