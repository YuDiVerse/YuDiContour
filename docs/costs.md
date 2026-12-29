# Running cost

Prices were read on 23 December 2026, those and the limits of Cloudflare and Firebase again on 24 December, and those of R2 on 25 December, from the pages linked below. Check them again before you rely on them.

## Summary

| Active users per month | Cloudflare | Firebase | Total per month |
|---|---|---|---|
| 100 | $0 | $0 | **$0** |
| 1,000 | $0 | $0 | **$0** |
| 10,000 | $5 | $0 | **about $5** |

Add a domain name, which is billed yearly. AI costs you nothing, because users pay their provider directly. GitHub Actions costs nothing, because nothing runs there by itself.

You may choose the $5 plan at launch anyway. On the free plan the API stops answering when a daily limit is reached. The paid plan removes the daily limits and extends database recovery from 7 to 30 days.

## Assumptions

What each action costs is measured, see [Boards](#boards-phase-10) and [Measured in the preview](#measured-in-the-preview-phase-15). How much people do is still an estimate, because nobody but the owner uses the app yet. Replace it with the numbers of the status page after the launch. One active user has in a month 8 sessions, 120 saves, 40 uploads of a picture, 80 looks at the list, 24 boards that open from the server, 10 views of shared boards, 2 visits of the gallery, 2 boards that are shared or updated, 5 boards and 10 older versions of each.

| Per active user and month | Amount | Based on |
|---|---|---|
| Worker requests | 370 | 290 API, 30 for views of shared boards and 50 for the gallery |
| D1 rows written | 310 | 2 for each save, 1 for each picture, 1 more when an old version goes, 4 for each board that is shared |
| D1 rows read | 2,100 | 7 for each save, one for each board in the list, and about 200 for each visit of the gallery |
| D1 storage | 110 KB | 55 documents of 2 KB compressed. Our examples have 0.5 to 1 KB and the lessons 1.4 to 2 KB |
| R2 storage | 700 KB | 5 pictures of 33 KB, each in both themes, and 2 shared boards of about 200 KB. The size of a shared board is an estimate: it has three pictures and everything that its code drew. 100 KB of data, see [Data](#data-phase-14) |
| R2 uploads | 48 | One for each 5 minutes of work on a board, one when somebody leaves it, and 4 for each board that is shared |

| Limit | 100 users | 1,000 users | 10,000 users | Free limit |
|---|---|---|---|---|
| Worker requests per day | 1,230 | 12,300 | **123,000** | 100,000 |
| D1 rows written per day | 1,030 | 10,300 | **103,000** | 100,000 |
| D1 rows read per day | 7,000 | 70,000 | 700,000 | 5 million |
| D1 storage | 11 MB | 110 MB | **1.1 GB** | 500 MB per database |
| R2 storage | 70 MB | 700 MB | 7 GB | 10 GB |
| R2 uploads per month | 4,800 | 48,000 | 480,000 | 1 million |

**The first limit is the storage of D1**, at about 4,500 active users who have all their older versions. Requests follow at about 8,000 and written rows at almost 10,000 on an average day. Busy days can be three times the average, so plan the move to the paid plan at about 3,000. It includes 5 GB, 50 million rows written and 10 million requests a month, well above the 3.1 million rows and 3.7 million requests at 10,000 users.

## Traffic

The first visit downloads about 9 MB for Python with NumPy, if the host compresses the WebAssembly file, and 16 MB if not. At 10,000 new visitors that is 90 to 160 GB. The other packages are downloaded when code imports them: SciPy 14 MB, scikit-learn 4 MB more, SymPy 5 MB, pandas 5 MB. The help of the editor adds 1.7 MB for Jedi and 10 KB of our own, only when somebody puts the cursor into the code. What it says about a large package is 59 KB for pandas, 86 KB for scikit-learn, 105 KB for SciPy and 126 KB for SymPy, only when the code imports it. The largest file has 13.4 MiB, below the limit of 25 MiB. A release has 53 MB in about 200 files, and 1.6 MB of them are the still pictures of the start page, the examples and the lessons.

Python also loads ahead on the pages without a board, 1.5 seconds after the page is there, so that the first example moves at once. So a visitor who only looks around downloads it too. It does not happen when the browser saves data, on a mobile connection, or on a small machine.

- On Cloudflare static files are free and unlimited, and there is no charge for data transfer. Cost: **$0**.
- On a host that charges for transfer this would be the largest item on the bill. At an example price of $0.10 per GB it is $9 to $16 a month.

Uploads are small: about 2 KB per save and 33 KB per picture.

## Prices used

| Service | Free | Paid |
|---|---|---|
| Workers | 100,000 requests a day, 10 ms CPU each | $5 a month with 10 million requests, then $0.30 per million |
| Static files | Free, 25 MiB per file, 20,000 files | Free, 100,000 files |
| D1 | 5 million rows read and 100,000 written a day, 500 MB per database | 25 billion read and 50 million written a month, then $1 per million written |
| R2 | 10 GB, 1 million writes, 10 million reads a month | $0.015 per GB, **$0.0185 from 1 January 2027**, and from 15 March 2027 for a subscription from before. $4.50 per million writes, $0.36 per million reads. Deleting is free |
| Access, for the preview | 50 users | Not needed |
| KV, for the tokens of connected apps only | 100,000 reads and 1,000 writes a day, 1 GB | 10 million reads and 1 million writes a month, then $5 per million writes |
| Firebase sign-in | 50,000 active users a month | $0.0055 per user after that |
| Firebase email link | **5 emails a day** on Spark | 25,000 a day on Blaze |

## Accounts (phase 9)

Rows as the database engine of Cloudflare counts them on this computer, for each user. Visitors without an account ask the API nothing, so they cost nothing.

| Action | Worker requests | D1 rows read | D1 rows written | Requests to Firebase |
|---|---|---|---|---|
| Make an account | 2 | 2 | 2, one is the index | 1 |
| Open the account page | 1 | 1 | 0 | 0 |
| Change the name | 1 | 3 | 1 | 0 |
| Open the AI key of this browser, once for each page that shows the assistant or the account | 1 | 2 | 0, and 1 the first time | 0 |
| Delete the account | 1 | 1 | 1 | 1 |

With one new account and 8 visits of the account page in a month for each active user, 10,000 users need about 100,000 requests a month, which is 3% of the free amount, and 20,000 written rows, below 1%. A row has about 300 bytes, and 64 more with the secret for AI keys. If every active user opens the assistant on ten pages a day, 1,000 users need 10,000 more requests a day, a tenth of the free amount, and 20,000 read rows, below 1%. The database keeps an account for as long as the user wants it.

**The first limit is the email.** Spark sends 5 links a day for all users together. The app then says so and offers Google and GitHub. Cost: **$0**, because Spark has no payment card.

At any limit the app keeps working, because every board is in the browser first.

## Boards (phase 10)

Counted by the database engine on this computer. `tests/worker/boards.test.ts` fails when one of these numbers gets larger. Each action is one request to the Worker.

| Action | D1 rows read | D1 rows written | R2 |
|---|---|---|---|
| Make a board | 5 | 2 | – |
| Save | 9 | 2 | – |
| First save of a session, which keeps the version from before | 12 | 2 | – |
| The same when the board has 10 older versions | 33 | 3 | – |
| Open a board from the server | 3 | 0 | – |
| The list | 1 for each board, and 1 | 0 | – |
| Upload a picture | 6 | 2 | 1 write |
| Move to the trash | 5 | 3 | – |
| Delete for ever, with 10 older versions | 51 | 13 | 1 deletion, free |

- **A save waits** for a pause of 5 seconds, or 30 seconds while somebody goes on, with 20 seconds between two saves. A browser test changes a board every 4 seconds for ten minutes and counts **19 or 20 saves**. The code allows at most 40 in ten minutes.
- **One account can write 5,000 rows a day**, and has room for 20 MB of boards with their older versions. Eight hours of work without a break are about 4,000 rows. So nobody uses up alone what everybody shares: the free 100,000 rows a day and the 500 MB of the database. Every tenth save counts for ten, because counting is a written row too. That is the row that some numbers in the table have more than the action itself needs.
- **Looking at another tab and back** asks for the list again, at most every 15 seconds. A look that comes sooner gets it when that time is over. With 25 boards and as many in the trash that is 51 rows, so 100 times a day are 5,100 of the 5 million rows. Moving the view of a board sends nothing.
- **An account has 25 boards**, and as many again in the trash. It had 200 until phase 16. The count costs no more than before: a new board reads the boards of its own account, so now at most 50 rows in place of 400. The space was limited by the 20 MB already, and the pictures are now. A full account needs at most 20 MB of the database, 50 MB of pictures and 50 MB of data.
- **The trash** is emptied by one run of the Worker a day for each place. The account can have 5 such schedules on the free plan. With the weekly copy, the preview and the site use 4 together.
- **Processor time.** The free plan gives 10 ms for each request. Checking a usual board of 18 KB takes less than 1 ms on this computer, and one of 498 KB takes 16 ms, so Cloudflare can refuse a few of the very largest ones. Such a board stays in the browser, and the paid plan has no such limit.
- **The worst case for R2.** It is the only service here that costs money after the free amount instead of stopping. The free Worker plan stops after 100,000 requests a day, so nobody can upload more than 3 million times in a month, which costs $9. An account has room for at most 50 pictures of 1 MB, one for each board, also for those in the trash.

Cost: **$0** up to about 3,000 active users.

## Shared boards (phase 11)

Counted in the same way. `tests/worker/shares.test.ts` fails when one of these numbers gets larger.

| Action | Worker requests | D1 rows read | D1 rows written | R2 |
|---|---|---|---|---|
| Share a board | 1 | 22 | 5 | 4 writes |
| Update what others see | 1 | 13 | 3 | 4 writes |
| New link | 1 | 5 | 3 | – |
| Make it private | 1 | 8 | 2 | Deletions, free |
| **A visitor opens a shared board** | 3: page, board, picture | 3 each | 0 | 2 reads, or none when the data centre has them |
| A page of the gallery | 1, and one for each of up to 24 pictures | about 100, and 3 for each picture | 0 | up to 24 reads |
| A search in the gallery | 1 | 1 for each approved board | 0 | – |
| A report | 1 | 5 | 1 | – |
| **Somebody pastes a link into another page** (phase 16) | 2: the page and the answer of oEmbed | 3 each | 0 | – |
| Somebody with an account copies a shared board (phase 16) | 1, before the usual ones of a new board | 1 for each board, and 1 | 0 | – |
| The share window of a shared board, with its picture (phase 16) | 1 | 3 | 0 | 1 read, or none when the data centre has it |

- **A shared board that many people open** is the first thing that can use up a day. 100,000 requests are about 33,000 views. After that the API and the shared pages stop until midnight UTC, and the app itself and its boards go on, because they are static files and in the browser. The paid plan has no such limit, and a million views cost about $0.90 there.
- **Every view asks the Worker**, so that a link that is off is off at once. The files behind it are kept by the data centre of the visitor for a day, which saves reads from R2. They have a random name for each copy, so nobody gets an old one.
- **A search reads all approved boards**, because it looks for a part of the title. With 1,000 of them 5,000 searches a day are free. Then it needs another kind of index.
- **The worst case for storage.** An account can share 3 boards at a time. One can have at most 18.6 MB, and 23.6 MB with its data, so an account can fill about 74 MB (in millions of bytes). That is why it takes 135 accounts that want to do harm to fill the free 10 GB, and each further one costs $0.0014 a month. An administrator can block them. With three usual boards of 0.2 MB each, more than 15,000 accounts fit into the free amount. Until 27 December 2026 it was 50 boards and 200 MB together. The second limit is still there and counts again when an account can share more, for example with a subscription.
- **One visitor** gets at most 900 requests a minute for shared boards, because a whole school can have one address. This limit is counted inside the Worker, so refused requests use up the free 100,000 too. One computer can use up the day in less than an hour, and the API stops then. It costs nothing, and the boards in the browsers go on. A rule of the Cloudflare firewall stops it earlier, see step 14 in [accounts.md](accounts.md).
- **oEmbed** (phase 16). WordPress asks twice when somebody writes a post with the link, and keeps the answer for a day or longer. After that each reader of the post is a visitor of the board, with the 3 requests above. Active users who share 2 boards a month, and each of them is pasted twice, make 8 requests a month. For 1,000 users that is 270 a day, a quarter of a percent of the free 100,000, and 800 rows. For 10,000 users it is 2,700 requests a day. It stops where all shared boards stop, at the end of the free day, and costs $0.0008 a day on the paid plan. Pasted links share the limit of 900 requests a minute for one address, because the servers of a large service come from a few.
- **Copying a shared board** asks for the list of the account first (phase 16), because a browser that has never seen it does not know that the account is full. An account has at most 25 boards and 25 in the trash, so that is one request and at most 51 rows. If every active user copies 2 boards a month, 1,000 users make 67 requests and 3,400 rows a day.
- **Reports** are limited to 5 a minute for one address and 20 for one board.

Cost: **$0** up to about 3,000 active users, as before.

### How much storage a shared board takes (phase 16)

Measured with `packScenes` on random points, which cannot be compressed well. Each copy also has three pictures of about 0.1 to 0.2 MB together. "Fit" is how many of them the free 10 GB of R2 hold when there is nothing else, and the last column is what 1,000 more of them cost at $0.0185 per GB, the price from 1 January 2027.

| Shared board | Its drawing | With pictures | Fit into the free 10 GB | 1,000 more, each month |
|---|---|---|---|---|
| A usual one: some curves, 1,000 points | 0.006 MB | about 0.2 MB | 47,000 | $0.004 |
| A cloud of 200,000 points, the most until phase 16 | 1.4 MB | 1.6 MB | 5,900 | $0.03 |
| Curves with 1,000,000 points | 5.4 MB | 5.6 MB | 1,700 | $0.11 |
| A flat cloud of 1,000,000 points | 7.1 MB | 7.3 MB | 1,300 | $0.14 |
| The same in 3D | 10.6 MB | 10.8 MB | 880 | $0.21 |
| In 3D with a colour for each point, the largest there is | 14.4 MB | 14.6 MB | 650 | $0.28 |
| An animation of a vector and two curves (phase 21) | 0.12 MB | about 0.3 MB | 31,000 | $0.006 |
| A surface that moves for five seconds, with 60 pictures (phase 21) | 2.6 MB | 2.8 MB | 3,500 | $0.05 |
| A step of a lesson with 40 stages in two frames (phase 22) | 0.13 MB | about 0.3 MB | 31,000 | $0.006 |
| Straight axes that become round, with three curves (phase 22) | 2.0 MB | 2.2 MB | 4,500 | $0.04 |

An animation has all its states in the copy, within the same limits of 1,000,000 points and 16 MB. Playing it asks for nothing more, because the browser of the visitor makes every picture.

What a board draws is only stored when it is shared. A private board is its code and its sliders, 2 KB in D1, and Python draws it again. So the size of the drawing costs nothing for the boards of an account. Reading and sending the copies to visitors is free on Cloudflare, whatever their size.

## Connected apps (phase 13)

Counted in the same way. `tests/worker/connections.test.ts` and `mcp.test.ts` fail when the writes get more.

| Action | Worker requests | KV reads | KV writes | D1 rows written |
|---|---|---|---|---|
| **Sign in with an app** | about 6 | 2 | **3** | 3 |
| **A new token**, every 8 hours of use | 1 | 2 | **2** | 1 |
| Each request of the app, such as one tool | 1 | 1 | 0 | 0, and 1 once an hour |
| Make or change a board | 1 | 1 | 0 | 2 |
| Disconnect | 1 | 0 | 0, and 1 list with 2 or more deletions | 1 |

- **KV writes are the first limit.** An app that is in use all day needs 3 new tokens, so 6 writes. The free 1,000 are enough for about 160 such apps, or for 330 sign-ins on one day. After that nobody can connect an app or get a new token until midnight UTC, and everything else goes on. The paid plan has a million writes a month, which is 5,500 apps in use all day.
- **A token lives for 8 hours** to save writes. With the usual hour it would be 24 new tokens a day in place of 3. It is safe, because each request looks into D1 whether the app is still connected.
- **One user** gets at most 60 sign-ins and new tokens a day, so at most 120 writes. A stranger causes none: apps cannot register, and apps with keys of their own are refused, because the library would keep a mark of each signature in KV. A test counts it.
- **A tool** takes 1 to 2 ms of the processor on this computer for a usual board, and 10 ms for one with 100 frames. The free plan gives 10 ms.
- **The Worker** has 305 KB compressed with the library for MCP, the one for OAuth, the functions and the examples. The free limit is 3 MB.

Cost: **$0** up to about 160 apps that are in use all day.

## Data (phase 14)

Counted in the same way. `tests/worker/data.test.ts` fails when one of these numbers gets larger. The numbers are for a board with one table.

| Action | Worker requests | D1 rows read | D1 rows written | R2 |
|---|---|---|---|---|
| Send a table to the account, once | 1 | 3 | 2 | 1 write |
| Make a board with it | 1 | 9 | 5 | – |
| Save a board that has it | 1 | 14 | 3 | – |
| Get it on another device, once | 1 | 2 | 0 | 1 read |
| A visitor runs code with shared data | 1 | 3 | 0 | 1 read |
| The daily cleaning | – | all tables and their uses | 1 for each that goes | Deletions, free |

- **The amount is an estimate**: one active user of five brings two tables, each of 250 KB when it is compressed. That is 100 KB for each user, so 10 MB for 100 users, 100 MB for 1,000 and 1 GB for 10,000. The free 10 GB hold it together with the pictures.
- **An account has room for 50 MB** of compressed data with all boards and older versions, and the code refuses more. A table has at most 10 MB and 100,000 rows, and a shared board 5 MB of data. 50 MB cost less than a tenth of a cent a month.
- **The same table is stored once** for an account, because its name is the hash of its bytes. It goes away one hour after the last version of a board that uses it, with the next daily cleaning. In a full account it goes at once when a new table needs the room, and that only reads the rows of this account.
- **The daily cleaning reads every table.** With 10,000 users these are about 4,000 tables and their uses, below 1% of the free rows.
- **The data that everybody has** is in the static files, so it costs nothing.

Cost: **$0** up to about 3,000 active users, as before.

## Measured in the preview (phase 15)

6,000 requests from one computer on 25 December 2026, 14 in each second for seven minutes. All of them got the right answer. The times are from the computer to Cloudflare and back, and the processor times are from the log of the Worker, which showed 860 of them.

| Request | Half within | 99% within | Processor, half | Processor, 99% | Processor, most |
|---|---|---|---|---|---|
| Start page, a static file | 20 ms | 45 ms | None | None | None |
| Page of a shared board | 58 ms | 90 ms | 0 ms | 7 ms | 8 ms |
| Content of a shared board | 54 ms | 85 ms | 1 ms | 5 ms | 8 ms |
| Picture of a shared board, 18 KB | 54 ms | 85 ms | 1 ms | 3 ms | 6 ms |
| Gallery | 48 ms | 62 ms | 0 ms | 1 ms | 2 ms |
| Refused without a sign-in | 15 ms | 32 ms | 0 ms | 1 ms | 1 ms |

- **The free 10 ms are enough** for all of these. The most was 9 ms, for the check of the database that the deploy uses.
- **One visitor of a shared board needs three requests.** So the free 100,000 a day are 33,000 views.
- **Saving was not measured there**, because it needs a real sign-in. Its rows are counted on this computer by the same database engine.
- **The weekly copy** of 43 boards took three runs, with 6, 5 and 1 ms of the processor. Later runs of the day only look at one file, below 1 ms.

## Backup and status (phase 15)

- **The weekly copy** runs on Sundays between 4 and 24 o'clock UTC, one step for each minute. So it needs at most 1,200 of the 100,000 requests of that day for each place, and after the last step they only read one small file. Each step reads at most 500 rows, and writes nothing into D1. A copy has as many bytes as the database, and boards as text twice as many. Five of them are kept.
- **R2**: with 1,000 users one copy is about 200 MB, so 1 GB for five, a tenth of the free amount. With 100 users it is 100 MB. Uploads are below 1,000 a month.
- **The two bars for storage on `/admin`** (phase 16) are there without a click. How large the database is comes with every answer of D1, and the files are one question to the analytics of Cloudflare, which is free. The list of all accounts costs **one row for each board, each table of data and each shared board, and two for each account**. With the assumptions above these are 10 for one user: 1,000 rows a visit at 100 users, 10,000 at 1,000, and 100,000 at 10,000, which is 2% of the free 5 million of a day. Until 27 December 2026 it was only the ten accounts that use most, for 8 rows a user. One answer has at most 1,000 accounts, about 150 KB, and a click for more of them asks nobody. It is one more request to the Worker, and writes nothing. A test counts the rows, and only administrators can ask.
- **The numbers of today** stay behind the button. They read one more row for each account, board and shared board, so about 7,000 for 1,000 users.

Cost: **$0**.

## Traps

- **Email sign-in for many needs Blaze.** The free Spark plan sends 5 link emails a day. We stay on it until the launch, because everything has to be free. Blaze costs nothing at this size, but it needs a billing account, and Firebase budget alerts do not stop spending. Leave phone sign-in off, because SMS is charged per message.
- **KV writes.** There are only 1,000 a day for all users together, see [Connected apps](#connected-apps-phase-13). Never use KV for anything that a stranger can cause.
- **Indexes.** Each index on a changed column adds a written row to every save.
- **The rate limit of Cloudflare** has no price on its page and is not in the list of prices. The first deploy of the preview accepted it, on 24 December 2026.
- **The free limits belong to the account**, not to a project. Every other Worker and database in the account of `yudiverse.tech` uses the same daily requests and rows, and so does the preview.
- **R2 needs a subscription** with a payment card in the Cloudflare dashboard, even for the free amount. Zero Trust, which closes the preview, asks for one too.

## Rejected

- **Supabase**: the free plan pauses a project after a week without use, and Pro costs $25 a month.
- **AI through our server**: we would carry the keys, the traffic and the risk.
- **Python on a server**: compute cost grows with each user, and untrusted code would run on our machines.

## Sources

[Workers prices](https://developers.cloudflare.com/workers/platform/pricing/) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Static files](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) · [R2 prices](https://developers.cloudflare.com/r2/pricing/) · [Zero Trust plans](https://www.cloudflare.com/plans/zero-trust-services/) · [Firebase sign-in limits](https://firebase.google.com/docs/auth/limits) · [Firebase prices](https://firebase.google.com/pricing) · [Identity Platform prices](https://cloud.google.com/identity-platform/pricing) · [Supabase prices](https://supabase.com/pricing)
