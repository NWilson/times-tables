# Working on Table Club

Act as a diligent, pragmatic engineer making a child's practice tool: stay true to the original vision, keep the interface calm, use plain British English, and test what you change.

- Read [SPEC.md](SPEC.md) before changing behaviour. Use it to guide implementation and review, and update it alongside intentional changes. Keep user-facing behaviour, scoring and retained data in the spec; keep engineering rules here and setup commands in [README.md](README.md).
- Keep this a static, local-first TypeScript app with no runtime dependencies, external fonts, accounts, analytics or remote storage. Prefer browser APIs and existing helpers over new packages. Use the approved Microsoft Azure DevOps npm proxy on managed machines; the GitHub-hosted CI runner may use public npm. Never commit local registry credentials.
- Keep changes focused and type-safe. Make storage failures visible and keep [journal.schema.json](journal.schema.json) and format tests in sync. Only the last deployed format (version 2) has an upgrade reader; do not retain readers for other discarded development formats. Freeze the format when the app goes live. Never persist derived practice statistics.
- Run `npm test` (Node 24+) and verify UI changes in a browser at relevant phone, tablet and desktop sizes. In particular, check that the question, navigation and keypad all fit without scrolling in standard phone portrait and landscape.
- Deploy static files from `main` via the single GitHub Actions Pages workflow; no publishing branch, release or tag is required.
