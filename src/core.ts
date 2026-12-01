export const tables = Array.from({ length: 11 }, (_, i) => i + 2);
export type Options = {
  count: number;
  seconds: number;
  pauseSeconds: number;
  advanceOnTimeout: boolean;
  mode: "mixed" | "spaced";
  tables: number[];
};
export type Card = { table: number; factor: number };
export type Outcome = "skipped" | "enter-correct" | "enter-incorrect" | "auto-correct" | "timeout";
export type Answer = Card & {
  outcome: Outcome;
  digits: string;
  timerSeconds: Options["seconds"];
  elapsedMs: number;
  timestamp: number;
};
export type Journal = {
  options: Options;
  history: Answer[];
};

const dayMs = 86_400_000;
export const MAX_TIME = 30_000;
const recentWindow = 30 * dayMs;
const decay = 0.8;
export const scoreBands = [
  { key: "forest", ceiling: 4_000, label: "<4s" },
  { key: "green", ceiling: 6_000, label: "4–<6s" },
  { key: "yellow", ceiling: 10_000, label: "6–<10s" },
  { key: "orange", ceiling: 15_000, label: "10–<15s" },
  { key: "red", ceiling: Infinity, label: "15s+" },
] as const;
export const chartOutcomes = ["correct", "incorrect", "skipped"] as const;
export type PracticeStats = {
  completed: number;
  answered: number;
  goals: number;
  totalScore: number;
  outcomes: Record<(typeof chartOutcomes)[number], number>;
  scores: Record<(typeof scoreBands)[number]["key"], number>;
};

