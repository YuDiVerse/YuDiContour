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
| App to sandbox | Code, parameters, view, questions of the editor | A private channel, opened by a message with a checked origin. No keys, no tokens |
| Sandbox to app | Scene data, what the variables are, answers for the editor | Schema with limits. A wrong or unexpected message ends the worker |
| Sandbox to network | Nothing except its own files | Content policy with `connect-src 'self'` on the sandbox origin |
| App to AI provider | Key, question, current board, what its code prints | Fixed addresses. The user types and confirms any other one |
| AI provider to app | Text and calls of tools | Text is never HTML or a link. Tools have schemas, and all of them together only make a proposal |
| Browser to API | ID token, board | Token checked on each request, owner checked in each query |
| MCP client to API | Access token with scopes | OAuth. Tokens only for this server, checked against the list of connected apps on each request |

## Headers

App origin: `script-src 'self'` plus the two paths of `apis.google.com` that Firebase sign-in needs, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'` except on the embed page, which has no such rule, `nosniff`, a strict referrer policy.

The app page has a wide `connect-src` (`https:` and this computer), because the user can type the address of an AI provider. That lets injected script send data anywhere, which is why script injection itself must be impossible: no inline scripts and no HTML from boards or from a model. The pages of shared boards reach only our own files.

Sandbox origin: `default-src 'none'`, scripts, workers and WebAssembly from itself, `connect-src 'self'`, and `frame-ancestors` set to the app. Its page `/embed` has no such rule, because a page around it can be without an origin, and no rule can name that.

Some files say that every page may load them (`Access-Control-Allow-Origin: *`): the scripts, styles and fonts of both origins, the files of Python, and below `/api/public` the board, the pictures and the data of one link and the answer of oEmbed. All of them are the same for everybody and need no sign-in. Nothing else says it, and least of all something of an account.

Both are in `sandbox/headers.ts`. The development server, the tests and the deployment use the same ones. Nobody sets a cookie: the app and the sandbox share the domain `yudiverse.tech`, and a cookie for all of it would reach both.

## The Python sandbox

Assume that code in the worker can run any JavaScript there, because Python can reach it through Pyodide. These layers hold it, from the outside in:

1. **Another origin.** The browser keeps the app's storage, page and keys away from it.
2. **An iframe with `sandbox`.** It cannot open windows, show dialogs or navigate the app.
3. **The content policy.** No request leaves for another address.
4. **A worker** without a page. It ends when it takes too long, sends something wrong, or another board opens.
5. **Fewer functions.** `sandbox/doors.ts` deletes what the code does not need, such as storage, `fetch` and new workers. This layer alone is not a border.

What stays possible: code can use the processor for up to 10 seconds for each run, and it can change Python for the other frames of its own board.

**The formulas of an own mapping** in a frame are code of whoever made the board. The app never reads their meaning. Only Python in the worker does, with the same list of allowed names as every formula, and they start by themselves only when the user wrote them or has run them. The app takes numbers from them. The check before sharing looks for keys in them too.

**The help of the editor** reads code that nobody has trusted yet, so it runs nothing of it:

- The worker that waits answers. No code of a board has ever run in it, so nobody can have changed what it says or does.
- Jedi reads the text. It never imports a module because its name is in the text: `sandbox/editor/_help.py` gives it only what is loaded already, and asks 16 modules that we chose directly. What it says about SciPy, SymPy, pandas and scikit-learn comes from files that we made, so none of them is imported either.
- Names, arguments and descriptions of a stranger are plain text in the page, never HTML, and have limits: 2,000 names in a list, 50 arguments, 500 characters for a description. The app checks each answer.
- Only our short questions go to that worker, and it loads the help in steps of less than half a second, none of them during a run. A worker that is still downloading it never takes over the runs. So the next run after Stop does not wait for the help. A question that takes longer than 5 seconds ends the worker, and what a name is gets looked up in at most 300 steps, because each line can double the work of the last one. After two of them the editor goes without help for five minutes.
- When another board opens, the helper forgets the text of the last one, because the same worker can run the code of the next board. Single names can stay in a table of Python itself, and parts of the text in memory that is free again. The code there has no way to send them anywhere.

`e2e/sandbox.spec.ts` attacks from Python and with plain JavaScript in the worker. Add each new idea for an attack there.

## Formulas

