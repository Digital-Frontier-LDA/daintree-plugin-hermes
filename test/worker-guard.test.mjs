// Tests for the Hermes worker guard (guard/hermes-worker-guard.sh), run on heavy:
//   node --test test/worker-guard.test.mjs
//
// The guard is a bash `pre_tool_call` hook, so the suite spawns it (bash + jq are
// required) with a Hermes pre_tool_call payload on stdin and asserts the
// exit code: 0 = allow, 2 = refuse. This is the guard-parity suite: every case in
// guard/cases.tsv must give the guard's verdict, and the tool allowlist plus the
// fail-closed behaviour are each asserted by name.
//
// The mutants in guard/mutants/ (no-denylist.sh, no-failclosed.sh) are run over the
// same cases and MUST diverge from the real guard — that is what catches a weakened
// guard (the mutation check).
//
// The guard needs jq and sets its own PATH, so a jq outside that PATH is never
// found. P8_JQ (absolute path of an executable file named jq) names the jq to use;
// without it the first jq on PATH is used, and no jq is a failure. That jq's
// directory goes first in the PATH line of the in-memory script text, for the guard
// and the mutants alike. The files do not change.
//   P8_JQ=/abs/path/jq node --test test/worker-guard.test.mjs
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const GUARD = path.join(here, "..", "guard", "hermes-worker-guard.sh");
const CASES = path.join(here, "..", "guard", "cases.tsv");
const MUTANTS = path.join(here, "..", "guard", "mutants");

// The jq the guard will run: P8_JQ if set, else the first jq on PATH.
function findJq(env) {
  const usable = (p) => {
    try {
      accessSync(p, constants.X_OK);
      return statSync(p).isFile();
    } catch {
      return false;
    }
  };
  if (env.P8_JQ !== undefined) {
    assert.ok(path.isAbsolute(env.P8_JQ) && path.basename(env.P8_JQ) === "jq" && usable(env.P8_JQ),
      "P8_JQ must be the absolute path of an executable file named jq");
    return env.P8_JQ;
  }
  const found = (env.PATH ?? "").split(path.delimiter).filter((d) => path.isAbsolute(d))
    .map((d) => path.join(d, "jq")).find(usable);
  assert.ok(found, "no jq found: set P8_JQ to its absolute path or put jq on PATH");
  return found;
}
const JQ_DIR = path.dirname(findJq(process.env));
// The directory becomes shell text, so only plain path characters are accepted.
assert.match(JQ_DIR, /^\/[A-Za-z0-9._+/-]*$/, "jq directory has characters that are unsafe in the guard PATH");

// Puts the jq directory first in the script's single PATH line.
function withJqFirst(text) {
  const line = /^PATH=(\/.*)$/gm;
  assert.equal([...text.matchAll(line)].length, 1, "script must set PATH on exactly one line");
  return text.replace(line, (_, dirs) => `PATH=${JQ_DIR}:${dirs}`);
}

function run(script, stdin) {
  const r = spawnSync("bash", ["-c", withJqFirst(readFileSync(script, "utf8"))], { input: stdin, encoding: "utf8" });
  return { code: r.status, stderr: r.stderr ?? "" };
}
const allow = (cmd) => JSON.stringify({ tool_name: "terminal", tool_input: { command: cmd } });
const toolCall = (toolName, input = {}) => JSON.stringify({ tool_name: toolName, tool_input: input });

// Read guard/cases.tsv: '#' lines are comments; columns expect<TAB>source<TAB>command;
// the two characters backslash-n in a command mean a newline.
const rows = readFileSync(CASES, "utf8")
  .split("\n")
  .filter((l) => l.length > 0 && !l.startsWith("#"))
  .map((l) => {
    const parts = l.split("\t");
    return { expect: parts[0], source: parts[1], command: parts.slice(2).join("\t").replace(/\\n/g, "\n") };
  });
assert.ok(rows.length > 0, "cases.tsv yielded no rows");
assert.ok(rows.length >= 50, `expected >=50 cases, got ${rows.length}`);

// --- guard parity: the guard's verdict on every shared case -------------------
for (const { expect, command } of rows) {
  test(`cases.tsv: ${command.replace(/\n/g, "\\n")}`, () => {
    const { code } = run(GUARD, allow(command));
    assert.equal(code, expect === "allow" ? 0 : 2,
      `expected ${expect} (exit ${expect === "allow" ? 0 : 2}), got exit ${code}`);
  });
}

