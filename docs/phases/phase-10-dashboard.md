# Phase 10: Dashboard and cloud boards

**Goal:** signed-in users find all their boards on any device and never lose work.

**Depends on:** 7, 9. **Skills:** ux-accessibility, security, cost, qa.

## Build

1. **Tables** `boards` (id, owner, title, folder, visibility, version number, created, updated, deleted) and `board_content` (board, version number, compressed JSON). Old versions in the same table.
2. **API**: list with pages, create, read, save, rename, duplicate, move to a folder, delete, restore, list versions, restore a version. The schema from phase 3 checks each save. Decompress with a size limit.
3. **Saving.** Local first, then the cloud after a pause of about 5 seconds and when the page is hidden. Send the version number the change is based on. If it is out of date the server refuses.
4. **Conflict**: show both versions with pictures. Keep mine, keep theirs or keep both.
5. **Versions**: one at the start of each editing session, up to 10 for each board.
6. **Pictures** made in the browser, about 30 KB, stored in R2. Private boards need the owner's token.
7. **Dashboard**: grid and list, search by title, sort, folders, trash that empties after 30 days, and import of boards made while signed out.
8. **Status** in the top bar: Saved, Saving, Offline, Conflict.
9. Limits for boards and size, with a clear message before the limit is reached.

## Not in this phase

Sharing, teams and editing together at the same time.

## Done when

- [ ] For each route a test shows: signed out gives 401, another user gives 404, the owner succeeds.
- [ ] Two browser windows that edit the same board end in the conflict screen, and no change is lost.
- [ ] Edits made offline arrive after the connection returns.
- [ ] A ten-minute editing session makes at most 40 save requests. Measure the rows written and update `docs/costs.md` with real numbers.
- [ ] Every query uses an index. `EXPLAIN QUERY PLAN` output is in the test.
- [ ] Private pictures cannot be opened by their address alone.