export function newJournal(): Journal {
  return {
    options: { count: 15, seconds: 0, pauseSeconds: 0, advanceOnTimeout: false, mode: "spaced", tables: [2, 5, 10] },
    history: [],
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonnegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function validTimestamp(value: unknown): value is number {
  return nonnegativeInteger(value) && new Date(value).getFullYear() <= 9999;
}

export function validOptions(value: unknown): value is Options {
  return isObject(value) &&
    nonnegativeInteger(value.count) && value.count > 0 &&
    nonnegativeInteger(value.seconds) &&
    nonnegativeInteger(value.pauseSeconds) &&
    typeof value.advanceOnTimeout === "boolean" &&
    (value.mode === "mixed" || value.mode === "spaced") &&
    Array.isArray(value.tables) && value.tables.length > 0 &&
    value.tables.every(n => tables.includes(n)) &&
    new Set(value.tables).size === value.tables.length;
}

const journalVersion = 4;

function decodeOptions(value: unknown): Options | undefined {
  const options = isObject(value) && value.mode === "uniform" ? { ...value, mode: "mixed" } : value;
  return validOptions(options) ? options : undefined;
}

const isPractisedFact = ({ table, factor }: Card) => table !== 1 && factor !== 1;

export function parseJournal(json: string): Journal {
  const data: unknown = JSON.parse(json);
  if (isObject(data)) {
    if (data.v === journalVersion && Array.isArray(data.h)) {
      const options = decodeOptions(data.o);
      if (options) return { options, history: data.h.map(decodeAnswer).filter(isPractisedFact) };
    }
    if (data.version === 2 && Array.isArray(data.history)) {
      const options = decodeOptions(data.options);
      if (options) return { options, history: data.history.map(decodeDeployedAnswer).filter(isPractisedFact) };
    }
  }
  throw new SyntaxError("Not a supported Table Club journal.");
}

const isHistoricalFactor = (n: unknown): n is number => n === 1 || (typeof n === "number" && tables.includes(n));

function decodeDeployedAnswer(value: unknown): Answer {
  if (isObject(value)) {
    const { table, factor, outcome, digits, timerSeconds, elapsedMs, timestamp } = value;
    if (isHistoricalFactor(table) && isHistoricalFactor(factor) &&
        typeof digits === "string" && /^[0-9]{0,3}$/.test(digits) && nonnegativeInteger(timerSeconds) &&
        nonnegativeInteger(elapsedMs) && validTimestamp(timestamp)) {
      const submitted = digits && outcome === submissionOutcome({ table, factor }, digits, false);
      if (outcome === "skipped" || (outcome === "timeout" && timerSeconds > 0 && elapsedMs === timerSeconds * 1000) ||
          ((outcome === "enter-correct" || outcome === "enter-incorrect") && submitted)) {
        return { table, factor, outcome, digits: outcome === "enter-incorrect" ? digits : "", timerSeconds, elapsedMs, timestamp };
      }
    }
  }
  throw new SyntaxError("Not a supported Table Club answer.");
}

const outcomeCodes = { "enter-correct": "c", "enter-incorrect": "i", "auto-correct": "a", skipped: "s", timeout: "t" } as const;
const outcomesByCode: Readonly<Record<string, Outcome | undefined>> = { c: "enter-correct", i: "enter-incorrect",
  a: "auto-correct", s: "skipped", t: "timeout" };
const answerRow = /^(?:[1-9]|1[0-2]),(?:[1-9]|1[0-2]),(?:-|[1-9][0-9]*),(?:i,[0-9]{1,3}|[acst],-),(?:0|[1-9][0-9]*),(?:0|[1-9][0-9]*)$/;

function decodeAnswer(value: unknown): Answer {
  if (typeof value !== "string" || !answerRow.test(value)) throw new SyntaxError("Not a supported Table Club answer.");
  const [first, second, timer, code, entered, elapsed, when] = value.split(",");
  const table = Number(first);
  const factor = Number(second);
  const timerSeconds = timer === "-" ? 0 : Number(timer);
  const outcome = outcomesByCode[code ?? ""];
  const digits = entered === "-" ? "" : entered;
  const elapsedMs = Number(elapsed);
  const timestamp = Number(when);
  if (!outcome || digits === undefined || !nonnegativeInteger(timerSeconds) || !nonnegativeInteger(elapsedMs) ||
      !validTimestamp(timestamp) ||
      (outcome === "enter-incorrect" && digits === String(table * factor)) ||
      ((outcome === "timeout" || outcome === "auto-correct") && (!timerSeconds || elapsedMs !== timerSeconds * 1000))) {
    throw new SyntaxError("Not a supported Table Club answer.");
  }
  return { table, factor, timerSeconds, outcome, digits, elapsedMs, timestamp };
}

export function encodeJournal({ options, history }: Journal): string {
  const { count, seconds, pauseSeconds, advanceOnTimeout, mode, tables } = options;
  return JSON.stringify({ v: journalVersion, o: { count, seconds, pauseSeconds, advanceOnTimeout, mode, tables },
    h: history.map(({ table, factor, outcome, timerSeconds, digits, elapsedMs, timestamp }) =>
      `${table},${factor},${timerSeconds || "-"},${outcomeCodes[outcome]},${outcome === "enter-incorrect" ? digits : "-"},${elapsedMs},${timestamp}`) });
}

const retentionFloor = 1000;

export function persistJournal(journal: Journal, write: (json: string) => void): number {
  const original = journal.history;
  let history = original;
  let oldest: number[] | undefined;
  const removed = new Set<number>();
  while (true) {
    const json = encodeJournal({ options: journal.options, history });
    try {
      write(json);
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "QuotaExceededError" || history.length <= retentionFloor) throw error;
      oldest ??= [...original.keys()].sort((a, b) => original[a]!.timestamp - original[b]!.timestamp);
      const count = Math.min(Math.ceil(history.length * 0.1), history.length - retentionFloor);
      for (const index of oldest.slice(removed.size, removed.size + count)) removed.add(index);
      history = original.filter((_, index) => !removed.has(index));
      continue;
    }
    // Discard nothing until a write succeeds.
    if (removed.size) {
      for (const [index, answer] of history.entries()) original[index] = answer;
      original.length = history.length;
    }
    return removed.size;
  }
}

export function dayKey(date: Date): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")].join("-");
}

const cardKey = (card: Card) => `${card.table}x${card.factor}`;

export function submissionOutcome(card: Card, digits: string, automatic: boolean): Outcome {
  const correct = digits === String(card.table * card.factor);
  if (automatic) return correct ? "auto-correct" : "timeout";
  return correct ? "enter-correct" : "enter-incorrect";
}

const isCorrect = (outcome: Outcome) => outcome === "enter-correct" || outcome === "auto-correct";

export function answerScore(answer: Answer): number {
  return isCorrect(answer.outcome) ? Math.min(MAX_TIME, answer.elapsedMs) : MAX_TIME;
}

export function scoreBand(ms: number) {
  return scoreBands.find(band => ms < band.ceiling) ?? scoreBands[4];
}

