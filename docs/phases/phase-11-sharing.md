# Phase 11: Sharing

**Goal:** users decide who sees a board, and opening a stranger's board is safe.

**Depends on:** 10. **Skills:** security, ux-accessibility, cost, qa.

## Build

1. **Three states.** Private (default), anyone with the link, public. Show the state in the top bar and the dashboard.
2. **Publishing** makes a snapshot: board, scene and picture. Later edits stay private until "Update shared version".
3. **Share page** `/s/:id` opens with the snapshot at once, without Python. Visitors can pan, zoom and orbit. Parameters and Run start Python in the sandbox after a click.
4. **Links** use at least 128 random bits, can be turned off and can be replaced.
5. **Copy to my boards**, with a note of the source.
6. **Embed** page for websites and course pages, with a copy button for the code. Only this page may be framed.
7. **Preview data** for messengers and search: title, text and picture. Link-only boards are not indexed.
8. **Gallery** of public boards that were approved, with subject and search by title. No likes, no comments.
9. **Reports** and a small administration page: approve, hide, block an account, turn off all public pages. The administrator is a list of uids in the Worker's settings.
10. Warn before publishing when a board contains imported data, or text that looks like an API key.
11. Cached answers for public snapshots. Turning off a link takes effect within one minute.

## Not in this phase

Sharing with named people, comments and editing together.

## Done when

- [ ] A set of hostile boards does no harm on the share page, the embed page and the gallery: script in titles and formulas, endless loops, huge scenes, network calls, attempts to reach the app's storage.
- [ ] A private board, a disabled link and an unknown id give the same answer.
- [ ] The share page shows the picture in under 1.5 seconds on simulated fast 4G and does not load Python before a click.
- [ ] After a link is turned off, the board is gone within one minute, including its picture.
- [ ] The embed works inside a page on another origin.
- [ ] `/security-review` was run on this phase, and real findings are fixed.
