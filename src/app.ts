import { availableQuestions, chartOutcomes, dayKey, encodeJournal, factScores, madeGoal, makeDeck, newJournal, parseJournal, persistJournal, replay, scoreBand,
  scoreBands, scoreForFact, submissionOutcome, summarise, tables, transition, validOptions } from "./core.js";
import type { Answer, Card, Journal, Options, PracticeStats } from "./core.js";
import { recordTouch, touchReportText } from "./touch-debug.js";

function one<E extends Element = HTMLElement>(selector: string, root: ParentNode = document): E {
  const element = root.querySelector<E>(selector);
  if (!element) throw new Error(`Missing page element: ${selector}`);
  return element;
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

const storageKey = "table-club.journal.v4";
const deployedStorageKey = "table-club.journal.v1";
const saveDelayMs = 30_000;
const errorDurationMs = 8_000;
const errorBubble = one("#error-report");
const errorMessage = one("#error-message");
const closeError = one<HTMLButtonElement>("#close-error-report");
let errorTimer = 0;

function dismissError() {
  clearTimeout(errorTimer);
  errorMessage.textContent = "";
  closeError.hidden = true;
}

function reportError(message: string) {
  clearTimeout(errorTimer);
  closeError.hidden = false;
  errorMessage.textContent = message;
  errorTimer = window.setTimeout(dismissError, errorDurationMs);
}

closeError.addEventListener("click", dismissError);

let journal = newJournal();
let hasSavedJournal = false;
let upgradingJournal = false;
let dirty = false;
let saveTimer = 0;
let unreadJournal = false;
let saveFailed = false;
let storageProtection: "unchecked" | "checking" | "granted" | "denied" | "unavailable" = "unchecked";

function updateSaveNote() {
  const note = one("#save-note");
  const text = unreadJournal || saveFailed ? "Practice is not being saved"
    : storageProtection === "denied" ? "Progress is saved, but the browser may clear it. Export a backup to keep a copy."
    : storageProtection === "unavailable" ? "Could not check or request storage protection. Export a backup to keep a copy."
    : "Progress stays on this device";
  if (note.textContent !== text) note.textContent = text;
}

async function checkStorageProtection() {
  if (storageProtection !== "unchecked") return;
  storageProtection = "checking";
  try {
    const storage = navigator.storage;
    if (await storage?.persisted?.()) storageProtection = "granted";
    else if (typeof storage?.persist !== "function") storageProtection = "unavailable";
    else storageProtection = await storage.persist() ? "granted" : "denied";
  } catch {
    storageProtection = "unavailable";
  }
  if (storageProtection === "denied") {
    reportError("The browser declined storage protection. Export a backup to guard against automatic clearing.");
  } else if (storageProtection === "unavailable") {
    reportError("Could not check or request storage protection. You can still save and export a backup.");
  }
  updateSaveNote();
}

function load() {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw !== null) {
      journal = parseJournal(raw);
      hasSavedJournal = true;
      dirty = raw !== encodeJournal(journal);
    } else {
      const deployed = localStorage.getItem(deployedStorageKey);
      if (deployed === null) return;
      journal = parseJournal(deployed);
      upgradingJournal = dirty = true;
    }
  } catch (error) {
    if (error instanceof SyntaxError) {
      reportError("Your saved journal could not be read. You can practise without overwriting it.");
    } else if (error instanceof DOMException) {
      reportError("Storage is unavailable. Practice will only last until you leave this page.");
    } else throw error;
    unreadJournal = true;
    updateSaveNote();
    return;
  }
  flushJournal();
}

function writeJournal(value: Journal, failureMessage: string): number | undefined {
  let removed: number;
  try {
    removed = persistJournal(value, json => localStorage.setItem(storageKey, json));
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    reportError(failureMessage);
    return undefined;
  }
  hasSavedJournal = true;
  if (upgradingJournal) {
    try {
      localStorage.removeItem(deployedStorageKey);
      upgradingJournal = false;
    } catch (error) {
      if (!(error instanceof DOMException)) throw error;
      reportError("Your progress was upgraded, but the browser could not remove the old copy.");
    }
  }
  void checkStorageProtection();
  return removed;
}

