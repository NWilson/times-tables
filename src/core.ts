export const tables = Array.from({ length: 11 }, (_, i) => i + 2);
export type Options = {
  count: 5 | 10 | 20;
  seconds: 0 | 6 | 12;
  pauseSeconds: 0 | 3 | 6;
  advanceOnTimeout: boolean;
  mode: "uniform" | "spaced";
  tables: number[];
};
export type Card = { table: number; factor: number };
type Tally = { tried: number; successes: number };
export type Totals = {
  cards: Record<string, Tally>;
  days: Record<string, Tally>;
};
export type Outcome = "skipped" | "enter-correct" | "enter-incorrect" | "timeout";
export type Answer = Card & {
  outcome: Outcome;
  digits: string;
  timerSeconds: Options["seconds"];
  elapsedMs: number;
  timestamp: number;
  localDay: string;
};
export type Journal = {
  version: 2;
  options: Options;
  history: Answer[];
};

export function newJournal(): Journal {
  return {
    version: 2,
    options: { count: 10, seconds: 0, pauseSeconds: 0, advanceOnTimeout: false, mode: "spaced", tables: [2, 5, 10] },
    history: [],
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validTimer(value: unknown): value is Options["seconds"] {
  return value === 0 || value === 6 || value === 12;
}

function validOriginalOptions(value: unknown): value is Omit<Options, "pauseSeconds" | "advanceOnTimeout"> {
  return isObject(value) &&
    (value.count === 5 || value.count === 10 || value.count === 20) &&
    validTimer(value.seconds) &&
    (value.mode === "uniform" || value.mode === "spaced") &&
    Array.isArray(value.tables) && value.tables.length > 0 &&
    value.tables.every(n => tables.includes(n)) &&
    new Set(value.tables).size === value.tables.length;
}

export function validOptions(value: unknown): value is Options {
  return isObject(value) &&
    (value.pauseSeconds === 0 || value.pauseSeconds === 3 || value.pauseSeconds === 6) &&
    typeof value.advanceOnTimeout === "boolean" && validOriginalOptions(value);
}

function validDayKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const date = new Date(`${key}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key;
}

function validAnswer(a: unknown): a is Answer {
  if (!isObject(a) || typeof a.table !== "number" || !tables.includes(a.table) ||
      typeof a.factor !== "number" || !Number.isInteger(a.factor) || a.factor < 1 || a.factor > 12 ||
      typeof a.digits !== "string" || !/^\d{0,3}$/.test(a.digits) || !validTimer(a.timerSeconds) ||
      typeof a.elapsedMs !== "number" || !Number.isSafeInteger(a.elapsedMs) || a.elapsedMs < 0 ||
      typeof a.timestamp !== "number" || !Number.isSafeInteger(a.timestamp) || a.timestamp < 0 ||
      !Number.isFinite(new Date(a.timestamp).getTime()) ||
      typeof a.localDay !== "string" || !validDayKey(a.localDay)) return false;
  if (a.outcome === "skipped") return true;
  if (a.outcome === "timeout") return a.timerSeconds > 0 && a.elapsedMs === a.timerSeconds * 1000;
  if (a.digits === "") return false;
  return a.outcome === (a.digits === String(a.table * a.factor) ? "enter-correct" : "enter-incorrect");
}

export function parseJournal(json: string): Journal {
  const data: unknown = JSON.parse(json);
  if (isObject(data)) {
    if (data.version === 2 && validOptions(data.options) && Array.isArray(data.history) &&
        data.history.every(validAnswer)) {
      return { version: 2, options: data.options, history: data.history };
    }
    const options = data.options;
    if (data.version === 1 && validOriginalOptions(options)) {
      return { version: 2, options: { ...options, pauseSeconds: 0, advanceOnTimeout: false }, history: [] };
    }
  }
  throw new SyntaxError("Not a supported Table Club journal.");
}

export function dayKey(date: Date): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")].join("-");
}

const cardKey = (card: Card) => `${card.table}x${card.factor}`;

export function madeGoal(a: Answer): boolean {
  return a.outcome === "enter-correct" && (a.timerSeconds === 0 || a.elapsedMs < a.timerSeconds * 1000);
}

export function tallyAnswer(totals: Totals, a: Answer): void {
  const success = madeGoal(a);
  function add(tallies: Record<string, Tally>, key: string) {
    const tally = tallies[key] ??= { tried: 0, successes: 0 };
    tally.tried++;
    if (success) tally.successes++;
  }
  add(totals.cards, cardKey(a));
  add(totals.days, a.localDay);
}

export function replay(journal: Journal): Totals {
  const totals: Totals = { cards: {}, days: {} };
  for (const answer of journal.history) tallyAnswer(totals, answer);
  return totals;
}

export const revealSeconds = 5;

export function transition(options: Options, outcome: Outcome, last: boolean) {
  const reveal = outcome === "skipped" || (outcome === "enter-incorrect" && !options.advanceOnTimeout);
  return { reveal, seconds: reveal ? revealSeconds : last ? 0 : options.pauseSeconds };
}

export function makePicker(options: Options, totals: Totals, random = Math.random): () => Card {
  const pool = options.tables.flatMap(table =>
    Array.from({ length: 12 }, (_, i) => ({ table, factor: i + 1 })));
  let bag: Card[] = [];
  let last: Card | undefined;
  return () => {
    if (options.mode === "uniform" && !bag.length) bag = [...pool];
    const candidates = (options.mode === "uniform" ? bag : pool).filter(c => c !== last);
    const weights = candidates.map(c => {
      if (options.mode === "uniform") return 1;
      const { tried, successes } = totals.cards[cardKey(c)] ?? { tried: 0, successes: 0 };
      // One imagined hit and miss keep new cards in rotation without overreacting to one try.
      return 1 + 8 * ((tried - successes + 1) / (tried + 2)) ** 2;
    });
    let ticket = random() * weights.reduce((sum, w) => sum + w, 0);
    const index = weights.findIndex(w => (ticket -= w) < 0);
    const chosen = candidates[index] ?? candidates[candidates.length - 1];
    if (!chosen) throw new Error("Cannot practise without a times table.");
    if (options.mode === "uniform") bag.splice(bag.indexOf(chosen), 1);
    last = chosen;
    return chosen;
  };
}
