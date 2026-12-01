# Table Club

A single-page times tables practice desk. The child can practise without an account, a network connection to a service, or a time limit. There are no ads or analytics.

## Language and dates

Use British English (`en-GB`): for example, *practice* is the noun and *practise* the verb. Display dates in UK order, such as **27 November 2026**, using the device's local calendar day. Weeks begin on Monday. Backup filenames use sortable ISO dates (`YYYY-MM-DD`).

## The desk

- **Start a session** opens **Session setup**. The **Quick practice** tiles open the same screen with just one table selected.
- Keep headings, instructions and feedback that help with practice or navigation. **Ready, set, multiply!** is the only slogan.
- Today's practice shows cards practised, goals met and practice days in the current Monday–Sunday week. Each practised day shows a tick, the unweighted mean of its individual answer scores in seconds (rounded for display), and that mean's colour band.
- **Open agenda** shows today (even before practising) and all previously practised local dates, newest first. Each day has two small histograms: one for outcomes and one for the answer score bands.
- **Open progress**, beside **Open agenda**, shows an 11 × 11 grid of recent fact scores. Rows are the first factor and columns are the second, both **2–12**. Reversed pairs are scored separately. Cells show a colour and a matching band number, or grey with a dash if there is no recent data. Close either view with the corner **×**.
- On mobile and desktop, request page fullscreen on arrival with browser navigation hidden. If the browser requires a user gesture, retry on the first tap or click on the desk. **Enter fullscreen** and **Exit fullscreen** on the desk reflect the browser's actual state, including after Escape. Leaving fullscreen does not interrupt practice or trigger another automatic request.
- Setup, the agenda, progress, a running session and the recap each have a direct control to return to the desk. Fullscreen is optional: browsers that block it or lack page fullscreen support can still run the entire practice flow.
- Allow one-finger panning, but disable pinch and double-tap zoom within the page. Browser and system accessibility overrides may still allow zoom.

## Session setup

- Choose **15, 25 or 35** questions, a **6-second, 12-second or no timer** goal, a **0-, 3- or 6-second pause** between questions, and **Mixed** or **Spaced repetition** practice. **Advance on timeout** is an independent checkbox.
- Select any combination of the **2 through 12** times tables. At least one must be checked to begin. Each selected table is the first factor; its partner also ranges from **2 through 12**. If the selection cannot fill the requested round without repeating a fact in either order, use a shorter round (for example, 11 questions for one table) and show its length in the selection status. That status has a reserved single line and truncates if necessary, so controls stay in place.
- First visit: 15 questions, no timer, no pause, advance on timeout off, spaced practice, tables 2, 5 and 10. Starting a session saves the requested settings for next time, even if the round is shorter. Returning to the desk without starting does not change them.

## Flashcards

- Typing edits the answer, even when the digits already match. **Enter** submits up to three digits and finishes the card, correct or incorrect. Empty Enter does nothing. The bottom row is **Backspace · 0 · Enter**. Keyboard digits, Backspace/Delete and Enter also work. Focus moves to the new question, not a keypad button.
- Show the equation directly on the page background, with the answer box immediately to the right of the equals sign. Keep **Time left** at the top right of the question area, apart from the equation. When timed cards advance automatically, don't show an instruction to submit early.
- For a timed card, **Time left** counts down in whole seconds to zero. By default, you can still submit after time runs out. A correct Enter before the deadline meets the goal; an untimed correct Enter always meets it. With **Advance on timeout** ticked, a correct answer on screen at zero is automatically submitted and meets the goal; a blank or wrong answer is recorded as a timeout, not an incorrect Enter.
- **Skip** always reveals the correct answer for **five seconds**, regardless of the timer or pause setting. An incorrect Enter uses that same five-second reveal unless **Advance on timeout** is ticked; in that mode an incorrect Enter or automatic timeout never reveals the answer. With no timer there is no deadline, but the checkbox still controls error reveals.
- A reveal replaces the between-question pause; the two waits never stack. Otherwise apply the selected pause only if another question follows. During a pause or reveal the question, frozen timer and locked controls are faint. **Exit to desk** remains available. The result stays clear: green **Correct** if the goal was met (including correct automatic submissions), black **Correct** for a late correct Enter, red **Incorrect** for a wrong Enter, red **Out of time** for a timeout, or neutral **Skipped**. The final reveal, if any, finishes before the recap.
- Record each completed question exactly once, before waiting. Exiting retains finished cards but does not count an unfinished card. Page text, including controls, is not selectable; suppress context menus, dragging and touch callouts without blocking ordinary taps or scrolling.
- The recap shows **Answered** (Enter submissions and correct automatic submissions) and **Correct** (including late correct Enter submissions). Below are the outcome and score-band histograms for this session only, including skipped and timed-out cards.
- On phones, the question and entire keypad fit together without scrolling during practice. The keypad sits below the card in portrait and beside it on short landscape screens. Table tiles and navigation controls have tap targets of at least 44 × 44 CSS pixels.

## Temporary touch diagnostics