function flushJournal() {
  clearTimeout(saveTimer);
  if (!dirty || unreadJournal) return;
  const removed = writeJournal(journal, "The browser could not save your practice. You can export a backup to keep it.");
  saveFailed = removed === undefined;
  if (!saveFailed) dirty = false;
  if (removed) reportError(`Storage was full. Removed ${numberFormat.format(removed)} of the oldest cards to save your progress.`);
  updateSaveNote();
}

function queueJournalSave() {
  dirty = true;
  clearTimeout(saveTimer);
  if (document.hidden) flushJournal();
  else saveTimer = window.setTimeout(flushJournal, saveDelayMs);
}

type View = "menu" | "options" | "session" | "agenda" | "progress" | "summary";
let view: View = "menu";
const dateFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
const fullDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "full" });
const shortMonth = new Intl.DateTimeFormat("en-GB", { month: "short" });
const numberFormat = new Intl.NumberFormat("en-GB");
const scoreFormat = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });
const secondsLabel = (ms: number) => `${scoreFormat.format(ms / 1000)}s`;
const plural = (n: number, word: string) => `${numberFormat.format(n)} ${word}${n === 1 ? "" : "s"}`;

function setupFullscreen() {
  const desk = one('[data-view="menu"]');
  const toggle = one<HTMLButtonElement>("#fullscreen-toggle");
  const note = one("#fullscreen-note");
  const root = document.documentElement;
  if (!document.fullscreenEnabled || typeof root.requestFullscreen !== "function") {
    note.textContent = "Page fullscreen isn’t available in this browser.";
    return;
  }

  function sync() {
    toggle.textContent = document.fullscreenElement ? "Exit fullscreen" : "Enter fullscreen";
  }
  function firstTap(event: MouseEvent) {
    if (event.isTrusted && event.target instanceof Node && !toggle.contains(event.target) && !document.fullscreenElement) {
      void change("first tap");
    }
  }
  async function change(source: "arrival" | "first tap" | "button") {
    if (toggle.disabled) return;
    const exiting = Boolean(document.fullscreenElement);
    if (exiting && source !== "button") return;
    toggle.disabled = true;
    note.textContent = "";
    try {
      if (exiting) await document.exitFullscreen();
      else await root.requestFullscreen({ navigationUI: "hide" });
    } catch (error) {
      if (!(error instanceof TypeError || error instanceof DOMException)) throw error;
      if (source === "arrival") {
        note.textContent = "Tap the desk to open fullscreen.";
        desk.addEventListener("click", firstTap, { capture: true, once: true });
      } else {
        note.textContent = exiting ? "Use your browser’s fullscreen control to exit."
          : "Your browser didn’t allow fullscreen. You can still practise here.";
      }
    } finally {
      sync();
      toggle.disabled = false;
    }
  }

  document.addEventListener("fullscreenchange", () => {
    desk.removeEventListener("click", firstTap, true);
    note.textContent = "";
    sync();
  });
  toggle.addEventListener("click", () => void change("button"));
  toggle.hidden = false;
  sync();
  void change("arrival");
}

function dateHeader(now: Date) {
  const date = one<HTMLTimeElement>("#today-date");
  date.dateTime = dayKey(now);
  date.textContent = dateFormat.format(now);
}

function renderDesk(now = new Date()) {
  dateHeader(now);
  const today = dayKey(now);
  const days = replay(journal);
  one("#today-tried").textContent = numberFormat.format(days.get(today)?.completed ?? 0);
  one("#today-success").textContent = numberFormat.format(days.get(today)?.goals ?? 0);
  const week = one("#week");
  week.replaceChildren();
  const date = new Date(now);
  date.setDate(now.getDate() - (now.getDay() + 6) % 7);
  for (const letter of "MTWTFSS") {
    const key = dayKey(date);
    const stats = days.get(key);
    const day = node("div", undefined, "week-day");
    day.classList.toggle("current", key === today);
    const dot = node("span", stats ? "✓" : "", "week-dot");
    day.title = `${fullDate.format(date)}: ${plural(stats?.completed ?? 0, "card")}`;
    day.append(dot, node("span", letter));
    if (stats) {
      const average = stats.totalScore / stats.completed;
      dot.dataset.tone = scoreBand(average).key;
      const label = secondsLabel(average);
      day.append(node("span", label));
      day.title += ` · Average score: ${label}`;
    }
    day.setAttribute("role", "img");
    day.setAttribute("aria-label", day.title);
    week.append(day);
    date.setDate(date.getDate() + 1);
  }
}

