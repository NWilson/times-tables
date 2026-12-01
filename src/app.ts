import { dayKey, madeGoal, makePicker, newJournal, parseJournal, replay, tables, tallyAnswer, transition, validOptions } from "./core.js";
import type { Answer, Card, Journal, Options, Outcome } from "./core.js";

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

const storageKey = "table-club.journal.v1";
let journal = newJournal();
let totals = replay(journal);
let canSave = true;

function storageWarning(message: string) {
  canSave = false;
  const notice = one("#storage-warning");
  notice.textContent = message;
  notice.hidden = false;
  one("#save-note").textContent = "Practice is not being saved";
}

function load() {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw === null) return;
    journal = parseJournal(raw);
    totals = replay(journal);
    if (raw !== JSON.stringify(journal)) save();
  } catch (error) {
    if (error instanceof SyntaxError) {
      storageWarning("Your saved journal could not be read. You can practise without overwriting it.");
    } else if (error instanceof DOMException) {
      storageWarning("Storage is unavailable. Practice will only last until you leave this page.");
    } else throw error;
  }
}

function persist(value: Journal) {
  localStorage.setItem(storageKey, JSON.stringify(value));
}

function save() {
  if (!canSave) return;
  try {
    persist(journal);
  } catch (error) {
    if (!(error instanceof DOMException)) throw error;
    storageWarning("The browser could not save your practice. New progress will only last on this page.");
  }
}

type View = "menu" | "options" | "session" | "agenda" | "summary";
let view: View = "menu";
const dateFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
const fullDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "full" });
const shortMonth = new Intl.DateTimeFormat("en-GB", { month: "short" });
const numberFormat = new Intl.NumberFormat("en-GB");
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
  one("#today-tried").textContent = numberFormat.format(totals.days[today]?.tried ?? 0);
  one("#today-success").textContent = numberFormat.format(totals.days[today]?.successes ?? 0);
  const week = one("#week");
  week.replaceChildren();
  const date = new Date(now);
  date.setDate(now.getDate() - (now.getDay() + 6) % 7);
  for (const letter of "MTWTFSS") {
    const key = dayKey(date);
    const count = totals.days[key]?.tried ?? 0;
    const day = node("div", undefined, "week-day");
    day.classList.toggle("current", key === today);
    day.classList.toggle("done", count > 0);
    day.title = `${fullDate.format(date)}: ${plural(count, "card")}`;
    day.setAttribute("role", "img");
    day.setAttribute("aria-label", day.title);
    day.append(node("span", count ? "✓" : "", "week-dot"), node("span", letter));
    week.append(day);
    date.setDate(date.getDate() + 1);
  }
}

function renderAgenda() {
  const now = new Date();
  dateHeader(now);
  const today = dayKey(now);
  const days = new Set([today, ...Object.keys(totals.days)]);
  const list = one("#agenda-list");
  list.replaceChildren();
  for (const key of [...days].sort().reverse()) {
    const date = new Date(`${key}T12:00:00`);
    const count = totals.days[key];
    const row = node("li", undefined, "panel agenda-row");
    const stamp = node("div", undefined, "day-stamp");
    stamp.setAttribute("aria-hidden", "true");
    stamp.append(node("strong", String(date.getDate())), shortMonth.format(date));
    const body = node("div");
    body.append(node("b", `${key === today ? "Today · " : ""}${fullDate.format(date)}`),
      node("p", count ? `${plural(count.tried, "card")} practised · ${plural(count.successes, "goal")} met`
        : "No cards yet. Your practice will appear here."));
    row.append(stamp, body);
    list.append(row);
  }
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
    const blob = new Blob([JSON.stringify(journal, null, 2), "\n"], { type: "application/json" });
    download.href = URL.createObjectURL(blob);
    download.download = `table-club-${dayKey(new Date())}.json`;
  }
  one("#open-backups").addEventListener("click", () => {
    reset();
    prepareDownload();
    dialog.showModal();
  });
  dialog.addEventListener("close", releaseDownload);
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
      const days = Object.values(replay(pending).days);
      const tried = days.reduce((sum, day) => sum + day.tried, 0);
      status.textContent = `Backup: ${plural(tried, "card")} practised across ${plural(days.length, "day")}. Ready to replace your progress.`;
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
    try {
      persist(pending);
    } catch (error) {
      if (!(error instanceof DOMException)) throw error;
      status.textContent = "The browser could not save this backup. Your current progress has not changed.";
      return;
    }
    journal = pending;
    totals = replay(journal);
    canSave = true;
    one("#storage-warning").hidden = true;
    one("#save-note").textContent = "Progress stays on this device";
    reset();
    prepareDownload();
    renderDesk();
    status.textContent = "Your settings and practice history have been restored.";
  });
}

