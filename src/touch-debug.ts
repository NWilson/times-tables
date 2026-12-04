const eventTypes = [
  "pointerdown", "pointermove", "pointerup", "pointercancel",
  "touchstart", "touchmove", "touchend", "touchcancel", "click", "contextmenu",
] as const;
type EventType = (typeof eventTypes)[number];
type Stream = "pointer" | "touch";
type Point = { x: number; y: number };
export type TouchSample = Point & {
  type: EventType;
  ms: number;
  eventTimeStamp: number;
  card: number;
  locked: boolean;
  trusted: boolean;
  target: string;
  hit?: string | undefined;
  disabled?: boolean;
  id?: number | undefined;
  pointerType?: string | undefined;
  primary?: boolean | undefined;
  buttons?: number;
  width?: number | undefined;
  height?: number | undefined;
  pressure?: number | undefined;
  force?: number;
  touches?: number;
  detail?: number;
  accepted?: boolean;
  ignored?: "past deadline" | "answer already has three digits";
};

const limits = { samples: 30_000, pairMs: 100, clickMs: 500, distancePx: 32, repeatMs: 700 };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const isKey = (target: string) => target.startsWith("key:");
function groupCounts(labels: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const label of labels) counts[label] = (counts[label] ?? 0) + 1;
  return counts;
}

type Contact = { first: TouchSample; last: TouchSample; ended: boolean };
type Attempt = { indices: number[]; pointer?: Contact; touch?: Contact; click?: TouchSample };

function stats(values: number[]) {
  if (!values.length) return undefined;
  return {
    count: values.length,
    min: Math.min(...values),
    max: Math.max(...values),
    mean: values.reduce((total, value) => total + value, 0) / values.length,
  };
}

