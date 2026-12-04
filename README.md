# Table Club

**[Open the practice desk](https://nwilson.github.io/times-tables/)**

Table Club is a times tables flashcard game for phones, tablets and desktops. Type your answer and press **Enter** when you're ready. You can practise at your own pace or set a timer.

## Try a round

1. Pick a tile under **Quick practice** to practise one table, or choose **Start a session** to mix tables from 2 to 12.
2. Choose 15, 25 or 35 cards. **Mixed** uses table weights based on the DfE check; **Spaced repetition** shows tricky facts more often. Neither style asks a fact twice, even in reverse. A small table selection can make the round shorter.
3. Use **Backspace** to edit or **Enter** to submit. **Skip** shows the answer for five seconds and is only hidden when both the timer and **Advance on timeout** are on. Choose no pause, three seconds or six seconds between questions. A wrong submission normally shows the correct answer for five seconds instead. With **Advance on timeout** enabled, a correct answer at zero counts without pressing Enter, and wrong submissions don't reveal the answer.
4. Choose **Open agenda** on the desk for daily outcome and score charts, or **Open progress** for a colour-coded grid of the last 30 days of practice. Slower or missed facts appear more often in spaced repetition. Reversed facts such as 4 × 7 and 7 × 4 are tracked separately.
5. After a round, see how many answers you submitted and got right, plus charts for all cards in that round. You can leave a session early without losing the cards you've finished.

The desk has an **Enter fullscreen** / **Exit fullscreen** button on browsers that support it. If fullscreen needs a tap first or isn't available, you can still play.

For touch testing, find **Touch diagnostics** below the recap (or on the desk after leaving a round early). Choose **Download touch JSON** to save that round's browser events and analysis. The trace is separate from progress backups and is discarded on reload or when the next round starts.

## Where progress goes

No account is needed. This browser keeps your settings and a log of each finished question, including the outcome, when it happened, how long it took and any incorrect submission. Table Club doesn't send answers to a server. Saves and backups from the last deployed version (version 2) can be upgraded; other old formats are not supported. Clearing site data erases progress unless you've kept a backup.

To keep a copy or move to another device, open **Backups** beside the lock at the foot of the desk and choose **Export JSON**. On the other device, open **Backups**, choose the file, check its summary, then select **Replace progress**. This replaces the existing settings and history rather than merging them. Closing the window before confirming changes nothing.

Table Club saves about 30 seconds after the last answer, or sooner when you finish, exit, or leave the page. It asks the browser to protect saved progress from automatic eviction. If browser storage fills up, Table Club tries to save by dropping the oldest answers without trimming below 1,000. It reports storage issues without stopping practice. Backups use the same [compact journal format](./journal.schema.json) as browser storage and can still be exported if saving fails.

## Run locally

Use **Node.js 24 or later**. TypeScript is the only development dependency; the published page has no runtime dependencies. On a managed machine, configure npm to use your approved registry before installing.

```sh
npm ci
npm test
npm start
```

Open <http://127.0.0.1:4173>. `npm test` builds the [TypeScript source](./src/) and runs the [practice tests](./test/). After changing TypeScript, run `npm run build` (or `npm test`) and refresh the browser.

## Deploy

In the repository's **Settings → Pages**, select **GitHub Actions** as the source. The [Pages workflow](./.github/workflows/pages.yml) builds and tests every push to `main`, then publishes only the static site. No release, tag or publishing branch is needed.

See the [specification](./SPEC.md) for the exact scoring, card selection and session rules.

## Licence

Copyright (c) 2026, the contributors. Table Club is licensed under the [BSD 3-Clause Licence](./LICENSE.md) (`BSD-3-Clause`).

<details>
<summary>Licence terms</summary>

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

</details>
