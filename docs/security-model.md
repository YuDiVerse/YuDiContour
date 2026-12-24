# Security model

## What needs protection

1. AI provider keys in the user's browser. A stolen key costs the user real money.
2. The user's session and account.
3. Private boards.
4. Our bill and our free limits.
5. The content of public pages.

## Who might attack

- Someone who publishes a board made to harm the people who open it. **This is the main threat**, because a board contains code.
- A signed-in user who tries to reach other people's boards.
- A web page or text that tricks the AI assistant.
- Anyone who sends large numbers of requests.

## Boundaries

| Boundary | What crosses it | Control |
|---|---|---|
| Board to app | Data only | Schema with limits. No evaluation, no HTML |
| App to sandbox | Code, parameters, view | A private channel, opened by a message with a checked origin. No keys, no tokens |
| Sandbox to app | Scene data | Schema with limits. A wrong or unexpected message ends the worker |
| Sandbox to network | Nothing except its own files | Content policy with `connect-src 'self'` on the sandbox origin |
| App to AI provider | Key, question, current board | Fixed list of addresses. A custom address is confirmed by the user |
| Browser to API | ID token, board | Token checked on each request, owner checked in each query |
| MCP client to API | Access token with scopes | OAuth. Tokens only for this server |

## Headers

App origin: `script-src 'self'` plus the two paths of `apis.google.com` that Firebase sign-in needs, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'` except on the embed page, `nosniff`, a strict referrer policy.

Custom AI addresses need a wider `connect-src` (`https:`). That lets injected script send data anywhere, which is why script injection itself must be impossible: no inline scripts and no HTML from boards.

Sandbox origin: `default-src 'none'`, scripts, workers and WebAssembly from itself, `connect-src 'self'`, and `frame-ancestors` set to the app.

Both are in `sandbox/headers.ts`. The development server, the tests and the deployment use the same ones. Nobody sets a cookie: the app and the sandbox share the domain `yudiverse.tech`, and a cookie for all of it would reach both.

## The Python sandbox

Assume that code in the worker can run any JavaScript there, because Python can reach it through Pyodide. These layers hold it, from the outside in:

1. **Another origin.** The browser keeps the app's storage, page and keys away from it.
2. **An iframe with `sandbox`.** It cannot open windows, show dialogs or navigate the app.
3. **The content policy.** No request leaves for another address.
4. **A worker** without a page. It ends when it takes too long, sends something wrong, or another board opens.
5. **Fewer functions.** `sandbox/doors.ts` deletes what the code does not need, such as storage, `fetch` and new workers. This layer alone is not a border.

What stays possible: code can use the processor for up to 10 seconds for each run, and it can change Python for the other frames of its own board.

`e2e/sandbox.spec.ts` attacks from Python and with plain JavaScript in the worker. Add each new idea for an attack there.

## Formulas

A LaTeX formula can come from a stranger too. KaTeX builds page elements from it with `trust: false`, so it makes no link, picture or script, and nothing is put into the page as HTML text. The browser needs twice as long for each level of nesting, so a formula with more than 10 levels, 30,000 elements or 5,000 characters is not shown, and it cannot define commands. The slowest ones within these limits take about half a second, once.

`tests/render2d/formula.test.ts` and `e2e/board.spec.ts` have the hostile formulas.

## API keys

- Kept in IndexedDB on the app origin, for this device only. "Forget key" removes it. An option keeps it only until the tab closes.
- Encryption in the browser would not stop a script on the page, because the page must be able to decrypt. The interface does not claim otherwise.
- Users are advised to create a separate key with a spending limit.

## Accounts

- `worker/token.ts` checks each token: RS256 only, the key by its id, `aud`, `iss`, `exp`, `iat`, `auth_time` and a `sub` that is not empty. `tests/worker/token.test.ts` has the forged ones.
- The user is always the one of the token. Every query on `users` names it, and nothing in a request can choose another.
- A token stays valid for up to one hour after its user was deleted or signed out. Making an account therefore asks Firebase whether the user is still there.
- Deleting removes our rows first and then the Firebase user. If Firebase does not answer, the user can sign in and try again. The other order could leave rows that nobody can delete.
- Limits: 300 requests a minute for an address (for IPv6, for its first half) and 120 for an account, with as many again for pictures. Cloudflare counts in each of its locations and not exactly, so this stops floods and is no exact number. A body has at most 4 KB, one with a board 533 KB and one with a picture 1 MB.
- Errors have one format, `{ error: { code, message } }`. The cause goes to the log and never into the answer. The log has no addresses and no tokens.
- **Open until phase 11:** a blocked user can delete the account and make a new one. It does not matter before boards can be public.

## Boards in an account

- Every query names the owner from the token, and the owner is the first part of every key. A board of somebody else does not exist for the server: 404, the same as for a wrong id. `tests/worker/boardAccess.test.ts` tries every route signed out, as another user and as the owner, and fails when a new route is missing there.
- A saved board goes through the same schema as a file. The Worker stops to decompress at the size limit, so a small file cannot fill its memory. The browser checks again what it gets.
- Pictures are private. R2 has no public address. The Worker reads them for the owner, and they are sent as bytes that a browser does not show as a page. The address of a picture alone gives 401.
- Which frames have code of a stranger is saved with the board, so another device does not run it either.
- The browser keeps the id of the account to know which boards to show. It proves nothing to the server. Boards of an account are not shown when somebody else uses the same browser. Signing out removes those that the server has. This protects from a look, and not from somebody who opens the tools of the browser before that.
- A blocked user can still read the own boards, and change nothing.

## The preview

Cloudflare Access is in front of the Worker of the preview, for everything on its address. The automatic checks have a service token in `.access.json`, which Git ignores. `scripts/previewLogin.ts` gives it to one origin only and never follows a redirect with it, and `e2e/preview.spec.ts` checks that. The sandbox of the preview stays open, because its page cannot show a login, and it has public files only.

## Public content

- Publishing is a separate step with a clear label. New boards are private.
- Each public board has a report button. The owner of the site can hide a board and block an account.
- The gallery shows only approved boards at the start. Boards shared by link do not appear in it.

## 18 and older

Creating an account needs a confirmation of age 18 or above. The time of the confirmation is stored, not the date of birth. The terms state the same rule for use without an account. A self-declaration may not be enough in every country, so a lawyer must check it before launch.

## Personal data

Stored: user id, email, display name, picture address, age confirmation, boards. No tracking. Users can download everything and delete their account, and both must really work.

## If something goes wrong

A key leak on our side is not possible while keys never reach us. For the rest: turn off public boards with one setting, replace the server secrets, restore D1 to an earlier point (7 days on the free plan, 30 on the paid plan), and tell the affected users.
