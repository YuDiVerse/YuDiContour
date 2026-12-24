# Running cost

Prices were read on 23 December 2026 and the limits of Cloudflare and Firebase again on 24 December, from the pages linked below. Check them again before you rely on them.

## Summary

| Active users per month | Cloudflare | Firebase | Total per month |
|---|---|---|---|
| 100 | $0 | $0 | **$0** |
| 1,000 | $0 | $0 | **$0** |
| 10,000 | $5 | $0 | **about $5** |

Add a domain name, which is billed yearly. AI costs you nothing, because users pay their provider directly. GitHub Actions costs nothing, because nothing runs there by itself.

You may choose the $5 plan at launch anyway. On the free plan the API stops answering when a daily limit is reached. The paid plan removes the daily limits and extends database recovery from 7 to 30 days.

## Assumptions

These are estimates, not measurements. Replace them with real numbers after launch. One active user per month has 8 sessions, 240 API requests of which 120 save a board, 10 views of public boards, 5 boards and 10 older versions.

| Per active user and month | Amount | Based on |
|---|---|---|
| Worker requests | 260 | 240 API and about 20 for public views |
| D1 rows written | 520 | About 4 per save including indexes, plus versions |
| D1 storage | 80 KB | 15 documents of 5 KB compressed, plus details |
| R2 storage | 150 KB | 5 pictures of 30 KB |

| Limit | 100 users | 1,000 users | 10,000 users | Free limit |
|---|---|---|---|---|
| Worker requests per day | 870 | 8,700 | 87,000 | 100,000 |
| D1 rows written per day | 1,700 | 17,000 | **173,000** | 100,000 |
| D1 storage | 8 MB | 80 MB | **800 MB** | 500 MB per database |
| R2 storage | 15 MB | 150 MB | 1.5 GB | 10 GB |

**The first limit is D1 writes**, at about 5,800 active users on an average day. Busy days can be three times the average, so plan the move to the paid plan at about 2,000. The paid plan includes 50 million rows written and 10 million requests a month, well above the 5.2 million rows and 2.6 million requests at 10,000 users.

## Traffic

The first visit downloads about 9 MB for Python with NumPy, if the host compresses the WebAssembly file, and 16 MB if not. At 10,000 new visitors that is 90 to 160 GB. The other packages are downloaded when code imports them: SciPy 14 MB, scikit-learn 4 MB more, SymPy 5 MB, pandas 5 MB. The largest file has 13.4 MiB, below the limit of 25 MiB. A release has 48 MB in about 200 files, and 1.6 MB of them are the still pictures of the start page, the examples and the lessons.

Python also loads ahead on the pages without a board, 1.5 seconds after the page is there, so that the first example moves at once. So a visitor who only looks around downloads it too. It does not happen when the browser saves data, on a mobile connection, or on a small machine.

- On Cloudflare static files are free and unlimited, and there is no charge for data transfer. Cost: **$0**.
- On a host that charges for transfer this would be the largest item on the bill. At an example price of $0.10 per GB it is $9 to $16 a month.

Uploads are small: about 5 KB per save.

## Prices used

| Service | Free | Paid |
|---|---|---|
| Workers | 100,000 requests a day, 10 ms CPU each | $5 a month with 10 million requests, then $0.30 per million |
| Static files | Free, 25 MiB per file, 20,000 files | Free, 100,000 files |
| D1 | 5 million rows read and 100,000 written a day, 500 MB per database | 25 billion read and 50 million written a month, then $1 per million written |
| R2 | 10 GB, 1 million writes, 10 million reads a month | $0.015 per GB, **$0.0185 from 1 January 2027** |
| KV, for MCP sign-in only | 1,000 writes a day | 1 million a month, then $5 per million |
| Firebase sign-in | 50,000 active users a month | $0.0055 per user after that |
| Firebase email link | **5 emails a day** on Spark | 25,000 a day on Blaze |

## Accounts (phase 9)

Rows as the database engine of Cloudflare counts them on this computer, for each user. Only the account page asks the API, so visitors without an account cost nothing.

| Action | Worker requests | D1 rows read | D1 rows written | Requests to Firebase |
|---|---|---|---|---|
| Make an account | 2 | 2 | 2, one is the index | 1 |
| Open the account page | 1 | 1 | 0 | 0 |
| Change the name | 1 | 3 | 1 | 0 |
| Delete the account | 1 | 1 | 1 | 1 |

With one new account and 8 visits of the account page in a month for each active user, 10,000 users need about 100,000 requests a month, which is 3% of the free amount, and 20,000 written rows, below 1%. A row has about 300 bytes. The database keeps an account for as long as the user wants it.

**The first limit is the email.** Spark sends 5 links a day for all users together. The app then says so and offers Google and GitHub. Cost: **$0**, because Spark has no payment card.

At any limit the app keeps working, because it needs the API for the account only.

## Traps

- **Email sign-in for many needs Blaze.** The free Spark plan sends 5 link emails a day. We stay on it until the launch, because everything has to be free. Blaze costs nothing at this size, but it needs a billing account, and Firebase budget alerts do not stop spending. Leave phone sign-in off, because SMS is charged per message.
- **KV writes.** Each MCP sign-in and token refresh writes to KV. 1,000 a day is enough for a few hundred connected users.
- **Indexes.** Each index on a changed column adds a written row to every save.
- **The rate limit of Cloudflare** has no price on its page and is not in the list of prices. The first deploy of the preview accepted it, on 24 December 2026.
- **The free limits belong to the account**, not to a project. Every other Worker and database in the account of `yudiverse.tech` uses the same daily requests and rows, and so does the preview.
- **R2 needs a subscription** in the Cloudflare dashboard, even for the free amount.

## Rejected

- **Supabase**: the free plan pauses a project after a week without use, and Pro costs $25 a month.
- **AI through our server**: we would carry the keys, the traffic and the risk.
- **Python on a server**: compute cost grows with each user, and untrusted code would run on our machines.

## Sources

[Workers prices](https://developers.cloudflare.com/workers/platform/pricing/) · [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Static files](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) · [R2 prices](https://developers.cloudflare.com/r2/pricing/) · [Firebase sign-in limits](https://firebase.google.com/docs/auth/limits) · [Firebase prices](https://firebase.google.com/pricing) · [Identity Platform prices](https://cloud.google.com/identity-platform/pricing) · [Supabase prices](https://supabase.com/pricing)
