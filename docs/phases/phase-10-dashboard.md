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
10. **Close the preview** with Cloudflare Access, so that only members of the Cloudflare account can open it. See below.

## The preview behind a login

The user wants this, but not before this phase. Read on 24 December 2026: Access is [free for 50 users](https://www.cloudflare.com/plans/zero-trust-services/), but its [setup](https://developers.cloudflare.com/cloudflare-one/setup/) asks for payment details even then. R2 needs a subscription too. **Verify first**, and ask the user about both in one question before anything is built on them.

Only the user can do these steps, in the account that has `yudiverse.tech`. Add them to [accounts.md](../accounts.md):

1. Worker `contour-preview` > **Access** > **Protect this Worker behind Access**, for **All traffic**, with the policy **Cloudflare account** ([guide](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)).
2. Not `contour-preview-sandbox`: the app shows it inside its page, where a login cannot appear, so Python would stop. It has public files only. So never **Protect all Workers**, which would also close the real site.
3. A [service token](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/) for the automated checks, with a policy whose action is **Service Auth**. It stays in a file that Git ignores.

Then in the code:

- `scripts/deploy.ts` sends the token in its live checks, to the address of the preview app only. It also checks that the preview without the token does not show the app. Without a token it says what is missing.
- A browser check sends the token to that one address too, and never to Google, Firebase or the sandbox.
- When the login of Access ends while a page is open, requests to the API are led to another origin and fail. Saving must keep the changes on the computer and say what to do, and not only "Offline".
- Try the email link by hand: it has to survive the login of Access.

## Not in this phase

Sharing, teams and editing together at the same time.

## Done when

- [ ] For each route a test shows: signed out gives 401, another user gives 404, the owner succeeds.
- [ ] Two browser windows that edit the same board end in the conflict screen, and no change is lost.
- [ ] Edits made offline arrive after the connection returns.
- [ ] A ten-minute editing session makes at most 40 save requests. Measure the rows written and update `docs/costs.md` with real numbers.
- [ ] Every query uses an index. `EXPLAIN QUERY PLAN` output is in the test.
- [ ] Private pictures cannot be opened by their address alone.
- [ ] The preview opens for a member of the Cloudflare account and for the checks with their token, and for nobody else. Python and all sign-ins still work there. If the user decided against it or did not complete the steps, the report says so.
