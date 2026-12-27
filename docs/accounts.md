# Accounts and settings

What only the owner of the site can do, step by step. Steps 1 to 9 take about 30 minutes, and need no payment card. Steps 10 and 11 came with phase 10, take about 15 minutes, and Cloudflare asks for a payment card in both, although we stay inside the free amounts. The menus were checked against the documentation on 24 December 2026, and names of buttons can change.

| What | Value |
|---|---|
| Address of the app | `contour.yudiverse.tech` |
| Address of the sandbox, where Python runs | `contour-sandbox.yudiverse.tech` |
| Addresses of the preview | `contour-preview.yudiverse.tech` and `contour-preview-sandbox.yudiverse.tech` |
| Firebase project | `yudiverse-contour-prod`, a new one, and `yudiverse-contour-preview` for the preview |
| Cloudflare | The account that has the domain `yudiverse.tech` already |

## What stays free, and the one limit

- **Cloudflare free plan**: 100,000 API requests a day. The files of the app are free without a limit. If a limit is reached, the API stops until the next day and costs nothing.
- **Firebase Spark plan**: 50,000 active users a month with Google and GitHub.
- **The limit**: Spark sends **5 sign-in emails a day**, for all users together. Then the app says so and offers Google and GitHub. Blaze sends 25,000 a day and costs nothing at our size, but it needs a payment card and has no hard limit on spending. Stay on Spark until the launch in phase 15, and decide then.

So skip Blaze and the budget alert for now.

- **R2, for the pictures of the boards**: 10 GB, 1 million uploads and 10 million downloads a month are free. Unlike the other services it does not stop at the limit, but costs money: $0.015 for each GB, $0.0185 from January 2027, and $4.50 for each million uploads. 10,000 users need about a fifth of the storage and less than half of the uploads, see [costs.md](costs.md).

## 1. Firebase project

1. Open <https://console.firebase.google.com/> and choose **Create a project** (or **Add project**).
2. Name: `yudiverse-contour-prod`. Look at the **project ID** below the name and edit it to `yudiverse-contour-prod` too. If that is taken, Firebase adds some characters. That is fine, but write the ID down, because it can never be changed.
3. Turn off Gemini and Google Analytics if it asks. We do not track users.
4. Choose **Create project**. The plan is Spark at the start, so there is nothing to select.

Do not use one of your two existing projects: when somebody deletes their Contour account, we delete their Firebase user, which would also remove them from the other app.

## 2. Google sign-in

1. In the project open **Security > Authentication** and choose **Get started**.
2. Open the tab **Sign-in method** and choose **Google**.
3. Turn on **Enable**. Public name: `Contour`. If it asks for a support email, choose yours. Users can see it.
4. **Save**. Google needs no other registration, because Firebase belongs to Google.

## 3. Email link

1. On the same tab choose **Add new provider > Email/Password**.
2. Turn on **Email/Password**, and below it **Email link (passwordless sign-in)**. Both must be on.
3. **Save**.

## 4. GitHub sign-in

**Why an OAuth app?** The button "Continue with GitHub" sends the user to GitHub, and GitHub only answers apps that it knows. Registering gives us an ID and a secret, with which Firebase proves that it is our app that asks. The user then sees "Contour wants to access your account". It is free, and it gives us no access to repositories. It is only for this button: without it, Google and email links still work.

1. In Firebase, on the tab **Sign-in method**, choose **Add new provider > GitHub** and turn it on. Leave this page open. It shows a callback address that ends with `/__/auth/handler`. Copy it.
2. In a second tab open <https://github.com/settings/applications/new> and fill in:

   | Field | Value |
   |---|---|
   | Application name | `Contour` |
   | Homepage URL | `https://contour.yudiverse.tech` |
   | Application description | leave empty |
   | Authorization callback URL | the address that you copied, `https://yudiverse-contour-prod.firebaseapp.com/__/auth/handler` |
   | Enable Device Flow | off |
   | Expire user access tokens | leave it as it is |

3. **Register application**. Copy the **Client ID**. Choose **Generate a new client secret** and copy that too.
4. Paste both into the Firebase page and choose **Save**. The secret belongs only there. Do not put it into a chat, a file or the code.

## 5. Phone sign-in

Leave **Phone** off. Each SMS costs money and attracts fraud.

## 6. Addresses that may sign in

1. **Security > Authentication > Settings > Authorized domains > Add domain**.
2. Add `contour.yudiverse.tech`.

