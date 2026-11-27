import assert from "node:assert/strict";
import test from "node:test";
import { dayKey, isJournal, madeGoal, makePicker, newJournal, parseJournal, record, validOptions } from "../dist/core.js";

function seeded() {
  let state = 34981;
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

test("uniform rounds cover just the selected tables, without a boundary repeat", () => {
  const journal = newJournal();
  const pick = makePicker({ ...journal.options, tables: [2, 12], mode: "uniform" }, journal, seeded());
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
  const pick = makePicker({ ...journal.options, tables: [7] }, journal, seeded());
  journal.cards["7x8"] = { tried: 20, successes: 0 };
  journal.cards["7x3"] = { tried: 20, successes: 20 };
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

test("timed goals are exclusive at the deadline; skip never earns a goal", () => {
  for (const seconds of [6, 12]) {
    assert.equal(madeGoal(seconds, seconds * 1000 - 1, false), true);
    assert.equal(madeGoal(seconds, seconds * 1000, false), false);
    assert.equal(madeGoal(seconds, 500, true), false);
  }
  assert.equal(madeGoal(0, 100000, false), true);
  assert.equal(madeGoal(0, 500, true), false);
});

test("journal counts each ordered fact and credits the local day a card was finished", () => {
  const journal = newJournal();
  const before = new Date(2026, 2, 7, 23, 59);
  const after = new Date(2026, 2, 8, 0, 1);
  record(journal, { table: 2, factor: 5 }, true, before);
  record(journal, { table: 2, factor: 5 }, false, after);
  record(journal, { table: 5, factor: 2 }, true, after);
  assert.deepEqual(journal.cards, { "2x5": { tried: 2, successes: 1 }, "5x2": { tried: 1, successes: 1 } });
  assert.equal(dayKey(before), "2026-03-07");
  assert.deepEqual(journal.days, { "2026-03-07": { tried: 1, successes: 1 }, "2026-03-08": { tried: 2, successes: 1 } });
  assert.ok(isJournal(JSON.parse(JSON.stringify(journal))));
});

test("unusable settings and malformed scores are not treated as a saved journal", () => {
  const journal = newJournal();
  for (const change of [{ tables: [] }, { tables: [1, 13] }, { tables: [2, 2] }, { count: 15 }, { seconds: -1 }, { mode: "other" }]) {
    assert.equal(validOptions({ ...journal.options, ...change }), false);
  }
  assert.equal(isJournal({ ...journal, version: 2 }), false);
  assert.equal(isJournal({ ...journal, cards: { "2x2": { tried: 2, successes: 3 } } }), false);
});

test("backup restores settings and ordered card history across local dates, including leap day", () => {
  const journal = newJournal();
  journal.options = { count: 5, seconds: 12, mode: "uniform", tables: [7] };
  record(journal, { table: 7, factor: 8 }, false, new Date(2024, 1, 29));
  record(journal, { table: 7, factor: 8 }, true, new Date(2024, 2, 1));
  assert.deepEqual(parseJournal(JSON.stringify(journal, null, 2)), journal);
});

test("restore rejects broken JSON, unsupported versions and impossible calendar dates", () => {
  const journal = newJournal();
  const days = { "2025-02-29": { tried: 1, successes: 0 } };
  for (const text of ["{", "null", JSON.stringify({ ...journal, version: 2 }), JSON.stringify({ ...journal, days })]) {
    assert.throws(() => parseJournal(text), SyntaxError);
  }
});