function chart(title: string, bins: { label: string; tone: string; count: number }[]) {
  const figure = node("figure", undefined, "histogram");
  const list = node("ul");
  const max = Math.max(1, ...bins.map(bin => bin.count));
  for (const { label, tone, count } of bins) {
    const bar = node("span", undefined, "histogram-bar");
    bar.dataset.tone = tone;
    bar.style.height = `${100 * count / max}%`;
    const track = node("span", undefined, "histogram-track");
    track.setAttribute("aria-hidden", "true");
    track.append(bar);
    const item = node("li");
    item.append(node("strong", numberFormat.format(count)), track, node("span", label));
    list.append(item);
  }
  figure.append(node("figcaption", title), list);
  return figure;
}

function practiceCharts(stats: PracticeStats) {
  const charts = node("div", undefined, "practice-charts");
  charts.append(
    chart("Outcomes", chartOutcomes.map(tone => ({
      tone, label: tone.charAt(0).toUpperCase() + tone.slice(1), count: stats.outcomes[tone],
    }))),
    chart("Score bands", scoreBands.map(({ key, label }) => ({ tone: key, label, count: stats.scores[key] }))),
  );
  return charts;
}

function renderAgenda() {
  const now = new Date();
  dateHeader(now);
  const today = dayKey(now);
  const days = replay(journal);
  const dates = new Set([today, ...days.keys()]);
  const list = one("#agenda-list");
  list.replaceChildren();
  for (const key of [...dates].sort().reverse()) {
    const date = new Date(`${key}T12:00:00`);
    const stats = days.get(key);
    const row = node("li", undefined, "panel agenda-row");
    const stamp = node("div", undefined, "day-stamp");
    stamp.setAttribute("aria-hidden", "true");
    stamp.append(node("strong", String(date.getDate())), shortMonth.format(date));
    const body = node("div");
    body.append(node("b", `${key === today ? "Today · " : ""}${fullDate.format(date)}`),
      node("p", stats ? `${plural(stats.completed, "card")} practised · ${plural(stats.goals, "goal")} met`
        : "No cards yet."));
    row.append(stamp, body, practiceCharts(stats ?? summarise([])));
    list.append(row);
  }
}

function renderProgress(now = new Date()) {
  dateHeader(now);
  const scores = factScores(journal.history, now.getTime());
  const body = one<HTMLTableSectionElement>("#facts-body");
  body.replaceChildren();
  for (const table of tables) {
    const row = body.insertRow();
    const heading = node("th", String(table));
    heading.scope = "row";
    row.append(heading);
    for (const factor of tables) {
      const score = scoreForFact(scores, { table, factor });
      const tile = node("span", undefined, "fact-tile");
      const mark = node("span", "–");
      mark.setAttribute("aria-hidden", "true");
      let description = "No recent practice";
      tile.dataset.tone = "none";
      if (score !== undefined) {
        const band = scoreBand(score);
        tile.dataset.tone = band.key;
        mark.textContent = String(scoreBands.indexOf(band) + 1);
        description = `${secondsLabel(score)} · ${band.label}`;
      }
      const cell = row.insertCell();
      cell.title = `${table} × ${factor}: ${description}`;
      tile.append(mark, node("span", cell.title, "sr-only"));
      cell.append(tile);
    }
  }
}

function setupProgress() {
  const headings = one("#fact-factors");
  for (const factor of tables) {
    const heading = node("th", String(factor));
    heading.scope = "col";
    headings.append(heading);
  }
  const legend = one("#score-legend");
  for (const [index, { key, label }] of scoreBands.entries()) {
    const item = node("li", undefined, "legend-item");
    const mark = node("span", String(index + 1), "legend-swatch");
    mark.dataset.tone = key;
    item.append(mark, ` ${label}`);
    legend.append(item);
  }
  const item = node("li", undefined, "legend-item");
  const mark = node("span", "–", "legend-swatch");
  mark.dataset.tone = "none";
  mark.setAttribute("aria-hidden", "true");
  item.append(mark, " No recent practice");
  legend.append(item);
}