export function analyseTouch(events: readonly TouchSample[]) {
  const attempts: Attempt[] = [];
  const active = new Map<string, Attempt>();
  const pending: Attempt[] = [];
  const released = new Map<Attempt, TouchSample>();
  const create = (): Attempt => {
    const attempt = { indices: [] };
    attempts.push(attempt);
    return attempt;
  };

  for (const [index, event] of events.entries()) {
    const { type, ms } = event;
    for (const [attempt, end] of released) {
      if (ms - end.ms > limits.clickMs) released.delete(attempt);
    }

    if (type === "click" || type === "contextmenu") {
      // Keyboard/assistive clicks have no contact to associate. For legacy touch clicks,
      // use the release coordinates; when present, an ID rules out other pointers.
      const byPosition = (point: TouchSample) => distance(point, event) <= limits.distancePx;
      let matched: Attempt | undefined;
      if (type === "contextmenu") {
        matched = [...new Set(active.values())].reverse().find(a => byPosition(events[a.indices.at(-1)!]!));
      } else if (event.detail !== 0 || event.pointerType) {
        const candidates = [...released].reverse().filter(([a]) =>
          (!event.pointerType || event.pointerType === (a.pointer?.first.pointerType ?? (a.touch ? "touch" : undefined))) &&
          (event.id === undefined || !a.pointer || event.id === a.pointer.first.id));
        matched = (candidates.find(([a]) => event.id !== undefined && event.id === a.pointer?.first.id) ??
          candidates.find(([, end]) => byPosition(end)))?.[0];
      }
      const attempt = matched ?? create();
      attempt.indices.push(index);
      if (type === "click") {
        attempt.click = event;
        released.delete(attempt);
      }
      continue;
    }

    const stream: Stream = type.startsWith("touch") ? "touch" : "pointer";
    const other: Stream = stream === "touch" ? "pointer" : "touch";
    const identity = `${stream}:${event.id}`;
    const start = type === "pointerdown" || type === "touchstart";
    const end = type === "pointerup" || type === "touchend" || type.endsWith("cancel");
    let attempt = start ? undefined : active.get(identity);
    if (!attempt) {
      while (pending.length && ms - events[pending[0]!.indices[0]!]!.ms > limits.pairMs) pending.shift();
      // Pair the two APIs by nearby start positions, never by their unrelated IDs.
      if (start && (stream === "touch" || event.pointerType === "touch")) {
        let closest = limits.distancePx;
        for (const candidate of pending) {
          const contact = candidate[other];
          if (candidate[stream] || !contact || contact.ended || contact.first.card !== event.card) continue;
          const gap = distance(event, contact.first);
          if (gap <= closest) {
            closest = gap;
            attempt = candidate;
          }
        }
      }
      if (!attempt) {
        attempt = create();
        if (start && (stream === "touch" || event.pointerType === "touch")) pending.push(attempt);
      }
      attempt[stream] = { first: event, last: event, ended: false };
      active.set(identity, attempt);
    }
    attempt.indices.push(index);
    const contact = attempt[stream]!;
    contact.last = event;
    if (end) {
      contact.ended = true;
      active.delete(identity);
      if (!type.endsWith("cancel") && !attempt.click) released.set(attempt, event);
    }
  }

  const gestures = attempts.map(({ indices, pointer, touch, click }) => {
    const samples = indices.map(i => events[i]!);
    const first = samples[0]!;
    const last = samples.at(-1)!;
    const startTarget = first.hit ?? first.target;
    const contacts = [pointer, touch].filter(contact => contact !== undefined);
    const releaseTargets = contacts.filter(c => c.ended && !c.last.type.endsWith("cancel"))
      .map(c => c.last.hit ?? c.last.target);
    const input = pointer?.first.pointerType || (touch ? "touch" : click?.pointerType) || "unknown/non-pointing";
    const signals = [touch && "touch", pointer && "pointer", click && "click"].filter(Boolean).join(" + ") || "context menu only";
    const activated = pointer?.last.accepted || click?.accepted;
    const outcome = activated ? "key activated" : click ? isKey(click.target) ? "key clicked but not activated"
      : "click outside keypad keys" : "no click";
    const flags: string[] = [];
    if (startTarget === "keypad gap") flags.push("started in keypad gap");
    else if (!isKey(startTarget)) flags.push("started outside keypad keys");
    if (samples.some(e => e.disabled || e.locked && isKey(e.hit ?? e.target))) flags.push("disabled or paused key");
    if (samples.some(e => e.type === "pointercancel")) flags.push("pointer cancelled");
    if (samples.some(e => e.type === "touchcancel")) flags.push("touch cancelled");
    if (samples.some(e => e.type === "contextmenu")) flags.push("context menu event");
    if (samples.some(e => (e.touches ?? 0) > 1 || e.type === "pointerdown" && e.primary === false) && input === "touch") {
      flags.push("multiple contacts");
    }
    if (samples.some(e => e.card !== first.card)) flags.push("card changed during contact");
    if (isKey(startTarget) && releaseTargets.some(target => target !== startTarget)) flags.push("released off starting key");
    if (isKey(startTarget) && click && click.target !== startTarget) flags.push("click targeted elsewhere");
    if (click && isKey(click.target) && !isKey(startTarget) && contacts.length) flags.push("browser targeted a nearby key");
    const ignored = pointer?.last.ignored ?? click?.ignored;
    if (ignored) flags.push(ignored);
    if (contacts.some(c => c.first.type !== "pointerdown" && c.first.type !== "touchstart")) flags.push("no contact start observed");
    if (contacts.some(c => !c.ended)) flags.push("no release or cancellation observed");
    if (!activated && !click && isKey(startTarget) && releaseTargets.includes(startTarget) && !flags.length) {
      flags.push("released on key with no click");
    }
    return {
      indices, card: first.card, startMs: first.ms, durationMs: last.ms - first.ms, startTarget, input, signals, outcome, flags,
      clickTarget: click?.target,
      displacementPx: samples.reduce((max, e) => {
        const contact = e.type.startsWith("pointer") ? pointer : e.type.startsWith("touch") ? touch : undefined;
        return contact && !e.type.endsWith("cancel") ? Math.max(max, distance(e, contact.first)) : max;
      }, 0),
      pressure: stats(samples.flatMap(e => e.pressure !== undefined && (e.type === "pointerdown" || e.type === "pointermove") ? [e.pressure] : [])),
      force: stats(samples.flatMap(e => e.force !== undefined && (e.type === "touchstart" || e.type === "touchmove") ? [e.force] : [])),
    };
  });
  const runs: { target: string; card: number; startMs: number; endMs: number; gestures: number[]; withoutActivation: number }[] = [];
  for (const [index, gesture] of gestures.entries()) {
    let run = runs.at(-1);
    if (!run || run.target !== gesture.startTarget || run.card !== gesture.card || gesture.startMs - run.endMs > limits.repeatMs) {
      run = { target: gesture.startTarget, card: gesture.card, startMs: gesture.startMs, endMs: gesture.startMs,
        gestures: [], withoutActivation: 0 };
      runs.push(run);
    }
    run.gestures.push(index);
    run.endMs = Math.max(run.endMs, gesture.startMs + gesture.durationMs);
    if (gesture.outcome !== "key activated") run.withoutActivation++;
  }
  return {
    eventCounts: groupCounts(events.map(event => event.type)),
    classes: groupCounts(gestures.map(g => `${g.signals}: ${g.outcome}`)),
    flags: groupCounts(gestures.filter(g => g.outcome !== "key activated").flatMap(g => g.flags)),
    gestures, runs,
  };
}

