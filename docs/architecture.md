# Architecture

The target that the phases build towards. Change a decision here first, then in the code.

## Overview

```mermaid
flowchart LR
  subgraph Browser
    App["App origin<br/>React, board, AI keys"]
    Box["Sandbox origin<br/>Pyodide in a worker"]
    App <-->|"code in, plain data out"| Box
  end
  App -->|"user's own key"| AI["Claude, OpenAI, Gemini,<br/>OpenAI-compatible"]
  App -->|"sign-in"| FB["Firebase Authentication"]
  App -->|"ID token"| API["Cloudflare Worker<br/>API and MCP"]
  Agent["Claude or another<br/>MCP client"] -->|OAuth| API
  API --> D1[("D1<br/>accounts, boards")]
  API --> R2[("R2<br/>pictures, snapshots")]
```

## Layers

Each layer may use only the ones above it in this list.

| Folder | Contents | Must not use |
|---|---|---|
| `src/core/math` | Transforms, cameras, sampling, contours, surfaces | React, DOM, Three.js |
| `src/core/board` | Board schema, limits, commands, undo | React, DOM, Three.js |
| `src/core/tools` | What an AI model can do with a board: the tools, their schemas and what they answer. Shared with the MCP server | React, DOM, Three.js |
| `src/ai` | One adapter for each AI provider, the instructions for the model, prices | React, the board that is open, where the keys are stored |
| `src/runtime` | Talks to the sandbox: run, stop, results | React |
| `src/storage` | Boards in IndexedDB and in files | React |
| `src/cloud` | Asks our API, and signs in with Firebase. `firebase.ts` is only for `src/store/account.ts`, `sync.ts`, `admin.ts` and `connecting.ts` | React |
| `src/examples` | The example boards and the lessons | React, DOM |
| `src/store` | The state of the app, the actions that change it, running frames, saving | React, except the hook that Zustand makes |
| `src/render2d`, `src/render3d` | Draw a scene | React, except one thin component each |
| `src/export` | Pictures as PNG and SVG, and those for the list of boards | React |
| `src/ui`, `src/styles` | Buttons, dialogs, icons, and the colours of both themes | Anything that knows a board |
| `src/features/*`, `src/app` | Interface: board, start page, reference, dialogs, shared boards, gallery, administration, the assistant, connected apps. The pages and how they load | Other features' internals |
| `sandbox/` | Sandbox page, worker and the Python package `yudimath` | Anything in `src` except `src/core` and the messages in `src/runtime/protocol.ts` |
| `worker/` | API, access checks and the MCP server (`worker/mcp`). Calls of Cloudflare are in `worker/platform` | React, DOM |

`src/core` is shared by the browser, the sandbox and the Worker.

## Data

- **Board**: what the user made. Frames, base vectors, code, parameters, camera, settings. Small, about 20 KB. This is what is saved and shared.
- **Scene**: what the code drew. Vectors, curves, surfaces, labels. Can be calculated again, so it is not part of the board.
- **Film**: a scene with a timeline, when the code has a `play`. The picture of a moment is a scene again, so renderers, picking and export know nothing about time.
- **Record**: what a browser knows about the copy of a board in the account: the version it is based on, a mark of its work, and why it could not be sent. It is stored apart from the board, so that writing one never touches the other.
- **Table**: data from a file, a spreadsheet or one of the five that everybody has. Its columns are numbers or texts, and what is missing stays missing. It never changes, so its hash is its address. It lies beside the board.
- **Snapshot**: board, scene and pictures of a shared version, so that visitors see it at once without starting Python.

A scene is one list of objects with a `type` field. A new kind of drawing adds one type and one renderer. No callback per type. The teaching functions use the types that are there, and `about` says in words what the objects of one call show together.

## Decisions