Do not add the two sandbox addresses. Nobody signs in there.

## 7. The three values that the app needs

1. Open the gear at the top left, **Project settings > General**, and go down to **Your apps**.
2. Choose the web icon `</>`. Nickname: `Contour`. Leave **Firebase Hosting** off. **Register app**.
3. The page shows a block `firebaseConfig`. Send Claude the values of `projectId`, `apiKey` and `authDomain`.

These three are public by design: every visitor's browser gets them. They only say which project is meant.

## 8. A second project for the preview

The preview is where a new version is tried before visitors get it. It needs its own Firebase project, because deleting an account there would break the real one of the same person. It is smaller:

1. Repeat step 1 with the name `yudiverse-contour-preview`.
2. Repeat step 2 (Google) and step 3 (email link). GitHub is not needed: its button then says that it is not turned on. If you want to try it too, repeat step 4 with the name `Contour preview`, because each project needs its own OAuth app.
3. Repeat step 6 with the one address `contour-preview.yudiverse.tech`.
4. Repeat step 7, and say which values belong to the preview.

## 9. Cloudflare

The domain is there already, so no new account is needed. A new account could not use the domain.

1. In a terminal in the folder of this project run:

   ```bash
   npx wrangler auth create yudiverse-prod
   npx wrangler auth activate yudiverse-prod
   ```

   A browser opens. Sign in to the account that has `yudiverse.tech`, select that account, and choose **Allow**. The second line uses this login for this folder only, so your other saved logins stay as they are.
2. Check it with `npx wrangler whoami`. It must show the account that has the domain. Run it in a folder that starts with a capital `Y:`. In `y:` Wrangler does not find the login of the folder and takes your default one, without a word. The deploy corrects this itself, and `account_id` in `wrangler.jsonc` makes every command fail with a login that cannot use the account.
3. Open <https://dash.cloudflare.com/>, choose `yudiverse.tech`, then **DNS > Records**. There must be no record named `contour`, `contour-sandbox`, `contour-preview` or `contour-preview-sandbox`. If there is one, ask before you delete it. The deploy creates the records and certificates itself.
4. Stay on the free plan. There is nothing to buy.

You create no database, no storage and no Worker by hand. `npm run deploy` does that, after it asks. From phase 13 on it also creates one KV namespace for each place, for the tokens of connected apps. That is free and needs no payment card.

## 10. R2 for the pictures

The next deploy needs this, also the one for the preview. Without it, the deploy stops before it changes anything.

1. Open <https://dash.cloudflare.com/> and choose the account that has `yudiverse.tech`.
2. In the menu on the left choose **Storage & databases > R2 Object Storage**. Cloudflare shows a page to activate it.
3. Enter the payment details and confirm. The amount due now is $0. If it shows another amount, stop and ask.
4. Create no bucket. The deploy makes `contour-preview-pictures` and later `contour-pictures`, both in the EU.

For a warning, see step 16.

## 11. The preview behind a login

After this, only you and members of your Cloudflare account can open the preview. Visitors of the real address notice nothing.

**Turn on Zero Trust, once.** In the dashboard choose **Zero Trust**. Choose a team name, for example `yudiverse`, and the plan **Free** for up to 50 users. It asks for payment details here too, and charges nothing.

**Protect the preview.**

1. Choose **Compute > Workers & Pages** and open the Worker **`contour-preview`**.
2. Open the tab **Access** and choose **Protect this Worker behind Access**.
3. Choose **All traffic**, and not only previews.
4. As the policy choose **Cloudflare account**. Then **Apply Access**.

Do this for `contour-preview` only:

- Not for `contour-preview-sandbox`. The app shows it inside its page, where a login cannot appear, so Python would stop. It has public files only.
- Never choose **Protect all Workers**. That would close the real site too.

**Make a token for the automatic checks.** The deploy looks at the new version, and has no Cloudflare login.

1. In **Zero Trust** choose **Access controls > Service credentials > Service Tokens > Create Service Token**. Name: `contour checks`. A year is a good duration. Leave the page open, because it shows the secret only once.
2. In the folder of this project make a file `.access.json` with the two values. Git ignores this file. Do not put the values anywhere else, and not into a chat.

   ```json
   { "id": "the Client ID, it ends with .access", "secret": "the Client Secret" }
   ```

3. In **Zero Trust** choose **Access controls > Applications**, open the one for `contour-preview`, and go to its policies. Add a policy with the name `checks`, the action **Service Auth**, and the rule **Include > Service Token > contour checks**. With the action Allow it does not work, because then Access still wants a person. **Save**.