function targetName(target: EventTarget | null): string {
  if (!(target instanceof Element)) return "outside";
  const key = target.closest<HTMLElement>("[data-key]")?.dataset.key;
  if (key !== undefined) return `key:${key}`;
  if (target.closest("#keypad")) return "keypad gap";
  if (target.closest("#skip")) return "skip";
  if (target.closest("[data-view=session] [data-home]")) return "exit";
  if (target.closest(".flashcard")) return "flashcard";
  return target.closest(".session") ? "session background" : "outside";
}

function viewport() {
  const visual = window.visualViewport;
  return { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio,
    visualWidth: visual?.width, visualHeight: visual?.height, scale: visual?.scale,
    fullscreen: Boolean(document.fullscreenElement) };
}

export function recordTouch(readState: () => { card: number; locked: boolean }) {
  const controller = new AbortController();
  const started = performance.now();
  const environment = { userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, viewport: viewport() };
  const events: TouchSample[] = [];
  const activationSamples = new WeakMap<Event, TouchSample>();
  let dropped = 0;
  const listen = { capture: true, passive: true, signal: controller.signal };

  for (const type of eventTypes) {
    document.addEventListener(type, event => {
      const pointer = typeof PointerEvent !== "undefined" && event instanceof PointerEvent ? event : undefined;
      if (type === "pointermove" && pointer?.pointerType !== "touch" && !pointer?.buttons) return;
      const common = { type, ms: performance.now() - started, eventTimeStamp: event.timeStamp,
        ...readState(), trusted: event.isTrusted };
      function record(target: EventTarget | null, x: number, y: number, extra: Partial<TouchSample>) {
        if (events.length >= limits.samples) {
          dropped++;
          return;
        }
        const hit = type.endsWith("move") || type.endsWith("cancel") || type === "click" && extra.detail === 0
          ? null : document.elementFromPoint(x, y);
        const sample = { ...common, ...extra, x, y, target: targetName(target),
          hit: hit ? targetName(hit) : undefined,
          disabled: Boolean((hit instanceof Element && hit.closest("button:disabled")) ||
            (target instanceof Element && target.closest("button:disabled"))) };
        events.push(sample);
        if (type === "click" || type === "pointerup") activationSamples.set(event, sample);
      }
      if ("changedTouches" in event) {
        for (const touch of Array.from(event.changedTouches)) {
          record(touch.target, touch.clientX, touch.clientY, { id: touch.identifier, force: touch.force,
            width: Number.isFinite(touch.radiusX) ? touch.radiusX * 2 : undefined,
            height: Number.isFinite(touch.radiusY) ? touch.radiusY * 2 : undefined, touches: event.touches.length });
        }
      } else if (event instanceof MouseEvent) {
        record(event.target, event.clientX, event.clientY, { detail: event.detail, buttons: event.buttons,
          id: pointer && pointer.pointerId >= 0 ? pointer.pointerId : undefined, pointerType: pointer?.pointerType || undefined,
          primary: pointer?.isPrimary, width: pointer?.width, height: pointer?.height, pressure: pointer?.pressure });
      }
    }, listen);
  }

  return {
    activation(event: MouseEvent | undefined, result: "accepted" | NonNullable<TouchSample["ignored"]>) {
      const sample = event && activationSamples.get(event);
      if (!sample) return;
      if (result === "accepted") sample.accepted = true;
      else sample.ignored = result;
    },
    finish(end: "completed" | "exited") {
      controller.abort();
      return { version: 1, end, durationMs: performance.now() - started, environment, finalViewport: viewport(),
        limits, dropped, analysis: analyseTouch(events), events };
    },
  };
}