function setupBackups() {
  const dialog = one<HTMLDialogElement>("#backups");
  const picker = one<HTMLInputElement>("#backup-file");
  const download = one<HTMLAnchorElement>("#export-backup");
  const restore = one<HTMLButtonElement>("#restore-backup");
  const status = one("#backup-status");
  let pending: Journal | undefined;

  function reset() {
    pending = undefined;
    restore.disabled = true;
    picker.value = "";
    status.textContent = "";
  }
  function releaseDownload() {
    if (download.href) URL.revokeObjectURL(download.href);
    download.removeAttribute("href");
  }
  function prepareDownload() {
    releaseDownload();
    const blob = new Blob([encodeJournal(journal), "\n"], { type: "application/json" });
    download.href = URL.createObjectURL(blob);
    download.download = `table-club-${dayKey(new Date())}.json`;
  }
  one("#open-backups").addEventListener("click", () => {
    reset();
    prepareDownload();
    dialog.showModal();
    dialog.append(errorBubble);
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    document.body.append(errorBubble);
    releaseDownload();
  });
  one("#close-backups").addEventListener("click", () => dialog.close());
  picker.addEventListener("change", async () => {
    const file = picker.files?.[0];
    pending = undefined;
    restore.disabled = true;
    status.textContent = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      status.textContent = "This file is too large. Choose a Table Club backup no larger than 10 MiB.";
      return;
    }
    try {
      const text = await file.text();
      if (!dialog.open || picker.files?.[0] !== file) return;
      pending = parseJournal(text);
      const days = new Set(pending.history.map(answer => dayKey(new Date(answer.timestamp))));
      status.textContent = `Backup: ${plural(pending.history.length, "card")} practised across ${plural(days.size, "day")}. Ready to replace your progress.`;
      restore.disabled = false;
    } catch (error) {
      if (!(error instanceof SyntaxError || error instanceof DOMException)) throw error;
      if (dialog.open && picker.files?.[0] === file) {
        status.textContent = "Could not read a valid Table Club backup. Your progress has not changed.";
      }
    }
  });
  restore.addEventListener("click", () => {
    if (!pending) return;
    const removed = writeJournal(pending, "The browser could not save this backup. Your current progress has not changed.");
    if (removed === undefined) return;
    journal = pending;
    clearTimeout(saveTimer);
    dirty = unreadJournal = saveFailed = false;
    updateSaveNote();
    reset();
    prepareDownload();
    renderDesk();
    status.textContent = removed
      ? `Restored your settings and recent practice. Storage was full, so ${numberFormat.format(removed)} of the oldest cards could not be restored.`
      : "Your settings and practice history have been restored.";
  });
}

function show(next: View) {
  view = next;
  one("#open-backups").hidden = next !== "menu";
  touchDebug.hidden = !touchDownload.hasAttribute("href") || (next !== "menu" && next !== "summary");
  for (const section of document.querySelectorAll<HTMLElement>("[data-view]")) {
    section.hidden = section.dataset.view !== next;
  }
  if (next === "menu") renderDesk();
  if (next === "agenda") renderAgenda();
  if (next === "progress") renderProgress();
  window.scrollTo(0, 0);
  one(`[data-view="${next}"] h1`).focus({ preventScroll: true });
}

const form = one<HTMLFormElement>("#options-form");
const begin = one<HTMLButtonElement>("#begin");
const tableInputs: HTMLInputElement[] = [];
const questionCount = one<HTMLSelectElement>('[name="count"]', form);

function selectionHint() {
  const count = tableInputs.filter(input => input.checked).length;
  const available = availableQuestions(count);
  begin.disabled = count === 0;
  one("#selection-hint").textContent = !count ? "Pick at least one table to begin."
    : available < Number(questionCount.value) ? `Round shortened to ${plural(available, "question")}.`
    : `${plural(count, "table")} selected`;
}

