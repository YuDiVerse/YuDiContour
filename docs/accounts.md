# Accounts and settings

What only the owner of the site can do, step by step. It takes about 30 minutes. Everything here is free and needs no payment card. The menus were checked against the documentation on 24 December 2026, and names of buttons can change.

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

You create no database and no Worker by hand. `npm run deploy` does that, after it asks.