A LaTeX formula can come from a stranger too. MathJax reads it and writes a tree of its own, which is never in the page. `src/text/typeset.ts` takes only numbers from it: the points of the letters, their places and their colours, and a colour must look like one. The picture, the 3D space, the export and the assistant draw these numbers. So a formula cannot make a link, a script or an element.

The parts of MathJax that define commands, load something or make links are not in the app. A formula has at most 5,000 characters and 10 levels, and it is given up after 0.4 seconds. The page then says why in the place of the formula. What a screen reader gets is built from a fixed list of MathML elements.

`tests/text/typeset.test.ts` and `e2e/board.spec.ts` have the hostile formulas.

## API keys

- Only somebody who is signed in can enter a key. It is kept in IndexedDB on the app origin, for this device and this account only, and the page says so. "Forget key" removes it, and so does deleting the account in this browser. An option keeps it only until the tab closes, in the storage of the tab.
- Encrypted in both places with AES-GCM (`src/storage/keys.ts`). Two secrets together make what opens a key. One is made once in each browser as a `CryptoKey` that cannot be exported, so scripts can use it and not read it. The other one is random, belongs to the account, and comes from `GET /api/account/secret` to who is signed in. The page never stores it. The provider and the address are part of the check, so a stored key does not open for another address.
- After signing out the key stays, and nobody can open it: not another account in the same browser, and not somebody who copies all files of the browser. The user decided this on 25 December 2026. A profile that is copied while somebody is signed in has the sign-in too, so it opens the key.
- Our server has only the secret of the account, and never a key or an encrypted one. Its database alone opens nothing.
- This does not stop a script on the page while the user is signed in, because the page must be able to decrypt.
- Users are advised to create a separate key with a spending limit.
- A key goes in one header, to the address of its own provider. Requests carry no cookies and no address of our page, and a redirect is an error, because it could take the key along. Another address needs https, except for this computer, and cannot be that of a provider with an entry of its own. It is checked again before each request.
- A key that the user wrote into the board or into a question is replaced before anything is sent, and before a long text is cut, because half of a key looks like no key. Code that a model writes with this replacement in it is refused, because it would delete the key from the board. The same is done with the messages of providers, because some repeat the key in them.
- `e2e/assistant.cloud.spec.ts` records every request of the browser with all four providers, and looks for the keys in the page, the log, the addresses and the stored boards. It also tries to read a key from Python and from the worker.

## The assistant

- What a model reads can be written by a stranger: the board, its comments and what its code prints. The model is told that this is data. That helps and is no border, so assume that a board can make the model do anything that its tools allow.
- The tools can read the open board, change a copy of it and run Python in the sandbox. None of them shares, publishes, deletes, opens an address or knows a key. The user looks at the copy and keeps it or not.
- What the model says appears as text with formulas. It has no links and no pictures, because their addresses could carry something of the board away.
- What stays possible: a board can make the model say something false, or make it use all five rounds, which costs the user a little.

## Accounts

- `worker/token.ts` checks each token: RS256 only, the key by its id, `aud`, `iss`, `exp`, `iat`, `auth_time` and a `sub` that is not empty. `tests/worker/token.test.ts` has the forged ones.
- The user is always the one of the token. Every query on `users` names it, and nothing in a request can choose another.
- A token stays valid for up to one hour after its user was deleted or signed out. Making an account therefore asks Firebase whether the user is still there.
- Deleting removes our rows first and then the Firebase user. If Firebase does not answer, the user can sign in and try again. The other order could leave rows that nobody can delete.
- **What one account can use up**: 20 MB of boards, 50 MB of data, and 5,000 written rows of the database a day (`worker/budget.ts`). Without these, one account could stop saving for everybody.
- Limits: 300 requests a minute for an address (for IPv6, for its first half), 900 for shared boards, because a school can have one address, and 120 for an account, with as many again for pictures. Cloudflare counts in each of its locations and not exactly, so this stops floods and is no exact number. It is counted inside the Worker, so a refused request still counts for our 100,000 a day. The rule in step 14 of [accounts.md](accounts.md) stops floods before they get there. A body has at most 4 KB, one with a board 533 KB and one with a picture 1 MB.
- Errors have one format, `{ error: { code, message } }`. The cause goes to the log and never into the answer. The log has no addresses and no tokens.
- A blocked user who deletes the account and makes it again is still blocked. For that we keep the id of the user, the times of the confirmation, the account and the block, and the user's own limit of boards. The user at Firebase stays with the email address. The window for deleting says so. Somebody with another email address is a new user.

