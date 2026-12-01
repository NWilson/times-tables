import assert from "node:assert/strict";
import test from "node:test";
import { dayKey, madeGoal, makePicker, newJournal, parseJournal, replay, transition, validOptions } from "../dist/core.js";

function seeded() {
  let state = 34981;
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

test("uniform rounds cover just the selected tables, without a boundary repeat", () => {
  const journal = newJournal();
  const pick = makePicker({ ...journal.options, tables: [2, 12], mode: "uniform" }, replay(journal), seeded());
  const expected = [2, 12].flatMap(t => Array.from({ length: 12 }, (_, i) => `${t}x${i + 1}`));
  let previous;
  for (let round = 0; round < 4; round++) {
    const seen = new Set();
    for (let i = 0; i < expected.length; i++) {
      const { table, factor } = pick();
      const key = `${table}x${factor}`;
      assert.notEqual(key, previous);
      previous = key;
      seen.add(key);
    }
    assert.deepEqual(seen, new Set(expected));
  }
});

test("spaced practice responds to weak facts while still serving every fact", () => {
  const journal = newJournal();
  const totals = replay(journal);
  const pick = makePicker({ ...journal.options, tables: [7] }, totals, seeded());
  totals.cards["7x8"] = { tried: 20, successes: 0 };
  totals.cards["7x3"] = { tried: 20, successes: 20 };
  const counts = Array(13).fill(0);
  let last = 0;
  for (let i = 0; i < 4000; i++) {
    const { factor } = pick();
    assert.notEqual(factor, last);
    last = factor;
    counts[factor]++;
  }
  assert.ok(counts.slice(1).every(n => n > 0));
  assert.ok(counts[8] > 3 * counts[3]);
});

function answer(changes = {}) {
  const date = new Date(2024, 1, 29, 23, 59, 59);
  return { table: 2, factor: 5, digits: "10", outcome: "enter-correct", elapsedMs: 1250,
    timestamp: date.getTime(), localDay: dayKey(date), timerSeconds: 6, ...changes };
}

test("timed goals use submission time, not the last digit or the current settings", () => {
  for (const seconds of [6, 12]) {
    assert.equal(madeGoal(answer({ timerSeconds: seconds, elapsedMs: seconds * 1000 - 1 })), true);
    assert.equal(madeGoal(answer({ timerSeconds: seconds, elapsedMs: seconds * 1000 })), false);
  }
  for (const outcome of ["skipped", "enter-incorrect", "timeout"]) assert.equal(madeGoal(answer({ outcome })), false);
  assert.equal(madeGoal(answer({ timerSeconds: 0, elapsedMs: 100000 })), true);
});

test("replaying a backup reconstructs the agenda and ordered facts without storing either index", () => {
  const journal = newJournal();
  const next = new Date(2024, 2, 1, 0, 1);
  journal.history.push(answer(), answer({ table: 5, factor: 2, outcome: "enter-incorrect", digits: "9",
    timestamp: next.getTime(), localDay: dayKey(next) }));
  const restored = parseJournal(JSON.stringify(journal));
  assert.deepEqual(restored, journal);
  assert.deepEqual(replay(restored), {
    cards: { "2x5": { tried: 1, successes: 1 }, "5x2": { tried: 1, successes: 0 } },
    days: { "2024-02-29": { tried: 1, successes: 1 }, "2024-03-01": { tried: 1, successes: 0 } },
  });
  assert.deepEqual(Object.keys(restored).sort(), ["history", "options", "version"]);
});

test("restore rejects invalid settings, outcomes, timings and calendar dates", () => {
  const journal = newJournal();
  for (const change of [{ tables: [] }, { tables: [1, 13] }, { tables: [2, 2] }, { count: 15 }, { seconds: -1 },
    { mode: "other" }, { pauseSeconds: 5 }, { advanceOnTimeout: "true" }]) {
    assert.equal(validOptions({ ...journal.options, ...change }), false);
  }
  for (const change of [{ digits: "3" }, { outcome: "bad" }, { timestamp: -1 }, { elapsedMs: -1 },
    { localDay: "2025-02-29" }, { outcome: "timeout", elapsedMs: 5999 }]) {
    assert.throws(() => parseJournal(JSON.stringify({ ...journal, history: [answer(change)] })), SyntaxError);
  }
  for (const text of ["{", "null", JSON.stringify({ ...journal, version: 3 })]) {
    assert.throws(() => parseJournal(text), SyntaxError);
  }
});

test("old journals retain settings but ignore aggregate fields and start with an empty log", () => {
  const old = { version: 1, options: { count: 5, seconds: 12, mode: "uniform", tables: [7] },
    cards: { "2x5": { tried: 2, successes: 1 } }, days: { "2024-02-29": { tried: 2, successes: 1 } } };
  const expected = { version: 2, options: { ...old.options, pauseSeconds: 0, advanceOnTimeout: false }, history: [] };
  for (const obsolete of [old, { ...old, cards: null, days: "unreadable" }, { version: 1, options: old.options }]) {
    assert.deepEqual(parseJournal(JSON.stringify(obsolete)), expected);
  }
});

test("journals with both a log and legacy totals retain only the real answers", () => {
  const journal = { ...newJournal(), history: [answer()] };
  const legacyTotals = { cards: { "2x5": { tried: 10, successes: 9 } }, days: {} };
  const restored = parseJournal(JSON.stringify({ ...journal, legacyTotals }));
  assert.deepEqual(restored, journal);
  assert.deepEqual(replay(restored).cards["2x5"], { tried: 1, successes: 1 });
});

test("skip and error reveals replace rather than stack with the between-card pause", () => {
  for (const pauseSeconds of [0, 3, 6]) {
    for (const advanceOnTimeout of [false, true]) {
      const options = { ...newJournal().options, pauseSeconds, advanceOnTimeout };
      for (const last of [false, true]) {
        const pause = { seconds: last ? 0 : pauseSeconds, reveal: false };
        const reveal = { seconds: 5, reveal: true };
        assert.deepEqual(transition(options, "skipped", last), reveal);
        assert.deepEqual(transition(options, "enter-incorrect", last), advanceOnTimeout ? pause : reveal);
        assert.deepEqual(transition(options, "enter-correct", last), pause);
        assert.deepEqual(transition(options, "timeout", last), pause);
      }
    }
  }
});
