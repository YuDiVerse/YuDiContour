# Handbook

For whoever runs Contour. Every command runs in the folder of this project, in a terminal whose folder starts with a capital `Y:`. `--env preview` means the preview and `--env production` the site for visitors. Try everything in the preview first.

| What happened | Go to |
|---|---|
| A new version should go out | [Deploy](#deploy) |
| The new version is broken | [Undo a deploy](#undo-a-deploy) |
| Data is gone or wrong | [Get data back](#get-data-back) |
| Somebody abuses the site | [Block a board or a user](#block-a-board-or-a-user) |
| A secret was seen by somebody | [Change a secret](#change-a-secret) |
| Somebody found a hole | [A security problem](#a-security-problem) |
| "The server rests until tomorrow" | [A limit is reached](#a-limit-is-reached) |

## Once a week

1. Open `/admin`. Look at the limits, at the day of the last copy of the database (it is made on Sundays), at the reports and at the boards that wait for the gallery.
2. Look at the errors: <https://dash.cloudflare.com/>, **Compute > Workers & Pages**, the Worker `contour`, tab **Observability**. Search for `error`. The log keeps three days, and has nothing about users or boards. To watch it live: `npx wrangler tail --env production --status error`.

## Deploy

1. Commit everything. The deploy takes the last commit, and refuses to start with open changes.
2. `npm run deploy -- --preview`. It checks everything, which takes eight to ten minutes, shows the account and asks. After you write `yes`, it needs two to three minutes more, and checks the new version by itself.
3. If it says that an id is in `wrangler.jsonc` now, commit that file.
4. Try the preview yourself: open a board, change it, sign in.
5. `npm run deploy` for visitors. It refuses to start until [contact.ts](../src/features/help/contact.ts) has the contact and the day of the legal texts, see [legal.md](legal.md).

The order in a deploy is: tables of the database, sandbox, app. New tables only add something, so the version from before works with them too. **Keep it that way**: a step in `worker/migrations` that removes or renames something must come one deploy after the code that no longer uses it. Otherwise nothing below works.

### The first deploy for visitors

Before it, do the steps for `production` in [accounts.md](accounts.md). After it: put your user into `ADMINS` (step 12), sign in, make a board, share it, and delete a test account. The old page of the proof of concept on GitHub Pages should then lead to the new address: put a page into its repository whose head has `<meta http-equiv="refresh" content="0; url=https://contour.yudiverse.tech/">` and a link to the same address.

## Undo a deploy

The app and the sandbox are two Workers, and both have to go back. The database stays as it is.

```
npx wrangler deployments list --env production
npx wrangler rollback --env production
npx wrangler deployments list --config sandbox/wrangler.jsonc --env production
npx wrangler rollback --config sandbox/wrangler.jsonc --env production
```

Without more, `rollback` takes the version from before. For an older one, write its version id after the word. It asks for a reason and for a yes. Then open the site and run some code.

**Rehearsal** on 25 December 2026 in the preview: each of the two commands took 6 seconds, and visitors got the earlier version 9 seconds after the start.

Two things to know:

- A version remembers its database. After a restore, a version from before it goes back to the old database.
- The times of the schedule in `wrangler.jsonc` do not go back. Only the next deploy sets them.

Afterwards: find the mistake, fix it, and deploy again. A rollback does not change Git, so the next deploy brings the mistake back if it is not fixed.

## Get data back

**First stop more damage**: undo the deploy if it caused this. Then choose:

| What | Way |
|---|---|
| Somebody lost work on one board | The user can do it: open the board, **Older versions**, or look into the trash, which keeps boards for 30 days |
| The database is wrong, and the mistake is less than 7 days old | Time Travel |
| The database itself is gone, or the mistake is older | The weekly copy |

Whatever you do, boards that people have in their browsers are safe. After a restore the server has older versions than some browsers. Those browsers then ask **which version to keep** at the next save, and nothing is lost. Boards that are newer than the copy become boards of that browser only.

### Time Travel

D1 can go back to any minute of the last 7 days (30 on the paid plan). It changes the database in use, for everybody, and takes some seconds.

```
npx wrangler d1 time-travel info DB --env production
npx wrangler d1 time-travel restore DB --env production --timestamp=2027-01-03T14:00:00Z
```

Write down the bookmark that the first command shows. With `--bookmark=` in place of `--timestamp=` it leads back to now.

### The weekly copy

```
npm run restore -- --preview
npm run restore -- --preview 2027-01-03
```

Without `--preview` it takes the copy of the visitors' database, and without a day the newest one. It makes a **new** database and does not touch the one in use. At the end it shows two values for `wrangler.jsonc`. Put them there, commit, and deploy. The old database stays. Delete it in the dashboard when you are sure.

The copy has accounts, boards with their versions, folders, shares, reports and connected apps. It does not have what lies in R2: pictures, tables of data and shared copies. They are still in their bucket, unless that is gone too.

**Rehearsal** on 25 December 2026 in the preview: a copy with 2 accounts and 43 boards was a new database after 22 seconds. Every row was the same, byte for byte. The preview then ran on it, and showed a shared board from it. A larger copy takes longer, because each of its files is fetched on its own.

## Block a board or a user

Open `/admin`.

- **Hide**, next to a board: nobody can open its link any more, at once. Its owner sees that it was hidden, and can still work on it.
- **Block the account**, next to a board: all of its shared boards are closed, and it cannot save, share or connect apps. The user can still read and download the own boards. Deleting the account and making it again does not help.
- **Contact somebody**: under **Storage** is every account with its UID. Copy it, choose **in Firebase** there, and paste it into the search of the users. Firebase shows the email address.
- **Turn off all shared boards**: the gallery and all shared boards, at once. For a flood or a problem that is not understood yet.

A flood of requests from one address is stopped by the rule in [accounts.md](accounts.md), step 14. For a larger one, open the domain in the Cloudflare dashboard and turn on **Under Attack Mode**. Turn it off again soon, because connected apps cannot pass it.

## Change a secret

There are few, because the Worker has no password for anything.

| Secret | Where | How to change it |
|---|---|---|
| `ADMINS`, who is an administrator | Worker | `npx wrangler secret put ADMINS --env production` with the new list |
| `STATS_TOKEN`, reads the numbers of Cloudflare | Worker | Make a new token (accounts.md, step 15), put it in the same way, and delete the old one in the dashboard |
| The service token for the checks of the preview | `.access.json` on your computer | **Zero Trust > Access controls > Service credentials**: make a new one, write it into the file, delete the old one |
| The secret of the GitHub sign-in | Firebase only | GitHub: **Settings > Developer settings > OAuth Apps**, make a new secret, put it into Firebase, delete the old one |
| The login of Wrangler | Your computer | `npx wrangler logout`, then step 9 in accounts.md |

The keys of Firebase in `scripts/places.ts` are public and no secrets. We never have the keys of users for AI providers.

To end every connection of an app such as Claude at once, delete all rows of `connections`: `npx wrangler d1 execute DB --remote --env production --command "DELETE FROM connections"`. Users then have to connect again. To sign out one user everywhere, disable the user in the Firebase console. A token that is already there works for one more hour.

## A security problem

1. **Write down** when you heard of it, from whom, and what exactly happens. Do not answer in public yet.
2. **Stop it.** Undo the deploy, or block the account. When you do not know what it is: `/admin`, **Turn off all shared boards**. For the whole site: the Worker `contour` in the dashboard, **Settings > Domains & Routes**, disable the domain. Boards in the browsers stay there.
3. **Look at the log**, because it keeps only three days. Save what you find.
4. **Was personal data seen by somebody else?** Then the law can ask you to tell an authority within 72 hours, and in some cases the users too. Ask the lawyer on the same day.
5. **Change the secrets** that could have been seen.
6. **Fix it** with a test that fails before the fix, look for the same mistake in other places, and deploy.
7. Tell the person who found it, and write what happened into [review.md](review.md).

## A limit is reached

On the free plan the API stops at 100,000 requests a day, for all Workers of the account together, until midnight UTC. The database stops at 100,000 written rows. The app then says that the server rests, saves in the browser, and sends everything later. Nobody has to do anything, and it costs nothing.

If it happens again, look at `/admin` for the reason. Many users: change to the paid plan for $5 a month in the dashboard under **Compute > Workers & Pages > Plans**. No code changes. One address: the rule of step 14.