| # | Decision | Reason | Weakness |
|---|---|---|---|
| 1 | Rebuild the inner layers and keep the React app around them | Most defects sit in the maths, the bridge and the drawing | The app is half old and half new until phase 7 |
| 2 | Only Python evaluates formulas | One meaning for each formula, and no JavaScript evaluation to attack | Nothing can be recalculated until Python is ready. Snapshots cover viewing |
| 3 | Python runs in a worker inside an iframe on a second origin | A stranger's code cannot reach keys, sign-in or the page | Two origins to deploy, two ports in development |
| 4 | Stop Python by ending the worker, with a warm spare | Works everywhere. The alternative needs headers that break sign-in pop-ups | The spare uses memory. Test on phones |
| 5 | Pyodide is served from our own static files | Free on Cloudflare, no third party, works with a strict policy | We update it ourselves |
| 6 | z is up, and a user setting can change it | Same as textbooks | Three.js defaults to y |
| 7 | One WebGL renderer for all 3D frames | Browsers limit the number of WebGL contexts | Every picture is copied once more. If the graphics card stops, all frames lose their picture until it is back |
| 8 | One schema for import, API, AI and MCP, with limits | A single place to check untrusted boards | Schema changes affect everything, so it has a version number |
| 9 | Every change is a command | Gives undo, AI proposals and safe tools with one mechanism | More structure than direct state changes |
| 10 | Local first. IndexedDB holds the board, the cloud is a copy | Works without an account and during an outage | Two devices can conflict. The user chooses which version to keep |
| 11 | Cloudflare for hosting, API, database and files | Static files and data transfer are free | Tied to one provider. Keep Cloudflare calls in `worker/platform` |
| 12 | Firebase for sign-in only | One provider for Google, GitHub and email link. Free up to 50,000 monthly users | A second provider. On the free Spark plan it sends 5 emails with links a day |
| 13 | Board data as compressed JSON in D1, pictures and snapshots in R2 | One transaction for a save. Fits the free database of 500 MB much longer | Cannot search inside boards with SQL |
| 14 | AI calls go from the browser to the provider | Keys never reach us, and we pay nothing | The user enters the key on each device |
| 15 | The assistant and the MCP server share one tool set | Less code and one place for the rules | Both change together |
| 16 | No tests or deploys in GitHub Actions | Saves the free minutes | Discipline rests on the local hook |
| 17 | TypeScript stays at 6.0 for now | typescript-eslint 8.77 does not accept TypeScript 6.1 or newer, so 7.1 would leave us without lint | Upgrade when typescript-eslint supports it |
| 18 | Large libraries load when they are first shown, through `lazyPart` | The first screen of the start page needs 120 kB of our own compressed JavaScript, and that of a new board 198 kB. A browser test keeps it under 200 kB. Python loads beside it, on the other origin | A part can fail to download, so it shows a message in its place |
| 19 | Base vectors count as lying on one line when the condition number is above 1e10, after each vector is scaled to length 1 | The old limit on the determinant refused very small frames that are fine, and accepted large ones that are not | A frame can have one extremely short base vector, so every loop over units needs a limit |
| 20 | The sampling code from `src/core/math` runs in the sandbox worker, next to Python | Finding breaks takes many calls of the user's function. Beside Python each one is a direct call. As a message between pages each one would wait | The sandbox contains a copy of that code, so both are built together |
| 21 | The origin, the base vectors and the border of a frame are in the coordinates of its parent | A nested frame is a plain product of matrices, and moves with its parent | A strongly skewed parent also distorts what is inside |
| 22 | Panning, zooming and turning the camera are saved, but are not steps of undo | Undo gives back work. It must not move the picture under the user's hand | A view cannot be undone, only reset |
| 23 | Code runs again by itself only if exactly this code has finished before. Code from a file or a shared board first needs the user to press Run. On the page of a shared board, moving a slider counts as that too | A loop without an end would lock the page at every visit, and a file can come from a stranger | Code that was stopped or failed waits for the user, also after a reload |
| 24 | One tab saves a board and holds a browser lock for it. Other tabs say that they do not save | Two tabs that save overwrite each other | A browser without the Web Locks API gets no protection |
| 25 | Zod runs without generated code (`jitless`), and the smaller `zod/mini` is used | The security rules and a strict content policy forbid `new Function` | Checking is a little slower, which does not matter for 512 KB |
| 26 | While a slider moves, plots keep their usual resolution and are only less exact: a curve may be 1 pixel off, and breaks are found to 2% of a cell. Finer grids drop to the usual one | The usual resolution is fast enough, and the shape does not jump when the slider stops | Several plots in one frame add up. The newest value always wins, so the picture falls behind but does not queue |
| 27 | A formula as text may use a fixed list of functions, checked in Python before it is compiled | A typing mistake is an error with a message, and `sin`, `np.sin` and `math.sin` mean the same | A function that is not on the list needs a lambda |
| 28 | The worker keeps a list of browser functions and deletes all others before it runs code | The content policy stops requests, but not the storage of the sandbox origin, where one board could leave something for the next | A new Pyodide version can need another name on the list. The browser tests show it |
| 29 | Opening another board ends the worker that ran the last one | Code can change Python itself, so a new namespace is not a border between boards | The spare takes over, and another one loads |
| 30 | Curves in 2D are drawn with WebGL on a hidden canvas and copied to the board. Without a graphics card they are canvas strokes. A browser test compares both | Strokes made a pan take 39 ms with 100 curves. Now it is 8 ms | Two ways to draw one line. A second WebGL context beside the one for 3D |
| 31 | Replaced by decision 121 | – | – |
| 32 | A formula cannot define commands (`\def`, `\newcommand`) | This is the only way in which a short formula gets endless. A Python string does the same job | Copied LaTeX with its own commands must be written out |
| 33 | `src/core/board/layout.ts` calculates once where every frame lies. Drawing, the mouse, sampling and the 3D pictures use it | Before, each had its own calculation, and they differed for nested frames | Frames inside a 3D frame are not in it, because they are a part of its picture |
| 34 | The theme follows the system until the user chooses one with the button at the top or in the settings | Works without a setting | The choice stays on one device |
| 35 | The 3D canvas is never on the page. Each 3D frame has a place on it, and the board copies the picture from there | Frames can lie on each other in any order, 2D and 3D mixed. A picture that did not change is copied and not drawn again | Uses memory for the pictures of all visible frames |
| 36 | Transparent triangles of one 3D frame are sorted from back to front for each position of the camera | Correct when surfaces cross or fold. Sorting 100,000 triangles takes about 1 ms | Two triangles that cut each other still show one order |
| 37 | A surface without a colour gets its colours from the height, and thin lines of equal height. The colours belong to the theme. The range leaves out the extreme values near poles | The shape is easier to see. The colours change in lightness too, so they are clear for people who are colour-blind | The colours have no legend yet |
| 38 | In a 3D frame on the board its own base vectors apply, but its origin and its 2D view do not | The picture is a window into a space of its own, and the camera decides what it shows | The origin means something else for a frame on the board than for a nested one |
| 39 | The up axis is a setting of the device. The projection, perspective or parallel, belongs to the camera and is saved with the board | The up axis is a habit of the reader. The projection is a part of the picture that the author made | Two people can see one board with different axes up |
| 40 | A form writes one line of Python and changes nothing else. While it is open, the frame shows a trial run, and only adding it changes the board, as one step of undo | People without Python get pictures at once and can read how they were made. The code stays the only truth | A line that no form can write opens in the code editor |
| 41 | A form for something new draws into a trial frame, which is not a part of the saved board | The user sees the result before anything exists | Every place that lists frames has to know about it |
| 42 | The reference and the help in the editor are made from the docstrings of the Python package | They cannot be out of date | The docstrings have a fixed form, which a test checks |
| 43 | The router is our own, about 80 lines in `src/store/route.ts` | Six addresses do not need a library | Nested pages would need more |
| 44 | The board fills its area, and the dock floats above it. `src/store/area.ts` knows which part is free, and new things go there | More room for the picture on every screen | Everything that centres something has to use the free part |
| 45 | The start page shows a still picture first, then the same scene alive, without Python. A test compares each scene with its example | Something moves in the first second, and Python needs several | Six scenes exist twice, in TypeScript and in Python |
| 46 | The list of boards shows pictures in both themes, drawn by the browser three seconds after a change and kept in IndexedDB beside the boards | No server, and the list shows what is in a board | About 50 KB for each board. A run of Python more when its functions are gone |
| 47 | A picture as a file is drawn again with its own curves. SVG comes from a small stand-in for the canvas, and surfaces are pictures in it | Sharp at every size, and one drawing code for all | Only the canvas functions that we use exist in it |
| 48 | Python and the board load ahead on the other pages, unless the browser saves data | The first example runs without a wait | Visitors who only look around download it too, see [costs.md](costs.md) |
| 49 | The build makes colours in the CSS shorter, so every colour that code reads from it goes through `parseColour` | `#fff` was read as another colour, and only in production | – |
| 50 | A lesson is a usual board with a list of steps. A step sets sliders, the view and the camera, and nothing else. The slider `step` has its number, so the code can draw more in later steps | No second format and no code outside of Python. Its code can be read by everybody, and the next step still works in a copy that was changed | The code of a lesson has `if step >= 3` in it |
| 51 | Going to another step is no step of undo, like looking around. In a lesson, sliders with the same name in several frames are one | A lesson often shows one number in two pictures | Undo of a change made in an earlier step also goes back to that step |
| 52 | Many arrows are one object and are drawn with WebGL, on the hidden canvas of the curves | 14,400 arrows took 140 ms as paths of the canvas, and take 8 ms now | They lie above the curves and below single vectors, whatever the order of the code |
| 53 | Level curves of one function are searched together, and each call of the function has the questions of all | Ten curves need 6 calls and not 55 | The search is written as a generator that asks for values |
| 54 | Derivatives use exact rules for formulas and for functions of NumPy. Only what has no rule is measured from values on both sides | A slope in a lesson must be right, and a corner must be found | Two ways to one number, so the tests compare both with known results |
| 55 | The window for signing in is a pop-up on the address of Firebase, and not a forwarded path of our own | No code of ours stands between the user and Google, and no file of Firebase has to be kept up to date | Browsers can block pop-ups. The page of Firebase shows its own address |
| 56 | The Worker holds no secret. It checks tokens with the public keys of Google, and deletes a Firebase user with that user's own token | Nothing to steal and nothing to renew | Deleting needs a sign-in of the last five minutes. We cannot delete a Firebase user who does not come |
| 57 | Contour has a Firebase project of its own, `yudiverse-contour-prod`, and the preview has `yudiverse-contour-preview` | Deleting an account deletes the Firebase user. With a shared project that breaks the account in the other place, and leaves a row there that nobody can delete | Two projects to set up. A test refuses a shared one |
| 63 | Every action of the account page says for which user it is | All tabs share one sign-in, so another tab could change who is meant, and the wrong account would be deleted | – |
| 58 | The account page is the window for signing in. Firebase loads on this page, and on the others only when the stored id of an account says that somebody signed in | 0 KB and no request for everybody without an account | The id can be out of date until the server has answered |
| 59 | `worker/local.ts` accepts the unsigned tokens of the emulator. It is an entry of its own, which no deploy uses | A setting that turns the check off could be on by mistake. Code that is not there cannot | Two entries. A test checks that the real one does not contain it |
| 60 | Known addresses of the app are a list in `scripts/hosting.ts`, and every other one is a real 404 | With the usual fallback of Cloudflare, a missing script was the page of the app with the status 200, and the browser kept it | A new page needs a line there. A test says so |
| 61 | Files with a hash in their name are kept for 10 minutes, and after that used once more while the browser asks behind them. Only the Python files are `immutable` | A wrong answer during a deploy heals by itself | A request without content for each file on later visits, which is free |
| 62 | The database is in the EU (`--jurisdiction eu`), and so are the pictures | Personal data of people in the EU and the UK | Slower for people far away. It cannot be changed later |
| 64 | A save names the version that it is based on, and the server refuses it when it has another one. Then the user sees both and chooses. Nothing is joined by a program | Two changed versions of one drawing have no right mixture that a program could find | The user has to decide |
| 65 | A save also names its editing session. Within a session the server replaces the content, and a new session keeps the one from before, up to ten | Ten versions of real work, and not of ten seconds. When the answer to a save is lost, the browser knows its own session again and nobody has to choose | A version in the middle of a session is gone. Undo has it, while the page is open |
| 66 | Panning, zooming and turning the camera are no work for the account. The mark of a board leaves them out, and they travel with the next real change. Which code has run is sent without another change, and it is never a conflict either | Looking around on two devices would be a conflict | Another device can open the board at an older view |
| 67 | A board never goes away from a browser because the server does not know it. Then it is a board of this browser only. The exceptions are the trash, when nothing here is newer, and signing out | An empty answer by mistake must not delete work | A board that was deleted for ever on one device can stay on another one that had changes |
| 68 | Creating, saving, renaming, duplicating and going back to a version are all the same request. Only folders and the trash have their own | One way in which work travels, and one to test | Going back to a version sends the whole board again |
| 69 | The browser gets the complete list and sorts and searches in it. There is no index for the time of the last change | 25 boards are little, and every index makes each save more expensive | More boards for each account would need pages in the interface |
| 70 | Signing out removes the boards that the account has from the browser. What was not sent stays, hidden, until the same account signs in again | Others can use the same browser, and no work is lost | Signing in again loads the boards again |
| 71 | "Keep both" is the first choice in a conflict. "Keep mine" leaves the other version among the older ones, and "Keep the other one" is a step of undo | No choice destroys work at once | The last one can be undone only until the user leaves the board |
| 72 | One file in R2 for each board has its picture in both themes. It goes up at most every five minutes, and when the user leaves the board | The picture is extra, and a write costs more than a save | In a conflict the picture of the other version can be some minutes older than that version |
| 73 | The first version of a board is the number of seconds since 2026, and each save adds one | A board that was deleted for ever and added again goes on above its old versions, so a device with the old one sees that there is something newer | – |
| 74 | Pages of shared boards are a second entry, `share.html`. The Worker puts the title and the picture into it, and the page has the board without editor, account and list | The picture is there after 0.65 seconds on fast 4G, before any script, and messengers can read it | A Worker request for each view. Two entries to build |
| 75 | A shared board is a copy of its own in R2, made by the browser of the owner with everything that the code drew | Visitors see it without Python, and the owner can go on without anybody seeing it | A copy can be out of date. The window for sharing says so |
| 76 | Every view asks the database whether the link is on, and only the files behind it are cached, under a random name for each copy | A link that is off is off at once, and not after a time. Deleting from a cache reaches only one data centre | No answer is cached for the visitor, so a second look loads the board again |
| 77 | The viewer is the board page with `isViewer`, and not a second one. A lesson or an example that somebody cannot change has it too, with the panel | One way to draw, to move and to run | Every new way to change a board has to ask `mayChange()`. Browser tests press the keys |
| 78 | An administrator approves one copy, named by its files. Each update and each change to public waits again | Nobody can put something else in the place of what was approved | A corrected letter waits too |
| 79 | Administrators are a secret of the Worker, and the gallery has no names of authors | Nothing in the database can make somebody an administrator. A name is personal data, and nobody has agreed to show it | Adding an administrator needs a command. Authors get no credit yet |
| 80 | A proposal of the assistant is a copy of the board with its own runs. The commands that lead to it go to the real board when the user keeps it, as one step of undo | Rejecting has nothing to take back, because the board was never different | The user can work on the board meanwhile, so the commands are carried out again on the newer board. The card says which frames would lose a change |
| 81 | Claude is asked with the library of Anthropic, and the other providers with `fetch`. Each adapter loads when it is first used | The library is kept current by the provider. For the others, a small reader of streams is enough and serves three of them | The library has 101 kB of compressed JavaScript, for users of Claude only |
| 82 | OpenAI and Gemini are asked not to store the conversation. We send all of it each time, and only add to it | Nothing stays at the provider for the sake of our app, and the part that did not change is cheap because the provider still has it | More to upload. Parts that a provider signed go back to the same model only |
| 83 | Nothing is sent again by itself after an error, and no other model answers instead of the one that refused | Each request costs the user money, and the user chose the model | The user presses "Try again" |
| 84 | The assistant does not run code of somebody else that the user has not run yet | The rule of decision 23 holds for it too | It can only read such code, and says so |
| 85 | The conversation is in the memory of the page only | Nothing private is left in the browser, and nothing has to be deleted | It is gone after a reload. The panel says so |
| 86 | The page of the app may send requests to every https address | The user can type the address of a provider | A script that got into the page could send data away, so the policy for scripts has to hold alone. The pages of shared boards and the sandbox keep the strict policy |
| 87 | Keys for AI providers are encrypted with two secrets: one that the browser keeps and does not give out, and one of the account that our server gives to who is signed in | A key survives signing out, and nobody else in the same browser can open it. Nobody has to type a password | The assistant needs an account and one request for each page. A key does not come along to another device |
| 88 | One Worker has the API, the MCP server and its sign-in. The MCP server is stateless, with the SDK's own handler for web requests | Nothing to keep between two requests, so no Durable Object and no cost for one | No messages from the server to the app, such as progress |
| 89 | Apps say who they are with the address of a document about them (client ID metadata document). They cannot register, and cannot use keys of their own | The current specification prefers it, and Claude, Claude Code and MCP Inspector can do it. A stranger can cause no write to KV, of which 1,000 a day are free | Apps that only know the older ways cannot connect. The page `/connect` says so |
| 90 | The question whether an app may use the boards is a page of our app, and its answer goes through the API with the token of the user | The normal sign-in, and no cookie. No other page can say yes for the user | The page must never be shown inside another one. `frame-ancestors 'none'` sees to that |
| 91 | D1 has the list of connected apps, and each request of an app looks there | KV can be a minute behind. So an app stops at once when the user disconnects it, and a token can live for 8 hours, which saves writes | One more query for each request |
| 92 | Code that an app wrote counts as code of somebody else | The rule of decisions 23 and 84. A text that the model has read can be behind the code | The user presses Run once |
| 93 | What one app changes within 30 minutes of its first change is one version of the board | One step back takes back one piece of work, and ten small changes do not push out the older versions | A single change in the middle cannot be taken back alone |
| 94 | A table of data lies beside the board. The board has its name and the SHA-256 hash of its bytes, and nothing of its content | A board stays small and saves fast, undo keeps no copies, and two boards with the same table have it once | A board alone does not run. Everything that takes a board somewhere has to take its tables too: files, the account and sharing |
| 95 | In the browser a board and its tables are written in one step of IndexedDB. In the account the tables go up before the board that names them | A closed page never leaves a board without its data | Data that no board uses is left over, and is deleted when it is an hour old. In R2 each upload has a name of its own, so deleting an old table never takes one that just came again |
| 96 | Sharing a board with data asks whether others get the data. Without it, they see what was drawn and cannot run the code | A picture says less than a table with a row for each person | The visitor sees a message in place of a new picture |
| 97 | The functions for statistics and data science are written with NumPy only, and tested against SciPy and scikit-learn | They work at once. SciPy and scikit-learn are a large download, so they load only when the code imports them | We keep the special functions and their accuracy ourselves |
| 98 | All chance comes from a seed. A slider with the name `seed` has a button for a new sample | Everybody who opens the board sees the same sample, and a text can say what is in it | – |
| 99 | The assistant sees names, types and the count of rows of a table, and never its values. It reads the arguments of the functions for charts, statistics and data science only when it needs them | The data can be about people, and the longer list would make every question more expensive | A model has to run code to learn about the values, and the user sees that code |
| 100 | A frame of a lesson or an example can say which ranges of x and y fill it | Years and grams do not fit on one scale | A circle is an ellipse there |
| 101 | When the free limit of the day is reached, the app goes on in the browser and says so once. It asks the server again after a while, and sends everything then | Local first, see decision 10. The answer of Cloudflare at the limit is a page and no JSON, so the app knows it by that | Nothing new comes from other devices until midnight UTC |
| 102 | The panel is as wide as the user makes it, and the editor can fill the window, also on a phone | Code in a narrow column is hard to read and to write | The board is hidden while the editor fills the window |
| 103 | The database is copied to R2 once a week by the Worker itself, in small steps | A free run of the Worker has 10 ms. No computer of ours has to be on, and no secret is needed | Only the database. For the last 7 days the Time Travel of D1 is better |
| 104 | A restore makes a new database, and a commit and a deploy switch to it | Nothing is written over by mistake, and there is a way back | Takes some minutes more |
| 105 | The status page has the numbers that the database knows, and with an optional token those of Cloudflare. The free plan sends no messages about its limits | The page works without a secret | Somebody has to look at it |
| 106 | Errors are only in the log of Cloudflare. The browser sends no reports | No tracking, and nothing of a board can get into them | A mistake that only happens in a browser is not noticed unless somebody writes |
| 107 | Something without an end goes 10,000 times farther than what the user sees when the code runs, and is marked `endless` | Its end is never seen, its middle stays exact, and "Show everything" can leave it out | After zooming out 10,000 times the end can be seen, until the code runs again |
| 108 | `npm run deploy` for visitors refuses to start until the legal texts have a contact, an operator and a day | They are drafts, and nobody should publish them by mistake | – |
| 109 | A guest has 2 boards and an account 25. The app asks before a new board is made, and never after somebody has worked on it. What is there above a limit always opens, changes and saves | Boards of guests are the ones that get lost, and an account costs little. A limit must never cost work | The app counts the boards of a guest, so whoever wants more can have them, in their own browser |
| 110 | Lessons and examples are read-only for guests and for full accounts. With room, the first change makes a board of one's own | Otherwise a guest with two boards could not try a lesson | Moving a slider in a lesson makes a board too, when somebody is signed in |
| 111 | All frames of a board together draw at most 4,000 objects and 1,000,000 points. A frame that would draw more fails, says so and keeps its last picture | Before, a board with too much was only refused when it was shared, or stopped a phone | Four large clouds side by side need fewer points each |
| 112 | What a frame draws from 20,000 points on is built in parts of 30 ms where there is no graphics card, with an outline of the object and how much of it is done | A million points took 15 seconds, in which the page did not answer. The owner prefers to wait and see what is happening | The picture before a zoom stays, a little blurred, until the new one is ready |
| 113 | An account can share 3 boards at a time, also counting those in the trash. What is shared already can always get an update. The owner decided it on 27 December 2026, and subscriptions will allow more later | One board with a million points in 3D takes up to 15 MB, and files are the only thing that costs money after the free amount | Whoever wants to share a fourth board makes one private first, and its link stops working |
| 114 | A shared board also works in a frame without an origin of its own, and its page names an address of oEmbed. So a pasted link becomes the board in WordPress | People paste links and do not write HTML. The frame that WordPress makes has `sandbox="allow-scripts"`, and there a page may only load what says that everybody may | Our scripts, the files of Python and the shared boards can be loaded by every page. Links out of the board do nothing in such a frame |
| 115 | The worker that waits answers the questions of the editor: which names fit, what a call needs, what a name means, and mistakes. The one that runs code never does | A question cannot stand before a run or a slider, and no code of a board has ever run where the text of a board is read | Without a spare worker there is no help for a few seconds, for example after Stop. Then the editor has the short list that it knows alone. The memory of that worker grows from 43 to 62 MB, but only when somebody writes code |
| 116 | Jedi reads the text of the code, but not NumPy. NumPy and 15 modules of Python are asked directly, in the same worker | Jedi needs seconds and 13 MB to read NumPy, and does not learn from it that `np.array(...)` is an array. Asked directly, they know their real arguments | Our own code decides which name is meant, in `sandbox/editor/_help.py` |
| 117 | A run sends back what its variables are, such as `array, 3 × 2` or `int, 5`, and never what is in an array or a text. The helper makes an empty array of the same shape from it | The editor knows the members and shapes, and the two workers share nothing | A value of a class that the user wrote is known from the text only |
| 118 | SciPy, SymPy, pandas and scikit-learn are not loaded for a question. Their names, arguments, descriptions and what a call gives are in one file for each, in `sandbox/editor/packages`, and the browser loads a file when the code imports the package | The packages need up to 90 MB of memory and 4 to 7 seconds in a worker that otherwise waits. The files need 59 to 126 KB each and 1 to 2 MB of memory | `node scripts/package-help.ts` has to write them again after an update of Pyodide, and a test says when. When a function can give more than one type, the editor knows no members of it before a run |
| 119 | A name that nobody defined gets a hint, and only a mistake that stops Python from reading the code gets an error | The check can be wrong about a name, for example with `exec` | A real mistake in a name is quieter than it could be |
| 120 | The Python that visitors load has no lines with only a comment. They stay empty, so that the numbers of the lines are right | 5 KB less for everybody, which is more than the help of the editor adds to the first load | – |
| 121 | MathJax turns a formula into outlines, and we draw them ourselves like everything else. It loads with the first formula | A formula can lie behind an area or a surface, and the board, the 3D space, a picture and a file all show the same | A download of 330 KB with the first formula. A screen reader gets the texts from a list that nobody sees |
| 122 | In 3D each text is painted once, all of them on one sheet, and the graphics card copies it from there | Measured with 200 texts at a pixel ratio of 2: 5.4 ms for a picture, and 3.8 ms with outlines as triangles. But a new text takes 1 to 5 ms and not 15 to 94 ms, and small letters are sharper | With 2,000 texts triangles are faster, 5.8 ms and not 7.8 ms. A text larger than 256 pixels is stretched |
| 123 | Formulas have the font STIX Two, and words Geist. The owner chose it on 27 December 2026 from three fonts in real lessons. Words can also have the font of formulas or that of code, and be bold or italic | It looks like print, and its lines are stronger than those of Computer Modern | Formulas and words next to each other differ. `font='serif'` makes them equal |
| 124 | A text lies on everything in its 2D frame, except on an area that the code draws after it and that covers it | The order of the code decides, as for everything else, and a line never hides a text by accident | A curve cannot hide a text |
| 125 | The background of a text hides 80% of what is behind it, and the code can say another part | The owner did not want a solid one. A line that goes on behind a text still shows | – |
| 126 | One place decides where all texts of a frame are: first the fixed ones and the corners, then the legends, then the texts that look for a free side, and the numbers of the axes last. A number that would touch something is left out | Nothing lies on something else, and tests compare the boxes of what was really drawn | A text looks for another side only when nothing moves, so for a moment it can lie on something |
| 127 | MathJax runs in the page and not in a worker, and gives up a formula after 0.4 seconds | A usual formula takes a few milliseconds, and the result is there in the same picture | A hostile formula stops the page for up to 0.4 seconds, once |
| 128 | The board copies a formula from a sheet when two pictures after each other had it in the same size and colour | Filling the outlines of 200 formulas took 18 ms for each picture, and copying them takes 6 ms | One more sheet of 16 MB in the memory of the graphics card, only when a board has formulas |
| 129 | We define the short commands that many people write and that MathJax only has in larger packages, such as `\R`, `\bm`, `\degree` and `\argmax` | A formula cannot define commands, so its author could not help themselves. The packages have commands that define others | A list of about 40 commands to keep |
| 130 | A text has its size in the drawing. `size` counts in pixels at 100%, where 50 are one unit, and a text at a point grows with every zoom: of the board, of its frame and of the camera. One in a corner belongs to that corner of the frame: it grows with the frame and leaves the window with it. `fixed=True` keeps the size on the screen, and in a corner such a text stays in the visible part of the frame. The owner asked for it on 27 December 2026: a text with the same size in every zoom was only a sticker | A text is an object like all others, and lessons look the same at every size | On a phone the texts of two frames beside each other are small until one zooms in. Base vectors do not change the size, because in a chart they only say where a year or a gram is |
| 131 | Numbers and names of axes and legends keep their size on the screen, and stay in the visible part of their frame. A setting lets them grow with their frame | They are a ruler: closer up, finer numbers come. The owner wanted the choice | The numbers of the board itself never grow |
| 132 | While something moves, formulas and texts in 3D are stretched copies, and as soon as all is still they are drawn sharp in their own size | In a zoom every text has another size in every picture, and drawing 200 formulas takes 18 ms | For a moment a text is slightly blurred |
| 133 | A formula that takes too long gets one more chance, the first five of them | The limit against hostile formulas also counts the start of MathJax. On a busy computer a small matrix was refused | Hostile formulas can stop the page a few times more, for up to 0.4 seconds each |
| 134 | The numbers in the code are the coordinates of the frame. First comes the mapping, then the base vectors. Lines, areas and surfaces bend with the grid, and an arrow is straight between the places of its two ends. A negative r lies on the opposite side, and in spherical coordinates θ goes around and φ comes down from the z axis. The owner saw this rule with four pictures and said yes on 28 December 2026 | One sentence says what every function means | Books on physics have θ and φ the other way round. The panel shows a small picture of the angles |
| 135 | The sandbox applies the mapping, so a scene has places in the plane or in space, whatever the coordinates are | Renderers, picking, export and shared copies know nothing about coordinates. Breaks are looked for after the mapping, where one sees them | When the coordinates change, the code runs again |
| 136 | A graph has the coordinate that a book draws as its height: `plot` is r over θ, and `plot_surface` in spherical coordinates is r over θ and φ. Points and fields have the order of the coordinates, such as (r, θ) | `plot('1 + cos(theta)')` is what everybody writes | The order of a graph and of a point differ in polar frames |
| 137 | Functions for circles, right angles and other shapes say why they do not work in a bent frame. A switch of the frame, "Bend shapes too", draws them anyway | A bent circle is no circle. The owner wanted both | One more switch |
| 138 | An own mapping is code. Only Python in the sandbox reads its formulas, it starts by itself only when the user wrote or ran it, and it has its own message when it fails | The same rule as for all code of a board, see decision 23 | A frame of a stranger has no grid until one runs it |
| 139 | The way back from a pixel is a formula for the systems that we know. For an own mapping Python calculates it, and gives all answers where the mapping folds | Exact where it can be. Phase 20 needs it for dragging | It searches in the part that the grid shows |
| 140 | All lines of a bent grid are sampled in one go | An own mapping is asked 7 times and not 49. One question takes nearly as long for one point as for a thousand | – |
| 141 | A line or a band without an end goes to where one stops seeing it, and the app decides that and not Python | On a logarithmic axis 10¹² can be nearer than the border, and a line that Python made that long has rounding errors near zero | – |
| 142 | The board file has version 3. A frame can have `coordinates`, and one without them has straight axes. Files of version 2 are refused | There is no data migration | – |
| 143 | A picture of bent cells counts as a tenth of its pixels for the limit of points | The code asks for cells and not for pixels, and a picture costs much less than points | A run can have about 20 MB of them |
| 144 | Bent grids are drawn on the same WebGL layer as curves, each in a cell of its own below the areas | With strokes, four frames took 14 ms for a picture and the slow ones 20 ms. Now it is 8 and 10 ms | A frame needs two places on the layer. Without a graphics card they are strokes |
| 145 | A drag writes only the numbers of a point again, in their place in the line. Everything else in the code stays as it is. A name of a slider moves the slider, and what the code calculates does not move, but says why | The code belongs to the user, and an app that writes it anew would lose comments and habits | A point such as `2*a` cannot be dragged |
| 146 | The board changes once, when the pointer lets go. Until then only the picture shows the new place, and Python runs only when something else depends on it | One drag is one step of undo, and a page that closes loses only the drag. It also stays fast beside 100 curves | The object and the code differ for as long as the drag takes |
| 147 | In space a point moves in the plane of the floor that goes through it, and with Shift along z. A finger has a button for that. A shadow and lines down to the floor show where it is | A pixel is a line in space, so one direction has to be fixed, and the floor is what one sees | When one sees the floor from the side, only Shift moves the point |
| 148 | The tool for a vector takes two clicks and adds it with the second one. The start of an arrow moves the whole arrow. A point lies 20 pixels above the middle of a finger. Decided by the owner after a trial on 28 December 2026 | Fast with a mouse, and the tip can be seen beside a finger | – |
| 149 | In a frame with an own mapping nothing is dragged or placed | Only Python knows the way back there, and it would be asked for every movement | The object says so. The idea is in the backlog |
| 150 | On a shared board a point whose place is a slider can be dragged, and everything else moves the view | A visitor changes no code | The page trusts the line numbers of the shared copy, and at worst a slider moves that does not fit |
| 151 | The hidden canvas keeps its curves, arrows, points and bent grids until one of them, its place or the size of the board changes | Among 100 curves a picture of a drag took 16 ms, because every picture brought all curves to the graphics card again. Now it takes 6 ms | A changed object must be a new one, as everywhere in a scene. A polar grid is made for each picture, so a board with one draws everything again |
| 152 | The code of an animation runs once. It gives everything that is there at any moment, and a timeline: for each thing its states with their times and the ways between them. `pictureAt` in `src/core/board/film.ts` makes the picture of a moment from that alone | The picture is the same forwards, backwards and after a jump, and a shared board plays without Python | What depends on more than its two ends, such as a moving wave, needs `change`, which draws many pictures |
| 153 | The timeline is checked like a scene, by `isTimeline`, also in a shared copy. Its times must go up, and every state must point to an object that is there | A copy can come from a stranger. An endless or damaged timeline is refused, and does not have to be survived | – |
| 154 | Short methods say what changes, such as `v.to(...)` and `v.move(...)`, and `play` gets them. What gives numbers keeps doing that, and its drawing gets a name with `with drawing() as area:`. Decided by the owner on 28 December 2026 | The code reads like what it does, and `size = fill_determinant(...)` stays a number | Two ways to get a name. When code moves a number, the message says how to write it |
| 155 | Curves turn into each other in three ways: over the same x for two graphs, point by point when both have the same number of points in each part, and otherwise along their length. A break of one graph goes to the nearest break of the other, and a break that only one has divides both | No line goes across a pole at any moment | A part that only one curve has appears or disappears by its transparency |
| 156 | Colours change in OKLCH: lightness, strength and hue evenly | In RGB the way from blue to yellow is grey in the middle | The way between opposite colours goes through a third one |
| 157 | All frames of a board share one time, and the board shows its end until somebody plays it. It plays by itself once after Run. A setting has "also in shared boards" and "never". Whoever wants less motion gets steps in place of it. Decided by the owner on 28 December 2026 | Pictures, the list of boards and a board that was just opened show the result | The moment is not a part of the board, so a reload shows the end again |
| 158 | At another moment than the end nothing can be taken with the pointer, and what an animation has moved cannot be dragged | Its place there is not the one in the code | Only the code can move it. The object says so |
| 159 | Points in the middle of a straight piece are left out before they go to the graphics card. No point lies more than a tenth of a pixel beside the line | The card gets about a tenth of the points of a smooth curve. 100 changing curves take 10 ms and not 16 | The path in an SVG has fewer points too |
| 160 | While something moves, a formula whose colour changes is copied in the nearest of 32 steps for red, green and blue, and a turned one is copied too. At rest both are drawn exactly | Each picture had to paint all of them twice, and 100 took 24 ms | – |
| 161 | A film brings its own functions, so the maths between two pictures loads with the first animation. The player and the sliders load when they are first shown, and the requests to our API when the server is asked for something | The start of the board had 199.3 of 200 kB of code before this phase, and would have had 211. It has 198.9 now | The first animation waits for one more file |
| 162 | A formula turns into another one sign by sign. What both have moves in rows as long as possible, then what the author named in `pairs`, and then single signs become others of their kind. The rest fades | A reader follows the letters, as on a blackboard | Signs that only look the same can swap. `pairs` settles it |
| 163 | Filled outlines turn into each other island by island, and holes stay holes. Closed shapes with the same few corners go from corner to corner, and a part without a partner near by fades. Points that both lists have stay, the others fade, and a way that gets longer keeps its corners | A bar stays a bar, a rectangle never turns over, and data stays where it was measured | A shape with more than 12 corners goes along its length |
| 164 | `space`, `view` and `camera` are objects with methods, and code that uses them cannot give their names to something else. Decided by the owner on 28 December 2026 | `space.to(...)` reads like what it does | Old code with a variable `view` works, as long as it never uses the object |
| 165 | The space of a frame goes from one matrix to another as a turn and a stretch, and straight when the change has real eigenvalues or the code says `straight=True` | Halfway a rotation is a rotation, and eigenvectors stay on their lines | Two matrices of different orientation pass through a flat plane, which is what the lesson about the determinant shows |
| 166 | What an animation does with a frame is never saved. `src/store/shown.ts` has the frames of a moment, and everything that draws or picks asks it | A look around works at every moment, and nothing of an animation gets into a board | A new part of the app that draws must ask there too |
| 167 | Axes bend like a fan that closes, in up to 48 stages that are calculated before it plays | Nothing folds, and every moment needs no Python | It is the largest kind of animation: 2 MB for three curves in a shared copy |
| 168 | The form "Animate" writes the same line of `play` that one would write by hand, and the board shows it at once | There is only one kind of animation, and the form teaches the code | A step is deleted and made again. The form does not change it |
| 169 | A step of a lesson plays by itself once when one comes to it, and it ends exactly at the picture that its sliders describe. A test compares both for every step | Who has asked for less motion sees the same lesson, and a slider begins where the animation ended | An animated step runs its code for every stage, so it has 12 to 40 of them |
| 170 | All lessons except the one about quadrics have animations. Decided by the owner on 28 December 2026: "animation can make it easier to understand difficult concepts" | – | A changed lesson needs a look at the moments in between, too |
| 171 | The signs of a formula that changes are copied from the same sheet as whole formulas, one by one. Only what turns into another sign is filled | 50 changing formulas in 3D had slow pictures of about 20 ms, and nearly all of that was the graphics card filling outlines | While it moves, a sign lies between whole pixels and is a little softer. At rest it is sharp |
| 172 | The slanted grid of a space that moves is drawn on the WebGL layer, like the bent grids of decision 144. Horizontal and vertical lines stay rectangles on whole pixels | As strokes they took a fifth to a quarter of each picture | Such a frame needs two places on the layer |
| 173 | A formula that one writes is a row of signs (`row.ts`), and its meaning is a tree that is read from it (`tree.ts`). Both are pure code of our own | A cursor needs places between signs and formulas that are not finished. Dragging, Python and the comparison of two formulas need the meaning. MathLive has a cursor, but no parts to drag, and it is 268 KB with its fonts | Two forms of the same formula. Tests take 500 random ones through both |
| 174 | The trial of the formula editor is a build of its own beside the app, and the build for visitors leaves it out | As one more page of the app it split the code of the board into 36 files instead of 32, and the board started 0.4 seconds later | Its code is loaded twice by somebody who opens both, which only happens on the preview |

