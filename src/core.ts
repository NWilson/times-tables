export const tables = Array.from({ length: 11 }, (_, i) => i + 2);
export type Options = {
  count: 5 | 10 | 20;
  seconds: 0 | 6 | 12;
  mode: "uniform" | "spaced";
  tables: number[];
};
export type Card = { table: number; factor: number };
type Tally = { tried: number; successes: number };
export type Journal = {
  version: 1;
  options: Options;
  cards: Record<string, Tally>;
  days: Record<string, Tally>;
};

export function newJournal(): Journal {
  return {
    version: 1,
    options: { count: 10, seconds: 0, mode: "spaced", tables: [2, 5, 10] },
    cards: {},
    days: {},
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function validOptions(value: unknown): value is Options {
  return isObject(value) &&
    (value.count === 5 || value.count === 10 || value.count === 20) &&
    (value.seconds === 0 || value.seconds === 6 || value.seconds === 12) &&
    (value.mode === "uniform" || value.mode === "spaced") &&
    Array.isArray(value.tables) && value.tables.length > 0 &&
    value.tables.every(n => tables.includes(n)) &&
    new Set(value.tables).size === value.tables.length;
}

function validTallies(value: unknown, validKey: (key: string) => boolean): boolean {
  return isObject(value) && Object.entries(value).every(([key, t]) =>
    validKey(key) && isObject(t) &&
    typeof t.tried === "number" && Number.isSafeInteger(t.tried) && t.tried > 0 &&
    typeof t.successes === "number" && Number.isSafeInteger(t.successes) &&
    t.successes >= 0 && t.successes <= t.tried);
}

function validDayKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const date = new Date(`${key}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key;
}

export function isJournal(value: unknown): value is Journal {
  return isObject(value) && value.version === 1 && validOptions(value.options) &&
    validTallies(value.cards, key => /^(?:[2-9]|1[0-2])x(?:[1-9]|1[0-2])$/.test(key)) &&
    validTallies(value.days, validDayKey);
}

export function parseJournal(json: string): Journal {
  const data: unknown = JSON.parse(json);
  if (!isJournal(data)) throw new SyntaxError("Not a supported Table Club journal.");
  return data;
}

export function dayKey(date: Date): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")].join("-");
}

const cardKey = (card: Card) => `${card.table}x${card.factor}`;

export function record(journal: Journal, card: Card, success: boolean, date: Date): void {
  function add(tallies: Record<string, Tally>, key: string) {
    const tally = tallies[key] ??= { tried: 0, successes: 0 };
    tally.tried++;
    if (success) tally.successes++;
  }
  add(journal.cards, cardKey(card));
  add(journal.days, dayKey(date));
}

export function madeGoal(seconds: Options["seconds"], elapsedMs: number, skipped: boolean): boolean {
  return !skipped && (seconds === 0 || elapsedMs < seconds * 1000);
}

export function makePicker(options: Options, journal: Journal, random = Math.random): () => Card {
  const pool = options.tables.flatMap(table =>
    Array.from({ length: 12 }, (_, i) => ({ table, factor: i + 1 })));
  let bag: Card[] = [];
  let last: Card | undefined;
  return () => {
    if (options.mode === "uniform" && !bag.length) bag = [...pool];
    const candidates = (options.mode === "uniform" ? bag : pool).filter(c => c !== last);
    const weights = candidates.map(c => {
      if (options.mode === "uniform") return 1;
      const { tried, successes } = journal.cards[cardKey(c)] ?? { tried: 0, successes: 0 };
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
