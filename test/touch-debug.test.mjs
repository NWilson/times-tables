import assert from "node:assert/strict";
import test from "node:test";
import { analyseTouch } from "../dist/touch-debug.js";

function sample(type, ms, extra = {}) {
  const pointer = type.startsWith("pointer");
  return { type, ms, eventTimeStamp: ms, x: 100, y: 120, target: "key:4", hit: "key:4",
    card: 1, locked: false, trusted: true,
    ...(pointer ? { id: 21, pointerType: "touch", primary: true } : type.startsWith("touch") ? { id: 4 } : {}),
    ...extra };
}

test("pairs touch and pointer streams but separates rapid jabs at the same key", () => {
  const report = analyseTouch([
    sample("pointerdown", 10, { pressure: 0.1 }), sample("touchstart", 12, { force: 0 }),
    sample("pointermove", 20, { pressure: 0.3, x: 105 }), sample("pointerup", 50, { pressure: 0 }),
    sample("touchend", 52, { force: 0 }),
    sample("touchstart", 60), sample("pointerdown", 61),
    sample("touchend", 80), sample("pointerup", 81),
    sample("click", 85, { pointerType: "touch", id: 21, detail: 1, accepted: true, primary: false }),
  ]);
  assert.deepEqual(report.classes, { "touch + pointer: no click": 1, "touch + pointer + click: key activated": 1 });
  assert.deepEqual(report.gestures[0].flags, ["released on key with no click"]);
  assert.deepEqual(report.gestures[0].pressure, { count: 2, min: 0.1, max: 0.3, mean: 0.2 });
  assert.deepEqual(report.gestures[0].force, { count: 1, min: 0, max: 0, mean: 0 });
  assert.equal(report.gestures[0].displacementPx, 5);
  assert.deepEqual(report.gestures[1].flags, []);
  assert.deepEqual(report.runs[0].gestures, [0, 1]);
  assert.equal(report.runs[0].withoutActivation, 1);
});

test("keeps the physical hit separate from the browser's adjusted click target and app decision", () => {
  const report = analyseTouch([
    sample("pointerdown", 10, { hit: "keypad gap", x: 120 }), sample("pointerup", 50, { hit: "keypad gap", x: 120 }),
    sample("click", 55, { id: 21, pointerType: "touch", detail: 1, ignored: "answer already has three digits" }),
  ]);
  assert.equal(report.gestures[0].outcome, "key clicked but not activated");
  assert.deepEqual(report.gestures[0].flags,
    ["started in keypad gap", "browser targeted a nearby key", "answer already has three digits"]);
});

test("reports accepted touch releases without requiring or double-counting a browser click", () => {
  const report = analyseTouch([
    sample("pointerdown", 10), sample("touchstart", 11),
    sample("pointerup", 50, { accepted: true }), sample("touchend", 51),
    sample("pointerdown", 100), sample("touchstart", 101),
    sample("pointerup", 140, { accepted: true }), sample("touchend", 141),
    sample("click", 145, { pointerType: "touch", id: 21, detail: 1 }),
    sample("pointerdown", 200), sample("pointerup", 240, { ignored: "answer already has three digits" }),
  ]);
  assert.deepEqual(report.classes, {
    "touch + pointer: key activated": 1, "touch + pointer + click: key activated": 1, "pointer: no click": 1,
  });
  assert.deepEqual(report.gestures.map(g => g.flags), [[], [], ["answer already has three digits"]]);
});

test("distinguishes cancellation, drag-off, touch-only input and clicks without a contact", () => {
  const report = analyseTouch([
    sample("pointerdown", 20), sample("touchstart", 21),
    sample("contextmenu", 200), sample("pointercancel", 201), sample("touchcancel", 202),
    sample("pointerdown", 800), sample("pointerup", 850, { hit: "keypad gap", x: 122 }),
    sample("touchstart", 900, { target: "keypad gap", hit: "keypad gap", x: 122, touches: 2 }),
    sample("touchend", 940, { target: "keypad gap", hit: "keypad gap", x: 122 }),
    sample("click", 950, { detail: 0, accepted: true }),
    sample("pointerdown", 1000, { disabled: true, locked: true }),
  ]);
  assert.deepEqual(report.gestures.map(g => g.flags), [
    ["pointer cancelled", "touch cancelled", "context menu event"], ["released off starting key"],
    ["started in keypad gap", "multiple contacts"], [],
    ["disabled or paused key", "no release or cancellation observed"],
  ]);
  assert.deepEqual(report.gestures.map(g => g.signals), ["touch + pointer", "pointer", "touch", "click", "pointer"]);
});

test("reports a browser click aimed elsewhere without attributing another pointer's click", () => {
  const report = analyseTouch([
    sample("pointerdown", 10), sample("pointerup", 20),
    sample("pointerdown", 30, { id: 22 }), sample("pointerup", 40, { id: 22 }),
    sample("click", 50, { id: 21, pointerType: "touch", detail: 1, target: "keypad gap" }),
    sample("click", 600, { id: 22, pointerType: "touch", detail: 1, accepted: true }),
  ]);
  assert.deepEqual(report.gestures.map(g => [g.signals, g.outcome]), [
    ["pointer + click", "click outside keypad keys"], ["pointer", "no click"], ["click", "key activated"],
  ]);
  assert.deepEqual(report.gestures[0].flags, ["click targeted elsewhere"]);
});
