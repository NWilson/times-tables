import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { availableQuestions, encodeJournal, factScores, madeGoal, makeDeck, newJournal, parseJournal, persistJournal, replay,
  scoreBand, scoreForFact, submissionOutcome, summarise, tables, transition, validOptions } from "../dist/core.js";

function seeded() {
  let state = 34981;
  return () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

test("both styles build one round without ones, repeats or reversals and cap it to the selected deck", () => {
  const random = seeded();
  for (const mode of ["mixed", "spaced"]) {
    for (const [selected, expected] of [[[7], 11], [[2, 7], 21], [[2, 7, 12], 30], [tables, 35]]) {
      const options = { ...newJournal().options, mode, count: 35, tables: selected };
      const cards = makeDeck(options, [], random);
      assert.equal(cards.length, expected);
      assert.equal(cards.length, Math.min(35, availableQuestions(selected.length)));
      const seen = new Set();
      for (const { table, factor } of cards) {
        assert.ok(selected.includes(table) && tables.includes(factor));
        seen.add(`${Math.min(table, factor)}x${Math.max(table, factor)}`);
      }
      assert.equal(seen.size, expected);
    }
  }
});

test("mixed practice renormalises table weights for the selected subset even after removing a pair", () => {
  const options = { ...newJournal().options, mode: "mixed", count: 1, tables: [2, 3, 7] };
  for (const [roll, table] of [[0.16, 2], [0.17, 3], [0.49, 3], [0.51, 7]]) {
    assert.equal(makeDeck(options, [], () => roll)[0].table, table);
  }
  const rolls = [0.0835, 0.164];
  const [first, second] = makeDeck({ ...options, count: 2 }, [], () => rolls.shift());
  assert.deepEqual(first, { table: 2, factor: 7 });
  assert.equal(second.table, 2);
});

test("spaced practice uses recent weakness to favour the first draw without excluding stronger facts", () => {
  const options = { ...newJournal().options, count: 1, tables: [7] };
  const history = [
    answer({ table: 7, factor: 8, digits: "49", outcome: "enter-incorrect" }),
    answer({ table: 7, factor: 3, elapsedMs: 2000 }),
  ];
  const random = seeded();
  const counts = Array(13).fill(0);
  for (let i = 0; i < 1500; i++) {
    const [{ factor }] = makeDeck(options, history, random, history[0].timestamp);
    counts[factor]++;
  }
  assert.ok(counts.slice(2).every(n => n > 0));
  assert.ok(counts[8] > 4 * counts[3]);
});

function answer(changes = {}) {
  const date = new Date(2024, 1, 29, 23, 59, 59);
  return { table: 2, factor: 5, digits: "", outcome: "enter-correct", elapsedMs: 1250,
    timestamp: date.getTime(), timerSeconds: 6, ...changes };
}

test("timed goals use submission time, not the last digit or the current settings", () => {
  for (const seconds of [6, 12]) {
    assert.equal(madeGoal(answer({ timerSeconds: seconds, elapsedMs: seconds * 1000 - 1 })), true);
    assert.equal(madeGoal(answer({ timerSeconds: seconds, elapsedMs: seconds * 1000 })), false);
  }
  for (const outcome of ["skipped", "enter-incorrect", "timeout"]) assert.equal(madeGoal(answer({ outcome })), false);
  assert.equal(madeGoal(answer({ timerSeconds: 0, elapsedMs: 100000 })), true);
});

test("only correct digits at the deadline count as an automatic submission and a goal", () => {
  const card = answer({ elapsedMs: 6000 });
  const history = ["10", "9", ""].map(digits => ({ ...card, outcome: submissionOutcome(card, digits, true) }));
  assert.deepEqual(history.map(a => a.outcome), ["auto-correct", "timeout", "timeout"]);
  const json = encodeJournal({ ...newJournal(), history });
  assert.match(JSON.parse(json).h[0], /^2,5,6,a,-,6000,/);
  const restored = parseJournal(json).history;
  assert.deepEqual(restored, history);
  const { answered, goals, outcomes, totalScore } = summarise(restored);
  assert.deepEqual({ answered, goals, outcomes, totalScore },
    { answered: 1, goals: 1, outcomes: { correct: 1, incorrect: 2, skipped: 0 }, totalScore: 66_000 });
});

test("replaying a backup groups timestamps by the device's local day", () => {
  const journal = newJournal();
  const next = new Date(2024, 2, 1, 0, 1);
  journal.history.push(answer(), answer({ table: 5, factor: 2, outcome: "enter-incorrect", digits: "9",
    timestamp: next.getTime() }));
  const restored = parseJournal(encodeJournal(journal));
  assert.deepEqual(restored, journal);
  const days = replay(restored);
  assert.deepEqual([...days.keys()], ["2024-02-29", "2024-03-01"]);
  assert.deepEqual([...days.values()].map(({ completed, goals, totalScore }) => [completed, goals, totalScore]),
    [[1, 1, 1250], [1, 0, 30_000]]);
  assert.deepEqual(Object.keys(JSON.parse(encodeJournal(restored))).sort(), ["h", "o", "v"]);
});

test("fact scores use a rolling 30-day window and rank rather than time gaps or log order", () => {
  const now = answer().timestamp;
  const cutoff = now - 30 * 24 * 60 * 60 * 1000;
  const history = [
    answer({ timestamp: now, elapsedMs: 3000 }),
    answer({ timestamp: cutoff - 1, elapsedMs: 1 }),
    answer({ timestamp: now - 100, elapsedMs: 10_000 }),
    answer({ timestamp: cutoff, elapsedMs: 40_000 }),
    answer({ timestamp: now + 1, elapsedMs: 1 }),
    answer({ table: 5, factor: 2, elapsedMs: 5000 }),
    answer({ table: 2, factor: 6, timestamp: cutoff - 1 }),
    answer({ table: 3, factor: 4 }),
  ];
  const scores = factScores(history, now);
  const expected = (3000 + 0.8 * 10_000 + 0.8 ** 2 * 30_000) / (1 + 0.8 + 0.8 ** 2);
  assert.ok(Math.abs(scoreForFact(scores, { table: 2, factor: 5 }) - expected) < 1e-8);
  assert.equal(scoreForFact(scores, { table: 5, factor: 2 }), 5000);
  assert.equal(scoreForFact(scores, { table: 2, factor: 6 }), undefined);
  assert.equal(scoreForFact(scores, { table: 3, factor: 4 }), 1250);
});

test("time bands are discrete, with equality in the slower band", () => {
  assert.deepEqual([0, 3999, 4000, 5999, 6000, 9999, 10_000, 14_999, 15_000, 30_000].map(ms => scoreBand(ms).key),
    ["forest", "forest", "green", "green", "yellow", "yellow", "orange", "orange", "red", "red"]);
  const boundary = answer({ elapsedMs: 4000 });
  assert.equal(scoreForFact(factScores(Array(20).fill(boundary), boundary.timestamp), boundary), 4000);
});

test("chart and recap counts distinguish submissions, late correct answers, skips and timeouts", () => {
  const stats = summarise([
    answer({ elapsedMs: 6000 }),
    answer({ digits: "1", outcome: "enter-incorrect" }),
    answer({ digits: "", outcome: "skipped" }),
    answer({ outcome: "timeout", elapsedMs: 6000 }),
    answer(),
  ]);
  assert.deepEqual(stats, { completed: 5, answered: 3, goals: 1, totalScore: 97_250,
    outcomes: { correct: 2, incorrect: 2, skipped: 1 },
    scores: { forest: 1, green: 0, yellow: 1, orange: 0, red: 3 } });
});

test("restore rejects invalid settings and unsupported journal versions", () => {
  const wire = JSON.parse(encodeJournal(newJournal()));
  for (const change of [{ tables: [] }, { tables: [1, 13] }, { tables: [2, 2] }, { count: 0 }, { seconds: -1 },
    { mode: "other" }, { pauseSeconds: 0.5 }, { count: 2 ** 53 }, { advanceOnTimeout: "true" }]) {
    const o = { ...wire.o, ...change };
    assert.equal(validOptions(o), false);
    assert.throws(() => parseJournal(JSON.stringify({ ...wire, o })), SyntaxError);
  }
  for (const text of ["{", "null",
    JSON.stringify({ version: 1, options: { count: 5, seconds: 12, mode: "uniform", tables: [7] } }),
    JSON.stringify({ ...wire, v: 3, h: [{ a: "25c610", e: 1250, t: 1709251199000 }] })]) {
    assert.throws(() => parseJournal(text), SyntaxError);
  }
});

test("the deployed version 2 journal upgrades to Mixed and keeps the order of retained answers", () => {
  const timestamp = 1709251199000;
  const base = { table: 2, factor: 5, timerSeconds: 6, elapsedMs: 1250, timestamp, localDay: "2024-02-29" };
  const options = { count: 5, seconds: 12, pauseSeconds: 3, advanceOnTimeout: true, mode: "uniform", tables: [7, 12] };
  const deployed = { version: 2, options, history: [
    { ...base, outcome: "enter-correct", digits: "10" },
    { ...base, outcome: "enter-incorrect", digits: "010", timestamp: timestamp - 1 },
    { ...base, outcome: "enter-correct", digits: "2", factor: 1 },
    { ...base, outcome: "enter-correct", digits: "5", table: 1 },
    { ...base, outcome: "skipped", digits: "1", timerSeconds: 0 },
    { ...base, outcome: "timeout", digits: "10", elapsedMs: 6000 },
  ], totals: { cards: {}, days: {} } };
  const upgraded = parseJournal(JSON.stringify(deployed));
  const encoded = encodeJournal(upgraded);
  assert.deepEqual(JSON.parse(encoded), { v: 4, o: { ...options, mode: "mixed" }, h: [
    `2,5,6,c,-,1250,${timestamp}`,
    `2,5,6,i,010,1250,${timestamp - 1}`,
    `2,5,-,s,-,1250,${timestamp}`,
    `2,5,6,t,-,6000,${timestamp}`,
  ] });
  assert.deepEqual(parseJournal(encoded), upgraded);

  for (const change of [{ digits: "3" }, { elapsedMs: -1 }, { outcome: "timeout" }]) {
    const history = [{ ...deployed.history[0], ...change }];
    assert.throws(() => parseJournal(JSON.stringify({ ...deployed, history })), SyntaxError);
  }
});

test("earlier v4 saves change Uniform to Mixed and drop facts with a one before replay or export", () => {
  const journal = newJournal();
  const wire = JSON.parse(encodeJournal(journal));
  wire.o.mode = "uniform";
  wire.h = ["2,1,-,c,-,1250,1709251199000", "2,5,-,c,-,1250,1709251199000", "1,5,6,t,-,6000,1709251199000"];
  const restored = parseJournal(JSON.stringify(wire));
  assert.equal(restored.options.mode, "mixed");
  assert.equal([...replay(restored).values()][0].completed, 1);
  assert.deepEqual(JSON.parse(encodeJournal(restored)).h, [wire.h[1]]);
});

test("backups use schema-compliant decimal rows and preserve incorrect input and millisecond times", () => {
  const timestamp = Date.UTC(2024, 1, 29, 23, 59, 59, 123);
  const journal = { ...newJournal(), history: [
    answer({ timestamp }),
    answer({ table: 12, factor: 11, digits: "012", outcome: "enter-incorrect", timerSeconds: 12, timestamp }),
    answer({ outcome: "skipped", timerSeconds: 0, timestamp }),
    answer({ outcome: "timeout", elapsedMs: 6000, timestamp: 0 }),
    answer({ outcome: "auto-correct", elapsedMs: 6000, timestamp: 0 }),
  ] };
  const json = encodeJournal(journal);
  const wire = JSON.parse(json);
  const schema = JSON.parse(readFileSync(new URL("../journal.schema.json", import.meta.url), "utf8"));
  const rowPattern = new RegExp(schema.properties.h.items.pattern);
  assert.equal(wire.v, schema.properties.v.const);
  assert.deepEqual(wire.h, [
    `2,5,6,c,-,1250,${timestamp}`,
    `12,11,12,i,012,1250,${timestamp}`,
    `2,5,-,s,-,1250,${timestamp}`,
    "2,5,6,t,-,6000,0",
    "2,5,6,a,-,6000,0",
  ]);
  assert.ok(wire.h.every(row => rowPattern.test(row)));
  assert.deepEqual(parseJournal(json), journal);
});

test("backups retain integer settings and historical timers outside the current menu", () => {
  const options = { ...newJournal().options, count: 15, seconds: 9, pauseSeconds: 1 };
  const journal = { options, history: [answer({ outcome: "timeout", timerSeconds: 9, elapsedMs: 9000 })] };
  const json = encodeJournal(journal);
  const schema = JSON.parse(readFileSync(new URL("../journal.schema.json", import.meta.url), "utf8"));
  const rowPattern = new RegExp(schema.properties.h.items.pattern);
  assert.match(JSON.parse(json).h[0], rowPattern);
  assert.deepEqual(parseJournal(json), journal);
});

test("restore rejects malformed rows and inconsistent incorrect answers or timeouts", () => {
  const wire = JSON.parse(encodeJournal(newJournal()));
  for (const row of [{ a: "25c610", e: 1250, t: 100 }, "a,5,6,c,-,1250,100", "2,13,6,c,-,1250,100",
    "2,5,0,c,-,1250,100", "2,5,1.5,c,-,1250,100", "2,5,9007199254740992,c,-,1250,100",
    "2,5,6,x,-,1250,100", "2,5,6,c,10,1250,100", "2,5,6,i,-,1250,100",
    "2,5,6,i,10,1250,100", "2,5,6,t,-,5999,100", "2,5,-,t,-,0,100", "2,5,6,c,-,1.5,100",
    "2,5,6,a,-,5999,100", "2,5,-,a,-,0,100", "2,5,6,a,10,6000,100",
    "2,5,6,c,-,1250,-1", "2,5,6,c,-,1250,2024-02-29", "2,5,6,c,-,1250,9007199254740992",
    "2,5,6,c,-,1250,100,extra"]) {
    assert.throws(() => parseJournal(JSON.stringify({ ...wire, h: [row] })), SyntaxError);
  }
});

test("100 days of practice at 60 answers per day fit within 430 kB in UTF-16", () => {
  const timestamp = Date.UTC(2026, 8, 1, 23, 55);
  const history = Array.from({ length: 6000 }, (_, i) => {
    const time = timestamp + Math.floor(i / 60) * 86_400_000 + i % 60 * 3000;
    return i % 4 ? answer({ timestamp: time })
      : answer({ table: 12, factor: 11, timerSeconds: 12, outcome: "enter-incorrect", digits: "012", timestamp: time });
  });
  assert.ok(2 * encodeJournal({ ...newJournal(), history }).length < 430_000);
});

const quotaError = () => new DOMException("Test quota", "QuotaExceededError");

test("quota retries remove batches of the oldest timestamps, preserving survivor order and the live array", () => {
  const history = Array.from({ length: 1500 }, (_, i) => answer({ timestamp: 1499 - i }));
  const journal = { ...newJournal(), history };
  const attempts = [];
  const removed = persistJournal(journal, json => {
    const count = JSON.parse(json).h.length;
    attempts.push(count);
    assert.equal(history.length, 1500, "don't modify live data before the save succeeds");
    if (count > 1300) throw quotaError();
  });
  assert.deepEqual(attempts, [1500, 1350, 1215]);
  assert.equal(removed, 285);
  assert.equal(journal.history, history);
  assert.deepEqual(history.map(entry => entry.timestamp), Array.from({ length: 1215 }, (_, i) => 1499 - i));
});

test("quota exhaustion stops at the 1,000-entry floor and leaves the original intact", () => {
  const history = Array.from({ length: 1001 }, (_, timestamp) => answer({ timestamp }));
  const journal = { ...newJournal(), history };
  const initial = encodeJournal(journal);
  const counts = [];
  assert.throws(() => persistJournal(journal, json => {
    counts.push(JSON.parse(json).h.length);
    throw quotaError();
  }), { name: "QuotaExceededError" });
  assert.deepEqual(counts, [1001, 1000]);
  assert.equal(encodeJournal(journal), initial);
  let attempts = 0;
  assert.throws(() => persistJournal(journal, () => {
    attempts++;
    throw new DOMException("Test denial", "SecurityError");
  }), { name: "SecurityError" });
  assert.equal(attempts, 1);
  assert.equal(encodeJournal(journal), initial);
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