type Report = ReturnType<ReturnType<typeof recordTouch>["finish"]>;
export function touchReportText(report: Report): string {
  const { events, dropped, analysis } = report;
  const { gestures, classes, flags, runs, eventCounts } = analysis;
  const noKey = gestures.filter(g => g.outcome !== "key activated");
  const ms = (value: number) => value.toFixed(0);
  const counts = (entries: Record<string, number>) => Object.entries(entries).map(([label, count]) => `${count}  ${label}`);
  const measure = (label: string, value: ReturnType<typeof stats>) => value
    ? `${label} min/max/mean ${[value.min, value.max, value.mean].map(n => n.toFixed(3)).join("/")} (n=${value.count})`
    : `${label} unavailable`;
  return [
    `${events.length} samples · ${gestures.length} observed gestures · ${report.end}`,
    `${gestures.length - noKey.length} keypad activations · ${noKey.length} without keypad activation (includes other controls)`,
    ...(dropped ? [`Capture limit reached: ${dropped} samples dropped. Later gestures may be incomplete.`] : []),
    "Touches with no browser events cannot appear here. Grouping and causes are estimates.",
    "Pressure and force are browser readings, not capacitance. Zero or constant readings may be defaults.",
    "", "Event counts (touch sample per changed contact)", ...counts(eventCounts),
    "", "Gesture classes", ...(gestures.length ? counts(classes) : ["No pointing events observed."]),
    ...(gestures.some(g => g.flags.includes("browser targeted a nearby key"))
      ? ["Some contacts outside a key still clicked a key through the browser's own targeting."] : []),
    "", "Clues in gestures without keypad activation", ...(Object.keys(flags).length ? counts(flags) : ["None observed."]),
    "", "Repeated contacts in the same area (within 700 ms)",
    ...runs.filter(r => r.gestures.length > 1 && r.withoutActivation > 0).slice(0, 20)
      .map(r => `Card ${r.card}, ${r.target}: ${r.withoutActivation}/${r.gestures.length} without activation`),
    "", "Gesture details without keypad activation (first 60; all in JSON)",
    ...noKey.slice(0, 60).map(g => [
      `+${ms(g.startMs)} ms · card ${g.card} · ${g.startTarget} · ${g.input}`,
      `${g.signals} → ${g.outcome}${g.clickTarget ? ` (${g.clickTarget})` : ""}`,
      `${ms(g.durationMs)} ms · drift ${ms(g.displacementPx)} px${g.flags.length ? ` · ${g.flags.join(", ")}` : ""}`,
      `${measure("Pressure", g.pressure)}; ${measure("force", g.force)}`,
    ].join("\n")),
  ].join("\n");
}