## Connected apps

`worker/oauth.ts` has the sign-in for apps such as Claude, made with the library of Cloudflare, and `worker/mcp` what they can do.

- A token of Firebase is no good for `/mcp`, and a token of an app is no good for `/api`. A token belongs to one address, so the one of the preview does not work for visitors. `tests/worker/mcp.test.ts` has these, an expired one, one that may only read, and the boards of another user.
- **Only the user can say yes.** The answer needs the token of the user in a header, which no other page has. The server reads the question again when the answer comes, so a changed page cannot give more than what was asked.
- **The name of an app can be a lie.** The page shows the domain that was checked and where the answer goes. For a program on the user's computer nothing can be checked, so the page warns. The answer goes only to an address that stands in the document of the app.
- An app reads all boards of the account, and whoever runs it sees them. The page says so. Making and changing boards is a permission of its own, which the user can take away before saying yes.
- No tool shares, publishes, deletes or runs code. Code that an app wrote waits until the user presses Run. Text of a board is marked as data for the model, and what looks like a key is replaced, as for the assistant.
- What stays possible: a board of a stranger that the user has copied can trick the model into changing or reading other boards. The version from before the app's work stays, and what the model does with the text is up to the app.
- Each request looks in D1 whether the app is still connected and the user is not blocked. Disconnecting works at once.
- The server asks for the document of an app only at public addresses, and the library limits its size and the time. Without a signed-in user, or a code or token that belongs to that app, nothing is asked for and nothing is written to KV.

## Boards in an account

- Every query names the owner from the token, and the owner is the first part of every key. A board of somebody else does not exist for the server: 404, the same as for a wrong id. `tests/worker/boardAccess.test.ts` tries every route signed out, as another user and as the owner, and fails when a new route is missing there.
- A saved board goes through the same schema as a file. The Worker stops to decompress at the size limit, so a small file cannot fill its memory. The browser checks again what it gets.
- Pictures are private. R2 has no public address. The Worker reads them for the owner, and they are sent as bytes that a browser does not show as a page. The address of a picture alone gives 401.
- Which frames have code of a stranger is saved with the board, so another device does not run it either.
- The browser keeps the id of the account to know which boards to show. It proves nothing to the server. Boards of an account are not shown when somebody else uses the same browser. Signing out removes those that the server has. This protects from a look, and not from somebody who opens the tools of the browser before that.
- A blocked user can still read the own boards, and change nothing.

## Data

- A cell is a text or a number, and never more. It is shown with React or drawn on a canvas, and in a formula every sign with a meaning is escaped, so a cell with HTML or LaTeX appears as it was written. `e2e/data.spec.ts` has a hostile cell in the preview, the legend and the picture.
- The name of a file and of a column can come from a stranger too. They go into the code only as quoted Python texts.
- A file is read in the browser, with its limits, before anything is stored. The server does not read what is in a table. It checks the size and that the bytes have the hash they are stored under, so nobody can put something else in the place of a table.
- A table is asked for by its hash, and always together with the owner of the token. Whoever knows the hash of a table of somebody else gets 404, so nobody can find out who has which data. `tests/worker/data.test.ts` tries it.
- **Sharing asks for each board whether others get the data.** Without a yes, the copy has no table and no names of its columns. What the code drew is still there, and a point for each person can say much, so the window says that too.
- The assistant and connected apps get the names of the columns, their types and the count of rows, but no values. Code of the assistant can print values, and the user sees this code.
- Data in the account is not encrypted beyond what Cloudflare does. The app is not made for medical or other especially protected data.

## The preview

Cloudflare Access is in front of the Worker of the preview, for everything on its address. The automatic checks have a service token in `.access.json`, which Git ignores. `scripts/previewLogin.ts` gives it to one origin only and never follows a redirect with it, and `e2e/preview.spec.ts` checks that. The sandbox of the preview stays open, because its page cannot show a login, and it has public files only.

## Public content

Assume that every shared board was made by an attacker, and not with our app: the API takes whatever has the right form.

**Who sees what**

