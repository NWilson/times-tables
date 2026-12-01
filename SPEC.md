# Table Club

A single-page times tables practice desk. The child can practise without an account, a network connection to a service, or a time limit. There are no ads, analytics, external fonts or runtime dependencies.

## Language and dates

Use British English (`en-GB`) for the page language, interface and documentation: for example, *practice* is the noun and *practise* the verb. Display dates in UK order, such as **27 November 2026**, using the device's local calendar day. Weeks begin on Monday. JSON keys and backup filenames use sortable ISO dates (`YYYY-MM-DD`), independent of the display locale.

## The desk

- Start a session to choose how to practise. The table shelf is a shortcut to the same setup screen with just one table selected.
- Today's practice shows cards practised, goals met and practice days in the current Monday–Sunday week.
- Open the agenda to see today (even before practising) and all previously practised local dates, newest first. Close it with the corner **×**.
- On mobile and desktop, request page fullscreen on arrival with browser navigation hidden. If the browser requires a user gesture, retry on the first tap or click on the desk. **Enter fullscreen** and **Exit fullscreen** on the desk reflect the browser's actual state, including after Escape. Leaving fullscreen does not interrupt practice or trigger another automatic request.
- Setup, the agenda, a running session and the recap each have a direct control to return to the desk. Fullscreen is optional: browsers that block it or lack page fullscreen support can still run the entire practice flow.

## Session setup

- Choose **5, 10 or 20** questions, a **6-second, 12-second or no timer** goal, a **0-, 3- or 6-second pause** between questions, and **uniform** or **spaced repetition** practice. **Advance on timeout** is an independent checkbox.
- Select any combination of the **2 through 12** times tables. At least one must be checked to begin. Each selected table is the first factor; its partner ranges from **1 through 12**.
- First visit: 10 questions, no timer, no pause, advance on timeout off, spaced practice, tables 2, 5 and 10. Starting a session saves the chosen settings for next time. Returning to the desk without starting does not change them.

## Flashcards

- Typing edits the answer, even when the digits already match. **Enter** submits up to three digits and finishes the card, correct or incorrect. Empty Enter does nothing. The bottom row is **Backspace · 0 · Enter**. Keyboard digits, Backspace/Delete and Enter also work. Focus moves to the new question, not a keypad button.
- For a timed card, a bar fills along the bottom. By default, you can still submit after time runs out. A correct **submission** strictly before the deadline meets the goal; an untimed correct submission always meets it. With **Advance on timeout** ticked, the deadline finishes the question as a timeout, even if the correct digits were typed but not submitted.
- **Skip** always reveals the correct answer for **five seconds**, regardless of the timer or pause setting. An incorrect Enter uses that same five-second reveal unless **Advance on timeout** is ticked; in that mode an incorrect Enter or automatic timeout never reveals the answer. With no timer there is no deadline, but the checkbox still controls error reveals.
- A reveal replaces the between-question pause; the two waits never stack. Otherwise apply the selected pause only if another question follows. During a pause or reveal the question and controls are greyed out, the timer stops and answer input and Skip are locked. **Exit to desk** remains available. The final reveal, if any, finishes before the recap.
- Record each completed question exactly once, before waiting. Exiting retains finished cards but does not count an unfinished card. Page text, including controls, is not selectable; suppress context menus, dragging and touch callouts without blocking ordinary taps or scrolling.
- On phones, the question and entire keypad fit together without scrolling during practice. The keypad sits below the card in portrait and beside it on short landscape screens. Table tiles and navigation controls have tap targets of at least 44 × 44 CSS pixels.

## Journal and selection

- The version 2 JSON journal stores settings and an ordered `history` array in this browser's `localStorage`. Each finished question appends its two factors (`table`, `factor`), final input (`digits`, possibly empty on skip/timeout), `outcome` (`skipped`, `enter-correct`, `enter-incorrect` or `timeout`), `elapsedMs` from question display to completion, and `timestamp` in Unix epoch **milliseconds**. `timerSeconds` and the original `localDay` let replay reproduce goals and agenda dates after a change of settings or time zone. An automatic timeout is dated at its deadline. Pauses and reveals do not add to answer time.
- Derive the agenda and per-card statistics solely by replaying the log. On load or restore, keep valid version 1 settings, ignore old aggregate fields and start with an empty log. For version 2, retain the recorded answers but discard any legacy totals. Update local storage on load so discarded totals do not reappear in backups.
- **Backups** is tucked beside the lock in the desk footer. Export downloads the journal including the full recorded history. Restore reads the file locally, validates it and previews its practice count. Only **Replace progress** overwrites the journal; cancelling, choosing an invalid file or failing to save leaves current progress intact. Clearing site data removes saved progress. If storage is unavailable or full, show a warning and keep the in-memory journal available for export.
- **Uniform:** draw without replacement until the selected deck is exhausted, then reshuffle.
- **Spaced repetition:** draw with a higher weight for cards with a higher historical miss rate. One imagined success and miss smooth small samples; a positive base weight keeps mastered cards in rotation. Skips, incorrect submissions, automatic timeouts and late correct answers all count as misses. Neither practice style repeats the immediately preceding card.

## Run, test and deploy

- On a fresh checkout, use Node 24 or later, run `npm ci` and then `npm test` to compile the browser modules into `dist` and run the tests. On a managed machine, configure npm to use the approved Microsoft proxy before installing; the local `.npmrc` is deliberately not committed.
- Run `npm start` and open <http://127.0.0.1:4173> to practise locally. After editing TypeScript, run `npm run build` or `npm test` to refresh the compiled site.
- On GitHub, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions** before the first push. The [Pages workflow](.github/workflows/pages.yml) runs only on pushes to `main`. It installs locked dependencies from public npm on the hosted runner, builds and tests, then deploys the HTML, CSS, assets, compiled browser modules and BSD licence notice. No publishing branch, release or tag is needed. Relative URLs support repository subpaths.