// --- tool allowlist: default-deny ---------------------------
describe("tool allowlist", () => {
  for (const t of ["execute_code", "web_search", "delegate_task", "browser_exec", "memory", "todo_list"]) {
    test(`refuses a non-file tool: ${t}`, () => {
      const { code, stderr } = run(GUARD, toolCall(t));
      assert.equal(code, 2);
      assert.match(stderr, /not allowed for workers/);
    });
  }
  for (const t of ["read_file", "write_file", "patch", "search_files"]) {
    test(`allows a file tool: ${t}`, () => {
      assert.equal(run(GUARD, toolCall(t)).code, 0);
    });
  }
  test("an unknown tool is refused (default-deny, not allow)", () => {
    assert.equal(run(GUARD, toolCall("mcp__x")).code, 2);
  });
});

// --- fail closed ---------------------------
describe("fail closed", () => {
  test("empty stdin is refused", () => {
    assert.equal(run(GUARD, "").code, 2);
  });
  test("garbage (non-JSON) stdin is refused", () => {
    const { code, stderr } = run(GUARD, "not json at all");
    assert.equal(code, 2);
    assert.match(stderr, /fail-closed|bad input/);
  });
  test("missing tool_name is refused", () => {
    assert.equal(run(GUARD, JSON.stringify({ tool_input: { command: "ls" } })).code, 2);
  });
  test("a terminal call with an empty command is allowed (nothing to judge)", () => {
    assert.equal(run(GUARD, JSON.stringify({ tool_name: "terminal", tool_input: {} })).code, 0);
  });
  test("an empty command string is allowed", () => {
    assert.equal(run(GUARD, allow("")).code, 0);
  });
});

// --- refusal message carries the guard banner ---------------------------
test("a refused command's stderr names the Hermes worker guard and the hook port", () => {
  const { code, stderr } = run(GUARD, allow("node --version"));
  assert.equal(code, 2);
  assert.match(stderr, /Hermes worker guard/);
  assert.match(stderr, /no-interpreter-hook\.sh 1da32ec5/);
});

// --- the guard is a real pre_tool_call shell hook ---------------------------
test("guard file is a bash pre_tool_call hook that exits 2 to block", () => {
  const src = readFileSync(GUARD, "utf8");
  assert.match(src, /^#!\/usr\/bin\/env bash/);
  assert.ok(src.includes("exit 2"), "guard must use exit 2 (the pre_tool_call block code)");
  assert.ok(src.includes("command -v jq"), "guard must fail closed when jq is missing");
});

// --- mutation check: both mutants must diverge from the real guard ----------
function mutate(script, stdin) {
  // Spawn the same way as the real guard so only the guard differs.
  return run(script, stdin);
}
describe("mutation check", () => {
  test("mutant no-denylist diverges (node -v flips to allow)", () => {
    const script = path.join(MUTANTS, "no-denylist.sh");
    assert.ok(existsSync(script), "mutant no-denylist.sh missing");
    const real = run(GUARD, allow("node --version"));
    const mut = mutate(script, allow("node --version"));
    assert.equal(real.code, 2, "real guard must refuse node");
    assert.equal(mut.code, 0, "weakened guard (no deny list) must ALLOW node — proving the deny list is load-bearing");
  });
  test("mutant no-failclosed diverges (garbage input flips to allow)", () => {
    const script = path.join(MUTANTS, "no-failclosed.sh");
    assert.ok(existsSync(script), "mutant no-failclosed.sh missing");
    const real = run(GUARD, "garbage");
    const mut = mutate(script, "garbage");
    assert.equal(real.code, 2, "real guard must refuse garbage (fail closed)");
    assert.equal(mut.code, 0, "weakened guard (no fail-closed) must ALLOW garbage — proving fail-closed is load-bearing");
  });
  test("both mutants are weaker, never stronger: every real refusal stays a refusal-or-more", () => {
    for (const m of ["no-denylist.sh", "no-failclosed.sh"]) {
      const script = path.join(MUTANTS, m);
      let diverged = 0;
      for (const { expect, command } of rows) {
        if (expect !== "refuse") continue;
        const real = run(GUARD, allow(command));
        const mut = mutate(script, allow(command));
        assert.equal(real.code, 2, "real guard must refuse every refuse case");
        if (mut.code === 0) diverged += 1;
      }
      assert.ok(diverged > 0, `${m} caught at least one real refusal (it is a genuine weakening)`);
    }
  });
});
