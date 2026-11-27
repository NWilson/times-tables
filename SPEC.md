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

- Choose **5, 10 or 20** questions, a **6-second, 12-second or no timer** goal, and **uniform** or **spaced repetition** practice.
- Select any combination of the **2 through 12** times tables. At least one must be checked to begin. Each selected table is the first factor; its partner ranges from **1 through 12**.
- First visit: 10 questions, no timer, spaced practice, tables 2, 5 and 10. Starting a session saves the chosen settings for next time. Returning to the desk without starting does not change them.

## Flashcards

- Show one multiplication, an answer box and a large on-screen number pad. Keyboard digits and Backspace work too. There is no Enter or Clear button.
- Advance immediately when the digits match the answer. Wrong digits stay in the box until edited; there is no penalty for correcting them. Answers need at most three digits.
- For a timed card, a bar fills along the bottom of the flashcard. Reaching the deadline does **not** disable input, reveal the answer or advance. A correct answer before the deadline meets the goal; an untimed correct answer always meets it.
- **Skip** records the card without a goal, shows its answer and locks the keypad for five seconds, then advances. **Exit to desk** works during the reveal, too.
- Count each correct answer or skip immediately, exactly once. Exiting retains finished cards but does not count an unfinished card. After the last card, show a simple session recap with options to practise again or return to the desk.
- On phones, the question and entire keypad fit together without scrolling during practice. The keypad sits below the card in portrait and beside it on short landscape screens. Table tiles and navigation controls have tap targets of at least 44 × 44 CSS pixels.

## Journal and selection

- The journal uses browser `localStorage` on this device and origin. It stores settings and aggregate tried/successful counts per ordered multiplication and per local calendar date, not names or individual keystrokes. Clearing site data clears progress. If storage is unavailable or unreadable, explain the issue and allow practice in memory without overwriting an unreadable journal.
- **Backups** is tucked beside the lock in the desk footer. Export downloads the current versioned journal as JSON, including settings, per-card scores and daily totals. Restore reads the file locally, validates it and previews its practice count. Only **Replace progress** overwrites the journal; cancelling, choosing an invalid file or failing to save leaves current progress intact.
- **Uniform:** draw without replacement until the selected deck is exhausted, then reshuffle.
- **Spaced repetition:** draw with a higher weight for cards with a higher historical miss rate. One imagined success and miss smooth small samples; a positive base weight keeps mastered cards in rotation. Skips and late answers count as misses. Neither practice style repeats the immediately preceding card.

## Run, test and deploy

- On a fresh checkout, use Node 24 or later, run `npm ci` and then `npm test` to compile the browser modules into `dist` and run the tests. On a managed machine, configure npm to use the approved Microsoft proxy before installing; the local `.npmrc` is deliberately not committed.
- Run `npm start` and open <http://127.0.0.1:4173> to practise locally. After editing TypeScript, run `npm run build` or `npm test` to refresh the compiled site.
- On GitHub, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions** before the first push. The [Pages workflow](.github/workflows/pages.yml) runs only on pushes to `main`. It installs locked dependencies from public npm on the hosted runner, builds and tests, then deploys the HTML, CSS, assets, compiled browser modules and BSD licence notice. No publishing branch, release or tag is needed. Relative URLs support repository subpaths.
