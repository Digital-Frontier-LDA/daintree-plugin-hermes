// Detection tests, run on heavy: node --test test/detection.test.mjs
//
// Mirrors Daintree's real detector: patterns are compiled with the "im" flags
// (terminalActivityPatterns.ts compilePatterns) and tested with RegExp.test over
// the last `scanLineCount` lines of the screen (AgentPatternDetector: lastLines +
// matchPatterns). The fixtures are source-derived classic-REPL screens (the
// surface `hermes chat --cli` launches), so a pattern that the manifest declares
// but the CLI does not actually print is caught here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(readFileSync(path.join(here, "..", "plugin.json"), "utf8"));
const detection = manifest.contributes.agents[0].detection;

// Compile exactly as terminalActivityPatterns.ts does.
const compile = (patterns) => patterns.map((p) => new RegExp(p, "im"));
// The last `n` lines as one string, as AgentPatternDetector scans them.
function lastLines(text, n) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  return lines.slice(-n).join("\n");
}
const scan = (screen, patterns) => {
  const window = lastLines(screen, detection.scanLineCount);
  return patterns.some((re) => re.test(window));
};

const fixture = (name) => readFileSync(path.join(here, "..", "fixtures", name), "utf8");

const primary = compile(detection.primaryPatterns);
const boot = compile(detection.bootCompletePatterns);
const prompt = compile(detection.promptPatterns);

test("boot-complete: the classic banner screen is detected as booted", () => {
  const screen = fixture("boot-classic.txt");
  assert.ok(scan(screen, boot), "bootCompletePatterns must match the grounded banner");
});

test("idle: the ❯ prompt line is detected as an empty editable prompt", () => {
  const screen = fixture("boot-classic.txt");
  assert.ok(scan(screen, prompt), "promptPatterns must match the idle ❯ prompt");
});

test("busy: the slow-command ⏳ line is detected as working", () => {
  const screen = fixture("busy-classic.txt");
  assert.ok(scan(screen, primary), "primaryPatterns must match the ⏳ busy line");
});

test("no false positive: an idle screen does NOT read as busy", () => {
  const screen = fixture("boot-classic.txt");
  assert.ok(!scan(screen, primary), "the idle banner must not match a primary (working) pattern");
});

test("no false positive: the ⏳ busy pattern is line-anchored and specific, not a bare glyph", () => {
  // A bare "⏳" anywhere would over-claim working; the pattern requires "⏳ <status>".
  const re = detection.primaryPatterns.find((p) => p.includes("⏳"));
  const compiled = new RegExp(re, "im");
  assert.ok(compiled.test("⏳ Searching skills..."), "matches the real busy line");
  assert.ok(!compiled.test("The symbol ⏳ means wait"), "does not match a bare glyph in prose");
});

// --- the PR #8 lesson: no prompt hint that makes a typed draft read as a blank editor.
// A prompt pattern that matches a line carrying typed text would let an unsent draft
// register as an idle/empty prompt. Enforce that the idle-prompt pattern matches ONLY the
// empty editor (the ❯ symbol with no typed text) and that no promptHintPatterns are declared.
test("PR #8: a typed draft does NOT read as a blank editor", () => {
  // The empty idle prompt matches...
  assert.ok(scan("❯ \n", prompt), "the empty ❯ idle prompt is detected");
  // ...but a typed-but-unsent draft on the prompt line does NOT match the idle pattern,
  // so it cannot be read as a blank/ready editor.
  assert.ok(!scan("❯ fix the failing test in src/foo\n", prompt),
    "a typed draft must not match the idle prompt pattern");
  assert.ok(!scan("❯ /skills search dev\n", prompt),
    "a typed command must not match the idle prompt pattern");
  // Blank lines never satisfy the prompt pattern (it requires the symbol).
  for (const screen of ["\n", "   \n", "\n\n"]) {
    assert.ok(!scan(screen, prompt), `prompt pattern must not match a blank screen: ${JSON.stringify(screen)}`);
  }
});

test("PR #8: no promptHintPatterns are declared (no over-matching approval/draft hints)", () => {
  assert.equal(detection.promptHintPatterns, undefined,
    "no promptHintPatterns: they are the hints that can make a typed draft read as a blank editor");
});

test("PR #8: every promptPattern is line-anchored and names the ❯ symbol", () => {
  for (const p of detection.promptPatterns) {
    assert.ok(p.startsWith("^"), `prompt pattern is line-anchored: ${p}`);
    assert.ok(p.includes("❯"), `prompt pattern names the ❯ symbol: ${p}`);
  }
});
