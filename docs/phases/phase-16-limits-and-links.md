# Phase 16: Limits, links and storage

**Goal:** nobody can fill the free storage, a shared link shows the board wherever that is possible, and the administrator sees at once how much room is left.

**Depends on:** 15. **Skills:** cost, security, ux-accessibility, qa.
**Wishes:** 3, 5, 6 and 9 in [feedback.md](../feedback.md).

It comes first because it brings the read-only board, which every later phase has to respect.

## Build

1. **Guests have 2 boards.** The app asks before a third one is made: sign in, delete one, or save one as a file. It must never happen after somebody has worked on a board. This covers every way to a new board: empty, tool, file, duplicate and copy of a shared board.
2. **Accounts have 25 boards**, down from 200. New accounts get the number from the code, and a migration sets it for those that exist. The server decides, also for connected apps. When it is full, the same question comes as for guests, with the trash in place of deleting.
3. **What is there stays.** Boards above a limit can be opened, changed and saved. "Keep both" after a conflict always works, because work must not get lost. Boards that were made without a connection stay in the browser when the account has no room.
4. **Read-only lessons and examples**, for guests always and for accounts that are full. Steps, sliders, play, turning, zooming and reading the code work. Everything that would change the board asks to sign in or to make room. Use the way that shared boards already have (`isViewer`), and not a second one. With room in the account, the first change makes a board of one's own that counts.
5. **Objects of a board.** All frames together have at most 4,000 objects and 1,000,000 points, as a shared board has today. So everything that one can draw can be shared. The frame that goes above it says so and keeps its last picture.
6. **Older versions** stay a part of the account. A test proves that a guest sees no button and no dialog for them, also when the sign-in has ended. The help says that they need an account.
7. **oEmbed.** The page of a shared board names an address that answers with the iframe, its size, title and picture. Only links that are on get an answer, and unknown ones look like those that are off.
8. **The iframe in a sandbox**, as WordPress shows it: the board, its pictures and Python have to work there, or it stays a picture with a link. **Verify first** what a page without an origin of its own may load.
9. **Share window**: the iframe code is no longer hidden behind "Put it into your own page". A small picture shows how the link looks in a messenger.
10. **Storage on `/admin`** without a button: two bars, database and files, each with used, free and the share. The accounts that use most stand below them. The numbers that read every row keep their button. Without the token, the bar for files says which step is missing.
11. Update the limits in `docs/architecture.md`, and `docs/costs.md` with the numbers for oEmbed, for the bars and for 25 boards.

## Not in this phase

Registration with Embedly, which costs $99. Paid plans with more boards.

## Done when

- [ ] Tests in `tests/sync` cover the limits with lost answers, a closed page and two devices that fill the account at the same time. No board gets lost.
- [ ] A browser test tries every way to a third board as a guest and to a 26th one in an account.
- [ ] A guest can do each step of a lesson and move its sliders, and nothing is stored in the browser.
- [ ] The API refuses the 26th board, also over MCP.
- [ ] A page on another origin, and one that uses `sandbox="allow-scripts"`, show a board from the answer of oEmbed.
- [ ] `/admin` shows both bars without a click, and the rows that it reads are in `docs/costs.md`.