## Limits

| What | Limit |
|---|---|
| Frames per board | 100 |
| Code per frame | 50 KB |
| Board file | 512 KB |
| Python run | 10 seconds, and 60 seconds to download packages |
| Objects per run | 2,000 |
| Points per run | 500,000. In an animation, those of all its states together |
| An animation | 10 minutes, 500 steps, 20,000 states of all things together |
| Characters in one formula | 5,000 |
| Characters in all formulas of a run | 50,000 |
| Levels in one formula, such as fractions in fractions | 10 |
| Zoom of the board, in pixels per unit | 0.000001 to 1,000,000 |
| Boards of a guest | 2, counted by the app in this browser |
| Boards per account | 25, and as many again in the trash. The server counts them |
| Older versions per board | 10 |
| Days in the trash | 30 |
| Saves in ten minutes | 40 |
| Folder name | 60 characters |
| Frames inside each other | 10 |
| A formula of an own mapping | 300 characters |
| Rounds of tools for one question to the assistant | 5 |
| Connected apps per account | 20. With more, the one that was not used for the longest time goes |
| Days until an unused app has to ask again | 30 |
| Sign-ins and new tokens of apps per account | 60 a day |
| Requests of all apps of an account | 120 a minute, apart from those of the browser |
| Data of a board | 10 tables, each with 10 MB, 100,000 rows and 100 columns |
| Characters in a cell | 200. What is longer is cut, and the preview says so |
| Data of an account | 50 MB |
| Boards of an account, with older versions | 20 MB when they are compressed |
| What one account can write in a day | 5,000 rows of the database |
| Data shared with a board | 5 MB when it is compressed |
| Parameters per frame | 50 |
| Largest coordinate | 1e12 |
| Shared boards per account | 3 at a time. Together they have at most 200 MB, which three cannot reach |
| What a board draws, all frames together | 4,000 objects, 1,000,000 points, 50,000 characters in formulas. The same for a shared one, whose copy has at most 16 MB when it is compressed |
| Each picture of a shared board | 700 KB, 2,000 pixels a side |
| Text about a shared board | 300 characters |
| Reports | 500 characters, 5 a minute for one address, 20 for one board |

These are starting values. Those of a board, and how many boards an account has and shares, live in `src/core/board/limits.ts`, the others of an account in `worker/platform`.

## Needed from you

| When | What |
|---|---|
| For the first deploy | The steps in [accounts.md](accounts.md). Steps 1 to 9 are free and need no payment card |
| Before the next deploy | R2, step 10 in [accounts.md](accounts.md), which asks for a payment card also for the free amount |
| When you want it | The login in front of the preview, step 11 in [accounts.md](accounts.md) |
| Before a board can get into the gallery | You as the administrator, step 12 in [accounts.md](accounts.md) |
| Before Claude can be connected | `npm run deploy` for visitors. The preview is behind a login, which Claude cannot pass |
| Before visitors get it | Terms of use and a privacy policy checked by a lawyer in your country, a contact address, and who runs the app, see [legal.md](legal.md) |
| When more than 5 people a day sign in by email | The Blaze plan of Firebase. Decided on 25 December 2026: stay free until then |