function openOptions(onlyTable?: number) {
  const settings = journal.options;
  const defaults = newJournal().options;
  for (const name of ["count", "seconds", "pauseSeconds"] as const) {
    const select = one<HTMLSelectElement>(`[name="${name}"]`, form);
    select.value = String(settings[name]);
    if (select.selectedIndex === -1) select.value = String(defaults[name]);
  }
  one<HTMLInputElement>('[name="advanceOnTimeout"]', form).checked = settings.advanceOnTimeout;
  one<HTMLInputElement>(`[name="mode"][value="${settings.mode}"]`, form).checked = true;
  for (const input of tableInputs) {
    input.checked = onlyTable === undefined ? settings.tables.includes(Number(input.value)) : Number(input.value) === onlyTable;
  }
  selectionHint();
  show("options");
}

for (const table of tables) {
  const tile = node("button", String(table), `shelf-tile t${(table - 2) % 6}`);
  tile.type = "button";
  tile.setAttribute("aria-label", `Practise the ${table} times table`);
  tile.addEventListener("click", () => openOptions(table));
  one("#shelf-tiles").append(tile);
  const label = node("label", undefined, "table-option");
  const input = node("input");
  input.type = "checkbox";
  input.name = "tables";
  input.value = String(table);
  input.setAttribute("aria-label", `${table} times table`);
  label.append(input, node("span", String(table)));
  one("#table-options").append(label);
  tableInputs.push(input);
}
form.addEventListener("change", selectionHint);
one("#start").addEventListener("click", () => openOptions());
one("#again").addEventListener("click", () => openOptions());
one("#open-agenda").addEventListener("click", () => show("agenda"));
one("#open-progress").addEventListener("click", () => show("progress"));

type Session = {
  options: Options;
  cards: readonly Card[];
  card: Card;
  started: number;
  startedAt: number;
  answers: Answer[];
  locked: boolean;
  digits: string;
  touch: ReturnType<typeof recordTouch>;
};
let session: Session | undefined;
let scheduled = 0;
const skip = one<HTMLButtonElement>("#skip");
const keypad = one("#keypad");
const answer = one("#answer");
const question = one("#question");
const timer = one("#timer");
const timeLeft = one("#time-left");
const hint = one("#card-hint");
const resultLabels = { "enter-correct": "Correct", "auto-correct": "Correct", "enter-incorrect": "Incorrect",
  timeout: "Out of time", skipped: "Skipped" };
const flashcard = one(".flashcard");
const touchDebug = one("#touch-debug");
const touchDownload = one<HTMLAnchorElement>("#touch-download");
const touchText = one("#touch-report");

function clearTouchReport() {
  if (touchDownload.hasAttribute("href")) URL.revokeObjectURL(touchDownload.href);
  touchDownload.removeAttribute("href");
  touchText.textContent = "";
}

function finishTouchReport(s: Session, end: "completed" | "exited") {
  const report = s.touch.finish(end);
  touchText.textContent = touchReportText(report);
  touchDownload.href = URL.createObjectURL(new Blob([JSON.stringify(report)], { type: "application/json" }));
  touchDownload.download = `table-club-touch-${new Date().toISOString().replaceAll(":", "-")}.json`;
}

function stopTimers() {
  clearTimeout(scheduled);
}

function drawCard(s: Session) {
  const seconds = s.options.seconds;
  s.digits = "";
  s.locked = false;
  flashcard.classList.remove("paused");
  answer.textContent = "";
  skip.hidden = seconds > 0 && s.options.advanceOnTimeout;
  skip.disabled = skip.hidden;
  for (const key of keypad.querySelectorAll("button")) key.disabled = false;
  enterKey.disabled = true;
  one("#question-number").textContent = `Card ${s.answers.length + 1} of ${s.cards.length}`;
  question.textContent = `${s.card.table} × ${s.card.factor} =`;
  delete hint.dataset.result;
  hint.textContent = !seconds ? "Tap or type your answer, then press Enter."
    : s.options.advanceOnTimeout ? "" : "Press Enter to submit.";
  timer.hidden = !seconds;
  question.focus({ preventScroll: true });
  s.started = performance.now();
  s.startedAt = Date.now();
  if (seconds) {
    const tick = () => {
      const remaining = seconds * 1000 - (performance.now() - s.started);
      const wholeSeconds = Math.max(0, Math.ceil(remaining / 1000));
      timeLeft.textContent = String(wholeSeconds);
      if (wholeSeconds) scheduled = window.setTimeout(tick, Math.ceil(remaining - (wholeSeconds - 1) * 1000));
      else if (s.options.advanceOnTimeout) finishCard(s, "expire");
    };
    tick();
  }
}