function show(next: View) {
  view = next;
  one("#open-backups").hidden = next !== "menu";
  for (const section of document.querySelectorAll<HTMLElement>("[data-view]")) {
    section.hidden = section.dataset.view !== next;
  }
  if (next === "menu") renderDesk();
  if (next === "agenda") renderAgenda();
  window.scrollTo(0, 0);
  one(`[data-view="${next}"] h1`).focus({ preventScroll: true });
}

const form = one<HTMLFormElement>("#options-form");
const begin = one<HTMLButtonElement>("#begin");
const tableInputs: HTMLInputElement[] = [];

function selectionHint() {
  const count = tableInputs.filter(input => input.checked).length;
  begin.disabled = count === 0;
  one("#selection-hint").textContent = count ? `${plural(count, "table")} selected` : "Pick at least one table to begin.";
}

function openOptions(onlyTable?: number) {
  const settings = journal.options;
  one<HTMLSelectElement>('[name="count"]', form).value = String(settings.count);
  one<HTMLSelectElement>('[name="seconds"]', form).value = String(settings.seconds);
  one<HTMLSelectElement>('[name="pauseSeconds"]', form).value = String(settings.pauseSeconds);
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

type Session = {
  options: Options;
  pick: () => Card;
  card: Card;
  started: number;
  startedAt: number;
  tried: number;
  successes: number;
  locked: boolean;
  digits: string;
};
let session: Session | undefined;
let frame = 0;
let scheduled = 0;
const skip = one<HTMLButtonElement>("#skip");
const keypad = one("#keypad");
const answer = one("#answer");
const question = one("#question");
const fill = one("#timer-fill");
const hint = one("#card-hint");
const flashcard = one(".flashcard");

function stopTimers() {
  cancelAnimationFrame(frame);
  clearTimeout(scheduled);
}

function drawCard(s: Session) {
  s.digits = "";
  s.locked = false;
  flashcard.classList.remove("paused");
  answer.textContent = "";
  skip.disabled = false;
  for (const key of keypad.querySelectorAll("button")) key.disabled = false;
  enterKey.disabled = true;
  const seconds = s.options.seconds;
  one("#question-number").textContent = `Card ${s.tried + 1} of ${s.options.count}`;
  question.textContent = `${s.card.table} × ${s.card.factor} =`;
  hint.textContent = seconds ? `${seconds}s · Press Enter${s.options.advanceOnTimeout ? " before time runs out." : " when ready."}`
    : "Tap or type your answer, then press Enter.";
  one("#timer").hidden = !seconds;
  fill.style.transform = "scaleX(0)";
  question.focus({ preventScroll: true });
  s.started = performance.now();
  s.startedAt = Date.now();
  if (seconds) {
    if (s.options.advanceOnTimeout) {
      const expire = () => {
        const remaining = s.started + seconds * 1000 - performance.now();
        if (remaining > 0) scheduled = window.setTimeout(expire, Math.ceil(remaining));
        else finishCard(s, "timeout");
      };
      scheduled = window.setTimeout(expire, seconds * 1000);
    }
    const tick = () => {
      const progress = Math.min(1, (performance.now() - s.started) / (seconds * 1000));
      fill.style.transform = `scaleX(${progress})`;
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }
}

function advance(s: Session) {
  if (s.tried === s.options.count) {
    one("#result-tried").textContent = String(s.tried);
    one("#result-success").textContent = String(s.successes);
    session = undefined;
    show("summary");
  } else {
    s.card = s.pick();
    drawCard(s);
  }
}

function finishCard(s: Session, outcome: Outcome) {
  if (s !== session || s.locked) return;
  s.locked = true;
  const elapsed = Math.floor(performance.now() - s.started);
  const limit = s.options.seconds * 1000;
  if (s.options.advanceOnTimeout && limit && elapsed >= limit) outcome = "timeout";
  const timestamp = outcome === "timeout" ? s.startedAt + limit : Date.now();
  const result: Answer = { ...s.card, outcome, digits: s.digits, elapsedMs: outcome === "timeout" ? limit : elapsed,
    timestamp, localDay: dayKey(new Date(timestamp)), timerSeconds: s.options.seconds };
  stopTimers();
  s.tried++;
  if (madeGoal(result)) s.successes++;
  journal.history.push(result);
  tallyAnswer(totals, result);
  save();
  const wait = transition(s.options, outcome, s.tried === s.options.count);
  if (!wait.seconds) {
    advance(s);
    return;
  }
  flashcard.classList.add("paused");
  skip.disabled = true;
  for (const key of keypad.querySelectorAll("button")) key.disabled = true;
  if (limit) fill.style.transform = `scaleX(${Math.min(1, elapsed / limit)})`;
  if (wait.reveal) answer.textContent = String(s.card.table * s.card.factor);
  const feedback = wait.reveal ? "Here’s the correct answer." : outcome === "timeout" ? "Time’s up."
    : outcome === "enter-incorrect" ? "Not quite." : "Correct!";
  hint.textContent = `${feedback} Moving on in ${wait.seconds} seconds.`;
  scheduled = window.setTimeout(() => advance(s), wait.seconds * 1000);
}

function press(key: string) {
  const s = session;
  if (!s || s.locked) return;
  if (s.options.advanceOnTimeout && s.options.seconds && performance.now() - s.started >= s.options.seconds * 1000) {
    finishCard(s, "timeout");
    return;
  }
  if (key === "enter") {
    if (s.digits) finishCard(s, s.digits === String(s.card.table * s.card.factor) ? "enter-correct" : "enter-incorrect");
    return;
  } else if (key === "back") s.digits = s.digits.slice(0, -1);
  else if (/^\d$/.test(key) && s.digits.length < 3) s.digits += key;
  else return;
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
  button.addEventListener("click", () => press(key));
  keypad.append(button);
}
const enterKey = one<HTMLButtonElement>('[data-key="enter"]', keypad);
document.addEventListener("keydown", event => {
  if (view !== "session" || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
  if (event.key === "Enter" && event.target instanceof Element && event.target.closest(".session-nav button")) return;
  const key = event.key === "Enter" ? "enter" : ["Backspace", "Delete"].includes(event.key) ? "back" : event.key;
  if (key === "enter" || key === "back" || /^\d$/.test(key)) {
    event.preventDefault();
    if (!event.repeat) press(key);
  }
});
document.addEventListener("contextmenu", event => event.preventDefault());
document.addEventListener("dragstart", event => event.preventDefault());
skip.addEventListener("click", () => {
  if (session) finishCard(session, "skipped");
});
for (const button of document.querySelectorAll("[data-home]")) {
  button.addEventListener("click", () => {
    stopTimers();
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
  journal.options = options;
  save();
  const pick = makePicker(options, totals);
  session = { options, pick, card: pick(), started: 0, startedAt: 0, tried: 0, successes: 0, digits: "", locked: false };
  show("session");
  drawCard(session);
});

load();
renderDesk();
setupFullscreen();
setupBackups();
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (view === "menu") renderDesk();
  else if (view === "agenda") renderAgenda();
  else dateHeader(new Date());
});
