// Close-gate tests, run on heavy: node --test test/close-gate.test.mjs
//
// One test per close-gate refusal (the standard: "one test per close-gate refusal").
// The close rule (skills/operating-hermes.md, "Closing a Hermes pane", matching Daintree
// §4 / PR #8) closes a Hermes pane ONLY when BOTH hold:
//   (1) OWN LAUNCH  — the exact terminalId + incarnation are the agent's own launch, the
//       pane is in terminal.list({owned:true}), and the close goes through terminal.closeOwned;
//   (2) FINISHED    — the `done` handback token matches the agent's LATEST send, and nothing
//       is pending.
// Anything else goes to the person. This encodes that gate and asserts every refusal.
import { test } from "node:test";
import assert from "node:assert/strict";

// The close gate. Returns { close: true } only when both (1) and (2) hold;
// { close: false, toPerson: true } otherwise. Pure logic — no I/O.
function closeGate({
  pane,            // { id, incarnation, owned, inOwnedList }
  myLaunch,        // the agent's own launch: { id, incarnation } | null
  doneToken,       // the `done` handback token observed on the pane (or null)
  latestSendToken, // the token of the agent's latest send
  pending,         // is there work still pending?
}) {
  // (1) OWN LAUNCH: same id AND incarnation, and it is in the owned list.
  const ownLaunch =
    !!myLaunch &&
    pane.id === myLaunch.id &&
    pane.incarnation === myLaunch.incarnation &&
    pane.inOwnedList === true;
  if (!ownLaunch) return { close: false, toPerson: true, why: "not-my-own-launch" };

  // (2) FINISHED: done token matches the LATEST send, and nothing is pending.
  const finished = doneToken !== null && doneToken === latestSendToken && pending === false;
  if (!finished) return { close: false, toPerson: true, why: "not-finished" };

  // Both hold: close through terminal.closeOwned (the caller does the actual close).
  return { close: true, toPerson: false, why: "own-launch-and-finished" };
}

const myLaunch = { id: "T-123", incarnation: 7 };
const ownedPane = { id: "T-123", incarnation: 7, owned: true, inOwnedList: true };
const TOKEN = "done-abc-42";
const base = { pane: ownedPane, myLaunch, doneToken: TOKEN, latestSendToken: TOKEN, pending: false };

// The single allowed close.
test("CLOSE: own launch + done token matches latest send + nothing pending", () => {
  const r = closeGate(base);
  assert.deepEqual(r, { close: true, toPerson: false, why: "own-launch-and-finished" });
});

// --- one test per refusal ----------------------------------------------
test("REFUSE: pane is not my own launch (different id) — goes to the person", () => {
  const r = closeGate({ ...base, pane: { ...ownedPane, id: "T-999" } });
  assert.equal(r.close, false);
  assert.equal(r.toPerson, true);
});

test("REFUSE: pane is not my own launch (different incarnation) — goes to the person", () => {
  const r = closeGate({ ...base, pane: { ...ownedPane, incarnation: 8 } });
  assert.equal(r.close, false);
  assert.equal(r.toPerson, true);
});

test("REFUSE: pane is not in terminal.list({owned:true}) — goes to the person", () => {
  const r = closeGate({ ...base, pane: { ...ownedPane, inOwnedList: false } });
  assert.equal(r.close, false);
  assert.equal(r.toPerson, true);
});

test("REFUSE: no record of my own launch — goes to the person", () => {
  const r = closeGate({ ...base, myLaunch: null });
  assert.equal(r.close, false);
  assert.equal(r.toPerson, true);
});

test("REFUSE: no done handback token yet — goes to the person", () => {
  const r = closeGate({ ...base, doneToken: null });
  assert.equal(r.close, false);
  assert.equal(r.toPerson, true);
});

test("REFUSE: done token does not match my LATEST send (old/foreign handback) — goes to the person", () => {
  const r = closeGate({ ...base, doneToken: "done-stale-1", latestSendToken: TOKEN });
  assert.equal(r.close, false);
  assert.equal(r.toPerson, true);
});

test("REFUSE: work still pending (token matches, but not done) — goes to the person", () => {
  const r = closeGate({ ...base, pending: true });
  assert.equal(r.close, false);
  assert.equal(r.toPerson, true);
});