function advance(s: Session) {
  const next = s.cards[s.answers.length];
  if (!next) {
    flushJournal();
    const stats = summarise(s.answers);
    one("#result-answered").textContent = numberFormat.format(stats.answered);
    one("#result-correct").textContent = numberFormat.format(stats.outcomes.correct);
    one("#result-charts").replaceChildren(practiceCharts(stats));
    finishTouchReport(s, "completed");
    session = undefined;
    show("summary");
  } else {
    s.card = next;
    drawCard(s);
  }
}

function finishCard(s: Session, action: "submit" | "skip" | "expire") {
  if (s !== session || s.locked) return;
  s.locked = true;
  const elapsed = Math.floor(performance.now() - s.started);
  const limit = s.options.seconds * 1000;
  const automatic = action === "expire" || (s.options.advanceOnTimeout && limit > 0 && elapsed >= limit);
  const outcome = action === "skip" && !automatic ? "skipped" : submissionOutcome(s.card, s.digits, automatic);
  const timestamp = automatic ? s.startedAt + limit : Date.now();
  const result: Answer = { ...s.card, outcome, digits: outcome === "enter-incorrect" ? s.digits : "",
    elapsedMs: automatic ? limit : elapsed, timestamp, timerSeconds: s.options.seconds };
  stopTimers();
  s.answers.push(result);
  journal.history.push(result);
  queueJournalSave();
  const wait = transition(s.options, outcome, s.answers.length === s.cards.length);
  if (!wait.seconds) {
    advance(s);
    return;
  }
  flashcard.classList.add("paused");
  skip.disabled = true;
  for (const key of keypad.querySelectorAll("button")) key.disabled = true;
  if (limit) timeLeft.textContent = String(Math.max(0, Math.ceil((limit - elapsed) / 1000)));
  if (wait.reveal) answer.textContent = String(s.card.table * s.card.factor);
  hint.dataset.result = madeGoal(result) ? "on-time" : outcome;
  hint.textContent = resultLabels[outcome];
  scheduled = window.setTimeout(() => advance(s), wait.seconds * 1000);
}

function press(key: string, input?: MouseEvent) {
  const s = session;
  if (!s || s.locked) return;
  if (s.options.advanceOnTimeout && s.options.seconds && performance.now() - s.started >= s.options.seconds * 1000) {
    s.touch.activation(input, "past deadline");
    finishCard(s, "expire");
    return;
  }
  if (key === "enter") {
    if (s.digits) {
      s.touch.activation(input, "accepted");
      finishCard(s, "submit");
    }
    return;
  } else if (key === "back") s.digits = s.digits.slice(0, -1);
  else if (/^\d$/.test(key)) {
    if (s.digits.length === 3) {
      s.touch.activation(input, "answer already has three digits");
      return;
    }
    s.digits += key;
  } else return;
  s.touch.activation(input, "accepted");
  answer.textContent = s.digits;
  enterKey.disabled = !s.digits;
}

for (const key of [..."123456789", "back", "0", "enter"]) {
  const button = node("button", key === "enter" ? "Enter" : key);
  button.type = "button";
  button.dataset.key = key;
  if (key === "back") {
    button.setAttribute("aria-label", "Backspace");
    button.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-delete"/></svg>';
  }
  button.addEventListener("click", event => {
    if (!("pointerType" in event) || event.pointerType !== "touch") press(key, event);
  });
  keypad.append(button);
}
const enterKey = one<HTMLButtonElement>('[data-key="enter"]', keypad);

let keyTouch: { id: number; key: HTMLButtonElement; round: Session; card: Card } | undefined;
function keyAt({ clientX, clientY }: PointerEvent) {
  const key = document.elementFromPoint(clientX, clientY)?.closest("button[data-key]");
  return key instanceof HTMLButtonElement && keypad.contains(key) ? key : undefined;
}