- New boards are private. Sharing is a step of its own, which makes a copy. Later changes stay private until the owner sends them.
- A link has 144 random bits. A private board, a link that is off or replaced, a board in the trash, a hidden one, one of a blocked account and an address that never was all give the same page and the same answers. Every request asks the database, so a link that is off is off at once.
- Before a board is shared, the app warns of text that looks like a key, of large tables of numbers, and of code that is from somebody else. This finds common mistakes and is no guarantee.
- The gallery has only boards that an administrator has approved, and an approval is for the one copy that was looked at. Every update waits again. Boards shared with a link are never in it, and search engines are told to leave them out.
- Everybody can report a board, and we do not keep who it was. The reports stay when the owner ends the sharing and begins again. Administrators can hide a board, block an account and turn off everything that is public. The owner of a hidden board can share it again as a new copy, so somebody who does that has to be blocked. Who is an administrator stands in the secret `ADMINS` of the Worker, so nobody gets there through the database or the app. Others get 404.

**What a hostile board can do**

- Its page is one of our own origin, so nothing of a board may become a part of the page. The Worker escapes titles and texts, React writes text, and formulas have the rules above. The content policy of these pages allows only our own files, and not even Google and Firebase.
- Nothing runs before the visitor presses Run, moves a slider or goes to another step. Then the sandbox holds it, as every other code.
- What its code drew comes with it and goes through the schema of the sandbox again. It has the limits of every board: 4,000 objects, a million points, and 16 MB when it is compressed. A device without a graphics card builds a large picture in small parts, so the page goes on working. The browser stops to decompress at the limit.
- Pictures are checked by their first bytes and by their size in pixels, and are always sent as pictures. Those that move are refused. An administrator sees all three before approving, because each can show something else: one for each theme, and one for messengers.
- What its picture or its text shows can be false or offensive. For that there are reports and administrators.
- Only `/embed/` may be in the page of somebody else, together with the page `/embed` of the sandbox. There is nothing to click that changes something: no account, no copying, no reports. A page around it could cover the buttons, but they only run the code of the board.
- **In a sandbox without an origin**, which WordPress puts around every board, our page and the page of the sandbox both have the origin `null`. They have no storage and no cookies there, so there is less to steal than elsewhere. Python runs in a worker with an origin of its own that nobody else has, and the policy of the page around it still lets it reach only our own files. The two pages cannot name each other, so they check that a message comes from the right window. Whoever has the page around them could put a page of their own in place of Python. It would get the code of the shared board, which everybody can open, and its answers go through the same checks as the drawings of a stranger.
- **oEmbed** gives the title of a board as text and in the code of the iframe, where it is escaped. The code comes from us and has nothing else from the board.
- A copy in "My boards" keeps the code as foreign, so it does not run by itself. Code that the visitor has run on the page of the board counts as run. The note of the source is not in files and not in what is shared again.

`e2e/shared.cloud.spec.ts` and `e2e/gallery.cloud.spec.ts` have the hostile boards. Add each new idea for an attack there.

Messengers and search engines keep their own copy of a title and a preview picture. Turning off a link does not reach those.

## 18 and older

Creating an account needs a confirmation of age 18 or above. The time of the confirmation is stored, not the date of birth. The terms state the same rule for use without an account. A self-declaration may not be enough in every country, so a lawyer must check it before launch.

## Personal data

Stored: user id, email, display name, picture address, age confirmation, boards, and what is shared of them. Reports have no name and no address. No tracking. Users can download their account and their boards with their data, and delete everything. Both must really work. The download does not have older versions, pictures and shared copies, and the privacy page says so.

## Copies of the database

Once a week `worker/backup.ts` writes accounts, boards and shares into a bucket of its own in the EU, which no address leads to. A copy goes after five weeks, and what somebody has deleted goes with it. The privacy page says so. Pictures, data and shared copies in R2 are not copied. `scripts/restore.ts` makes a new database of a copy, and never touches the one in use.

## The log

The log of the Worker has the kind of an error and the pattern of an address, and nothing about users, boards and keys. A test in `tests/worker/app.test.ts` looks for them. The browser sends no reports of errors.

## If something goes wrong

A key leak on our side is not possible while keys never reach us. For the rest: turn off all shared boards on the page `/admin`, replace the server secrets, restore D1 to an earlier point (7 days on the free plan, 30 on the paid plan), and tell the affected users. [operations.md](operations.md) has the steps.
