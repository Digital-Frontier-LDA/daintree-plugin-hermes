// Offline manifest validation for plugin.json, run on heavy:
//   node --test test/manifest.test.mjs
//
// No JSON-schema package is installed, so this re-implements the structural rules
// Daintree enforces (the JSON schema at daintreehq/daintree@65dbea3a schemas/
// plugin.schema.json, plus the cross-field checks in electron/schemas/plugin/
// validation/agents.ts at the same commit). It fails on any rule the manifest
// would violate, so a schema drift is caught before `daintree-plugin validate`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(readFileSync(path.join(here, "..", "plugin.json"), "utf8"));

// Built-in agent ids (daintreehq/daintree@65dbea3a shared/config/agentIds.ts,
// BUILT_IN_AGENT_IDS). A plugin agent id may never shadow one of these.
const BUILT_IN_AGENT_IDS = [
  "claude", "opencode", "aider", "gemini", "antigravity", "codex", "grok",
  "cursor", "copilot", "goose", "amp", "crush", "qwen", "kimi", "interpreter",
  "mistral", "kiro",
];

// --- top-level ---------------------------------------------------------
test("name is digitalfrontier.<id> (schema name pattern)", () => {
  assert.match(manifest.name, /^[a-z0-9]+(?:-[a-z0-9]+)*\.[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.equal(manifest.name, "digitalfrontier.hermes");
});
test("version is present (schema: string, semver checked by the fleet release)", () => {
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
});
test("the only capability is agent:register (no MCP/panels/settings/main/install)", () => {
  assert.deepEqual(manifest.capabilities, ["agent:register"]);
  assert.equal(manifest.main, undefined, "no main entry (no executable shipped)");
});
test("engines.daintree is a semver range", () => {
  assert.ok(manifest.engines?.daintree, "engines.daintree required");
  assert.match(String(manifest.engines.daintree), /^(>=|<=|>|<|=|~|\^)?\d+\.\d+\.\d+$/);
});
test("has a tagline of <=120 chars and category in the allowed set", () => {
  assert.ok(manifest.tagline && manifest.tagline.length <= 120);
  assert.ok(["forge", "ai", "workspace", "other"].includes(manifest.category));
});

// --- agent ---------------------------------------------------------
const agents = manifest.contributes?.agents;
test("contributes the normal agent and the guarded worker agent", () => {
  assert.deepEqual(agents.map((a) => a.id), ["hermes", "hermes-worker"]);
});
test("the worker agent can only run the launcher (bare name, no fixed args, no bypass)", () => {
  const w = agents[1];
  assert.equal(w.command, "hermes-worker");
  assert.deepEqual(w.nativePaths, ["~/.local/bin/hermes-worker"]);
  assert.deepEqual(w.executableNames, ["hermes-worker"]);
  assert.equal(w.args, undefined);
  assert.equal(w.packages, undefined);
  assert.equal(w.permissionBypassArgs, undefined);
  assert.deepEqual(w.detection, agents[0].detection);
  assert.deepEqual(w.initialPromptForm, agents[0].initialPromptForm);
});
test("the worker agent reads the profile-qualified resume hint Hermes prints", () => {
  const re = new RegExp(agents[1].resume.sessionIdPattern);
  assert.equal("\n  hermes --resume 20261216_103015_ab12cd -p worker\n".match(re)?.[1], "20261216_103015_ab12cd");
  assert.equal(re.test("\n  hermes --resume 20261216_103015_ab12cd\n"), false);
  assert.deepEqual(agents[1].resume.args, agents[0].resume.args);
});
const agent = agents[0];

test("agent id is a new id, not a Daintree built-in", () => {
  assert.ok(agent.id, "agent id required");
  assert.ok(!BUILT_IN_AGENT_IDS.includes(agent.id),
    `id ${agent.id} collides with a built-in agent`);
  assert.equal(agent.id, "hermes");
});
test("command is a bare binary name (no ./ , no path, no launcher suffix)", () => {
  assert.equal(agent.command, "hermes");
  assert.ok(!agent.command.startsWith("./"));
  assert.ok(!/^[a-z0-9_.-]+$/i.test(agent.command) === false, "bare name");
  assert.ok(!/\.(cmd|exe|bat|com|ps1)$/i.test(agent.command));
});
test("base args are chat subparser flags (hermes chat --cli)", () => {
  assert.deepEqual(agent.args, ["chat", "--cli"]);
});
test("supportsContextInjection is explicitly false (no verified mechanism claimed)", () => {
  assert.equal(agent.supportsContextInjection, false);
});
test("iconId is a plugin-relative svg we ship (right to ship: self-authored)", () => {
  assert.match(agent.iconId, /^\.\/icons\/[\w-]+\.svg$/);
});
test("color is a 6-hex ARGB-less colour", () => {
  assert.match(agent.color, /^#[0-9A-Fa-f]{6}$/);
});

// --- discovery (validateAgentDiscovery) --------------------------------
test("nativePaths each end in the agent's own command", () => {
  for (const p of agent.nativePaths ?? []) {
    const fileName = p.split(/[\\/]/).at(-1);
    assert.ok(fileName === agent.command || /\.(cmd|exe|bat|com)$/i.test(fileName),
      `nativePath ${p} does not name the command ${agent.command}`);
  }
  assert.ok((agent.nativePaths ?? []).length >= 1, "nativePaths present for off-PATH discovery");
});
test("packages names pypi hermes-agent (lowercase-hyphen, schema pypi pattern)", () => {
  assert.match(agent.packages?.pypi, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.equal(agent.packages?.pypi, "hermes-agent");
});
test("executableNames is the command, not a launcher/runtime/built-in name", () => {
  const names = agent.executableNames ?? [];
  assert.ok(names.includes("hermes"));
  const banned = new Set([...BUILT_IN_AGENT_IDS, "node", "npx", "uvx", "env", "sudo", "sh", "bash", "python", "python3"]);
  for (const n of names) assert.ok(!banned.has(n), `executableName ${n} is reserved`);
});

// --- detection (schema: primaryPatterns required; confidences in [0,1]; scanLineCount 1-1000) ---
const d = agent.detection;
test("detection.primaryPatterns is non-empty and every pattern is a valid JS regex", () => {
  assert.ok(Array.isArray(d.primaryPatterns) && d.primaryPatterns.length >= 1);
  for (const p of [...d.primaryPatterns, ...(d.bootCompletePatterns ?? []), ...(d.promptPatterns ?? [])].flat()) {
    if (p === undefined) continue;
    // eslint-disable-next-line no-new
    new RegExp(p); // throws on a bad pattern
  }
});
test("detection confidences are in [0,1] and scanLineCount in [1,1000]", () => {
  for (const c of [d.primaryConfidence, d.promptConfidence, d.completionConfidence]) {
    if (c !== undefined) { assert.ok(c >= 0 && c <= 1); }
  }
  assert.ok(d.scanLineCount >= 1 && d.scanLineCount <= 1000);
});
test("busy pattern is the grounded classic-REPL slow-command line (⏳ <status>)", () => {
  assert.ok(d.primaryPatterns.some((p) => p.includes("⏳")));
});
test("boot/prompt patterns are the grounded banner and ❯ prompt lines", () => {
  assert.ok(d.bootCompletePatterns.includes("Available Skills"));
  assert.ok(d.bootCompletePatterns.includes("/help for commands"));
  assert.ok(d.promptPatterns.some((p) => p.includes("❯")));
});

// --- resume (schema oneOf session-id: {sessionId} exactly once; pattern one capture group) ---
const r = agent.resume;
test("resume.kind is session-id with args holding {sessionId} exactly once", () => {
  assert.equal(r.kind, "session-id");
  const joined = r.args.join(" ");
  assert.equal((joined.match(/{sessionId}/g) || []).length, 1, "{sessionId} must appear exactly once");
});
test("resume.sessionIdPattern compiles as a JS regex with exactly one capture group", () => {
  const re = new RegExp(r.sessionIdPattern);
  const groups = (re.source.match(/\(/g) || []).length;
  assert.equal(groups, 1, "exactly one capture group (the session id)");
  // The shape is <YYYYMMDD>_<HHMMSS>_<6 hex> per session_rules/session_ids.py.
  assert.match(r.sessionIdPattern, /\\d\{8\}_\\d\{6\}_\[0-9a-f\]\{6\}/);
});
test("resume.sessionIdPattern requires quitCommand (schema rule)", () => {
  assert.ok(r.quitCommand, "sessionIdPattern needs a quitCommand");
  assert.equal(r.quitCommand, "/exit");
});
test("resume.args do not carry a resume-conflicting --continue flag (no latest fallback)", () => {
  assert.ok(!r.resumeLatestArgs, "no resumeLatestArgs: explicit session-id resume only");
  assert.ok(!r.args.some((a) => a === "--continue" || a === "-c"), "no bare --continue in resume args");
});

// --- initialPromptForm (schema: {prompt} exactly once as a whole arg; caveat in set) ---
const f = agent.initialPromptForm;
test("both prompt forms contain {prompt} exactly once as a whole arg", () => {
  for (const mode of ["interactive", "headless"]) {
    const args = f[mode].args;
    assert.ok(Array.isArray(args) && args.length >= 1 && args.length <= 20);
    const whole = args.filter((a) => a === "{prompt}").length;
    const embedded = args.filter((a) => a !== "{prompt}" && a.includes("{prompt}")).length;
    assert.equal(whole, 1, `${mode}: {prompt} must be a whole arg exactly once`);
    assert.equal(embedded, 0, `${mode}: {prompt} must not be embedded in another arg`);
    for (const a of args) assert.ok(!/[\u0000-\u001f]/.test(a), `${mode}: no control characters`);
  }
});
test("headless form is the quiet single-query form and carries the exits-after-reply caveat", () => {
  assert.ok(f.headless.args.includes("-Q"), "headless uses -Q (quiet: final response + session info)");
  assert.ok(f.headless.args.includes("-q"), "headless uses -q (single query)");
  assert.ok(["may-be-ignored", "exits-after-reply"].includes(f.headless.caveat));
  assert.equal(f.headless.caveat, "exits-after-reply");
});
test("interactive form seeds the first turn with -q (REPL stays open on a TTY)", () => {
  assert.ok(f.interactive.args.includes("-q"));
});

// --- no permission bypass / no yolo anywhere --------------------------------
test("no permissionBypassArgs and no --yolo in any launch form (approvals preserved)", () => {
  assert.equal(agent.permissionBypassArgs, undefined);
  const all = [
    ...(agent.args ?? []),
    ...(r?.args ?? []),
    ...f.interactive.args,
    ...f.headless.args,
  ];
  assert.ok(!all.includes("--yolo"), "--yolo must not be declared (it bypasses approvals)");
});

// --- skills ---------------------------------------------------------
test("declares the operating-hermes skill file the standard requires", () => {
  const skills = manifest.contributes?.skills ?? [];
  assert.ok(skills.some((s) => s.id === "operating-hermes" && /operating-hermes\.md$/.test(s.path)));
});