**Check it.**

1. Run `npm run check:preview`. It says whether strangers are kept out, whether Python runs and whether the window for signing in opens.
2. Open <https://contour-preview.yudiverse.tech> in a private window. The login of Cloudflare must appear, and the app after it.
3. The email link needs a person: on the preview choose **Account**, enter your address, and open the link from the email in the same browser. You must arrive on the page that signs you in. If the login of Cloudflare comes in between, you must arrive there after it.

When the login ends while a board is open, the app says **Login ended** at the top. Your changes stay in the browser, and are sent after you reload the page and log in again.

## 12. Administrators

An administrator approves boards for the gallery, hides boards and blocks accounts, on the page `/admin`. Without one, everything else works, and the gallery stays empty. The list is a secret of the Worker, once for each place, because each place has its own users.

1. Sign in once on the address itself, for example on the preview, so that your user exists.
2. In the [Firebase console](https://console.firebase.google.com) open the project of that place: `yudiverse-contour-preview`, or `yudiverse-contour-prod` for visitors. Choose **Authentication > Users** and copy your **User UID**.
3. In a terminal in the folder of this project, and only after the Worker was deployed once:

   ```
   npx wrangler secret put ADMINS --env preview
   ```

   It asks for the value. Paste the UID and press Enter. For several people put commas between the UIDs. For visitors write `--env production`. It works at once, and later deploys keep it.
4. Reload the page **Account**. It has the part **Administration** now.

On the preview, strangers cannot open shared boards either, because the login of Cloudflare is in front of everything there. Try links and embedded boards with others only on the real address.

## 13. Connect Claude

There is nothing to set up. After the deploy for visitors, open <https://contour.yudiverse.tech/connect> and follow the steps there. They need your Contour account and a Claude account.

It does not work with the preview: Claude asks from the computers of Anthropic, and the login of Cloudflare stops them. Do not take the login away for this.

## 14. A rule against floods

The app has its own limits, but Cloudflare counts a refused request too. This rule stops a flood before that. It is free, and the free plan has one such rule for the whole domain `yudiverse.tech`.

1. Open <https://dash.cloudflare.com/>, choose `yudiverse.tech`, then **Security > Security rules** (or **WAF > Rate limiting rules**), and create a **rate limiting rule**.
2. Name: `Floods`. When the incoming requests match: **URI Path**, **starts with**, `/api/`.
3. With the same **IP address**, when the rate is above **200** requests in **10 seconds**. Then **Block** for **10 seconds**. **Deploy**.

It also counts for other apps on this domain that have addresses below `/api/`. A person who works with Contour stays far below it.

## 15. Numbers of Cloudflare on the status page

The page `/admin` shows how full the database is, all accounts with what they use and their UID in Firebase, and how many boards there are, all without this. With a token it also shows how full the storage for files is, and the requests and rows of today, for the whole Cloudflare account and against the free limits.

1. Open <https://dash.cloudflare.com/profile/api-tokens> and choose **Create Token**, then **Create Custom Token**.
2. Name: `Contour status`. Permission: **Account**, **Account Analytics**, **Read**, and nothing else. Account Resources: only the account with `yudiverse.tech`.
3. Create it, and copy the token. In the folder of this project run this and paste the token when it asks:

   ```
   npx wrangler secret put STATS_TOKEN --env preview
   ```

   For visitors write `--env production`. The token can only read numbers.

## 16. Alerts

| What | Alert |
|---|---|
| Requests, rows and storage of the free plan | Cloudflare sends no message below the paid plans. Nothing costs money there, and everything stops at the limit. The page `/admin` shows a warning from half of a limit on, so look at it once a week |
| R2, the only service that costs money after its free amount | There is no notification for its storage on the free plan: **Usage Based Billing** needs the Professional plan ([list](https://developers.cloudflare.com/notifications/notification-available/), read on 27 December 2026). Look at the bar on `/admin`. What can work is a [budget alert](https://developers.cloudflare.com/billing/manage/budget-alerts/): **Manage Account > Billing > Billable Usage > Create budget alert**, with $1. It sends an email when something costs money, and stops nothing. It is for accounts with Pay-as-you-go, and Cloudflare does not say whether one with a card for R2 only is one |
| Firebase | None is needed. Spark has no payment card and stops at its limits. With Blaze, set a budget alert of $1 on the same day |