document.addEventListener("pointerdown", event => {
  if (event.pointerType !== "touch") return;
  keyTouch = undefined;
  if (!event.isPrimary || !session || session.locked) return;
  const key = keyAt(event);
  if (key && !key.disabled) keyTouch = { id: event.pointerId, key, round: session, card: session.card };
}, true);
document.addEventListener("pointermove", event => {
  const touch = keyTouch;
  if (touch?.id !== event.pointerId) return;
  // Touch has implicit pointer capture, so the event target can stay on the original key.
  if (keyAt(event) !== touch.key || event.getCoalescedEvents?.().some(point => keyAt(point) !== touch.key)) {
    keyTouch = undefined;
  }
}, true);
function cancelKeyTouch(event: PointerEvent) {
  if (keyTouch?.id === event.pointerId) keyTouch = undefined;
}
document.addEventListener("pointercancel", cancelKeyTouch, true);
document.addEventListener("lostpointercapture", cancelKeyTouch, true);
document.addEventListener("pointerup", event => {
  const touch = keyTouch;
  if (touch?.id !== event.pointerId) return;
  keyTouch = undefined;
  if (session !== touch.round || session.card !== touch.card || session.locked ||
      touch.key.disabled || keyAt(event) !== touch.key) return;
  const key = touch.key.dataset.key;
  if (key !== undefined) press(key, event);
});
keypad.addEventListener("touchend", event => {
  // Some browsers emit a legacy mouse click with no pointer type after a touch.
  if (typeof PointerEvent !== "undefined" && event.cancelable) event.preventDefault();
}, { passive: false });

document.addEventListener("keydown", event => {
  if (view !== "session" || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
  if (event.key === "Enter" && event.target instanceof Element &&
      (event.target === closeError || event.target.closest(".session-nav button"))) return;
  const key = event.key === "Enter" ? "enter" : ["Backspace", "Delete"].includes(event.key) ? "back" : event.key;
  if (key === "enter" || key === "back" || /^\d$/.test(key)) {
    event.preventDefault();
    if (!event.repeat) press(key);
  }
});
document.addEventListener("contextmenu", event => event.preventDefault());
document.addEventListener("dragstart", event => event.preventDefault());
skip.addEventListener("click", () => {
  if (session) finishCard(session, "skip");
});
for (const button of document.querySelectorAll("[data-home]")) {
  button.addEventListener("click", () => {
    stopTimers();
    if (session) {
      flushJournal();
      finishTouchReport(session, "exited");
    }
    session = undefined;
    show("menu");
  });
}
form.addEventListener("submit", event => {
  event.preventDefault();
  const fields = new FormData(form);
  const options = { count: Number(fields.get("count")), seconds: Number(fields.get("seconds")),
    pauseSeconds: Number(fields.get("pauseSeconds")), advanceOnTimeout: fields.has("advanceOnTimeout"),
    mode: fields.get("mode"), tables: fields.getAll("tables").map(Number) };
  if (!validOptions(options)) {
    one("#selection-hint").textContent = "Choose a question count, timer, practice style and at least one table.";
    return;
  }
  const previous = journal.options;
  if (!hasSavedJournal || options.count !== previous.count || options.seconds !== previous.seconds ||
      options.pauseSeconds !== previous.pauseSeconds || options.advanceOnTimeout !== previous.advanceOnTimeout ||
      options.mode !== previous.mode || options.tables.length !== previous.tables.length ||
      options.tables.some((table, i) => table !== previous.tables[i])) {
    journal.options = options;
    dirty = true;
  }
  flushJournal();
  const cards = makeDeck(options, journal.history);
  const card = cards[0];
  if (!card) throw new Error("Cannot practise without a times table.");
  clearTouchReport();
  show("session");
  const next: Session = { options, cards, card, started: 0, startedAt: 0, answers: [], digits: "", locked: false,
    touch: recordTouch(() => ({ card: Math.min(cards.length, next.answers.length + (next.locked ? 0 : 1)), locked: next.locked })) };
  session = next;
  drawCard(session);
});

load();
renderDesk();
setupFullscreen();
setupBackups();
setupProgress();
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    flushJournal();
    return;
  }
  if (view === "menu") renderDesk();
  else if (view === "agenda") renderAgenda();
  else if (view === "progress") renderProgress();
  else dateHeader(new Date());
});
window.addEventListener("pagehide", flushJournal);