- While practising, passively capture Pointer Events, Touch Events, clicks and context-menu events. Native clicks and keyboard input remain the only ways to activate the keypad; the recorder never synthesises a tap or cancels an event.
- At completion, show the report below the recap; on early exit, show it on the desk. Group events into gestures and repeated contacts in the same area. The report distinguishes clicks from accepted keypad actions and flags signs such as cancellation, keypad gaps, drift off a key and disabled keys. Pressure and force summaries describe contact, not release zeroes.
- **Download touch JSON** exports the raw samples, the browser and viewport context, and the analysis. Keep the report in memory only, separate from progress backups, and clear it on reload or the next session. Limit capture to 30,000 samples and report any dropped samples. Gesture associations are estimates; touches the browser never reports are not measurable.

## Journal and selection

- The [version 4 JSON journal](journal.schema.json) stores settings and an ordered answer log (`h`) on this device, not derived statistics. Each entry is a comma-separated string: `F1,F2,To,O,E,Te,W`. The fields are the two decimal factors, configured timer in seconds (`-` for no timer), outcome (`c` correct Enter, `i` incorrect Enter, `a` correct at the deadline, `s` skipped, `t` timed out without a correct answer), exact entered digits for `i` only (`-` otherwise), elapsed milliseconds, and Unix timestamp in milliseconds. Automatic outcomes are dated at the deadline. Pauses and reveals do not add to answer time.
- Agenda dates use the timestamp in the device's current time zone, so a change of time zone can move an answer to a different day.
- If no version 4 journal exists, upgrade the last deployed version 2 save from `table-club.journal.v1`. Keep its settings and ordered answers, discard stored local dates and non-incorrect input, and remove the old copy only after saving the upgrade. Backups from that version can also be restored. Other old formats are not supported.
- When loading a save or restoring a backup, replace the former Uniform selection with Mixed and discard answers with 1 as either factor. Those answers do not count towards any statistics and are not written again.
- Saved question counts are positive integers; saved timers and pauses are nonnegative integers. If a saved value is not offered in setup, show the default for that setting and only save the replacement when practice starts. Historical timers are kept regardless of the current menu.
- Each finished card is kept in memory immediately. Save about 30 seconds after the last finished card, restarting the timer on each new result. Save pending results sooner when the round finishes, the player exits to the desk, or the page goes into the background or is left.
- After the first successful write on a page load, check whether the browser protects the site's storage from automatic eviction, and request protection if needed. This does not delay practice or increase the storage quota. If protection is declined or unavailable, report it and suggest a backup. Saving still works, and the page does not ask again until reloaded.
- If a save runs out of storage, retry after dropping the oldest 10% of the remaining entries by timestamp (journal order breaks ties), rounded up and limited to retaining at least 1,000 entries. Keep the trimmed log only if a retry succeeds, and say how many entries were removed. If a write still fails, keep the previous saved journal intact and the full in-memory journal available for export and the next save attempt. The recap still includes all cards from the session. If the existing journal cannot be read at startup, do not overwrite it automatically.
- Report storage issues in one fixed bubble that does not move the keypad. A new report replaces the previous one and restarts the eight-second dismissal timer. The bubble also has a close button. The footer distinguishes an unprotected save from progress that has not been saved.
- **Backups** is tucked beside the lock in the desk footer. Export downloads the retained journal. Restore reads the file locally, validates it and previews its practice count. Only **Replace progress** overwrites the journal. Under storage pressure, restore may keep only the newest entries and reports that reduction. Cancelling, choosing an invalid file or failing to save leaves current progress intact. Clearing site data removes saved progress.
- Generate the complete round when practice begins. After drawing a fact, remove both orientations from the pool. Stay within the selected first factors and do not repeat or reshuffle within the round.
- **Mixed:** give tables 2–12 weights `1, 2, 2, 2, 3, 3, 3, 3, 1, 2, 3`, the midpoints of the [DfE assessment framework](https://www.gov.uk/government/publications/multiplication-tables-check-assessment-framework) ranges. Normalise across selected tables with remaining facts, then pick uniformly from that table's remaining facts. These weights are not per-round quotas.
- **Spaced repetition:** use the same recent fact score as the progress grid. Use 15 seconds for a fact with no recent data and draw with weight `1 + 8 × (score / 30 seconds)²`, so slower or missed facts appear more often but fast facts stay in rotation. New answers affect later rounds, not the current deck.

## Progress scoring

- Score each correct submission by its elapsed time, capped at 30 seconds regardless of the timer or whether the goal was met. An incorrect submission, skip or automatic timeout scores 30 seconds. Lower is better.
- A fact's recent score uses entries with timestamps from the last 30 × 24 hours, inclusive, excluding future timestamps. Weight the newest entry by 1, the next newest by 0.8, the next by 0.8², and so on. Sort by timestamp (journal order breaks ties), then divide by the sum of weights; time gaps within the window do not affect the weights.
- Score bands are forest green (under 4 seconds), pale green (4 to under 6), yellow (6 to under 10), orange (10 to under 15) and red (15 or more). The desk's weekday dots use the simple daily mean, the grid uses the weighted fact score, and the score-band histograms count individual answer scores. No derived scores are saved.
- Outcome histograms show **Correct** in green, **Incorrect** in red (including automatic timeouts), and **Skipped** in purple. The journal still distinguishes all four outcomes. Agenda charts use all retained entries for that local day, not just entries in the fact scoring window.