export function factScores(history: readonly Answer[], now = Date.now()): Map<string, number> {
  const recent = history.filter(a => a.timestamp >= now - recentWindow && a.timestamp <= now)
    .sort((a, b) => a.timestamp - b.timestamp);
  const ranked = new Map<string, { weight: number; mean: number }>();
  for (const answer of recent) {
    const key = cardKey(answer);
    const previous = ranked.get(key);
    const score = answerScore(answer);
    // Visiting oldest first multiplies all earlier weights by the same decay at each step.
    const weight = 1 + decay * (previous?.weight ?? 0);
    ranked.set(key, { weight, mean: previous ? previous.mean + (score - previous.mean) / weight : score });
  }
  return new Map(Array.from(ranked, ([key, { mean }]) => [key, mean]));
}

export function scoreForFact(scores: ReadonlyMap<string, number>, card: Card): number | undefined {
  return scores.get(cardKey(card));
}

export function madeGoal(a: Answer): boolean {
  return a.outcome === "auto-correct" || (a.outcome === "enter-correct" && (a.timerSeconds === 0 || a.elapsedMs < a.timerSeconds * 1000));
}

function newStats(): PracticeStats {
  return { completed: 0, answered: 0, goals: 0, totalScore: 0,
    outcomes: { correct: 0, incorrect: 0, skipped: 0 },
    scores: { forest: 0, green: 0, yellow: 0, orange: 0, red: 0 } };
}

function tallyAnswer(stats: PracticeStats, answer: Answer): void {
  const score = answerScore(answer);
  stats.completed++;
  if (isCorrect(answer.outcome) || answer.outcome === "enter-incorrect") stats.answered++;
  if (madeGoal(answer)) stats.goals++;
  stats.totalScore += score;
  stats.outcomes[isCorrect(answer.outcome) ? "correct" : answer.outcome === "skipped" ? "skipped" : "incorrect"]++;
  stats.scores[scoreBand(score).key]++;
}

export function summarise(answers: readonly Answer[]): PracticeStats {
  const stats = newStats();
  for (const answer of answers) tallyAnswer(stats, answer);
  return stats;
}

export function replay(journal: Journal): Map<string, PracticeStats> {
  const days = new Map<string, PracticeStats>();
  for (const answer of journal.history) {
    const day = dayKey(new Date(answer.timestamp));
    let stats = days.get(day);
    if (!stats) {
      stats = newStats();
      days.set(day, stats);
    }
    tallyAnswer(stats, answer);
  }
  return days;
}

export const revealSeconds = 5;

export function transition(options: Options, outcome: Outcome, last: boolean) {
  const reveal = outcome === "skipped" || (outcome === "enter-incorrect" && !options.advanceOnTimeout);
  return { reveal, seconds: reveal ? revealSeconds : last ? 0 : options.pauseSeconds };
}

export function availableQuestions(selectedCount: number): number {
  // Only pairs between two different selected tables are present in both orders.
  return selectedCount * tables.length - selectedCount * (selectedCount - 1) / 2;
}

// Midpoints of the DfE assessment framework's per-table limits, in order from 2 to 12.
const mixedWeights = [1, 2, 2, 2, 3, 3, 3, 3, 1, 2, 3];

export function makeDeck(options: Options, history: readonly Answer[], random = Math.random, now = Date.now()): Card[] {
  let pool = options.tables.flatMap(table => tables.map(factor => ({ table, factor })));
  const scores = options.mode === "spaced" ? factScores(history, now) : undefined;
  const deck: Card[] = [];
  while (deck.length < options.count && pool.length) {
    const remaining = new Map<number, number>();
    if (!scores) for (const { table } of pool) remaining.set(table, (remaining.get(table) ?? 0) + 1);
    const weights = pool.map(card => {
      // Share a table's weight between its remaining cards so removing a card doesn't reduce the table's odds.
      if (!scores) return mixedWeights[card.table - 2]! / remaining.get(card.table)!;
      const score = scoreForFact(scores, card) ?? 15_000;
      return 1 + 8 * (score / MAX_TIME) ** 2;
    });
    let ticket = random() * weights.reduce((sum, w) => sum + w, 0);
    const index = weights.findIndex(w => (ticket -= w) < 0);
    const chosen = pool[index] ?? pool[pool.length - 1]!;
    deck.push(chosen);
    pool = pool.filter(card => card !== chosen && (card.table !== chosen.factor || card.factor !== chosen.table));
  }
  return deck;
}
