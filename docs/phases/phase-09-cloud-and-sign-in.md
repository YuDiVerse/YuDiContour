# Phase 9: Cloud and sign-in

**Goal:** the app runs on Cloudflare, is deployed from your computer, and people can sign in.

**Depends on:** 4. Better after 7. **Skills:** security, cost, test-automation.

## Needed from the user before the start

- A Cloudflare account, and `npx wrangler login` done on this computer.
- A Firebase project on the **Blaze** plan with Google, GitHub and email link turned on and phone turned off. A budget alert.
- A GitHub OAuth app for Firebase.
- The domain, or a decision to start on `workers.dev`.

Give these steps to the user as a short list with links at the start, with one AskUserQuestion call. Everything else can be built and tested with emulators in the meantime.

## Verify first

Current prices and limits in `docs/costs.md`. Firebase advice for apps that are not on Firebase Hosting: use the pop-up, or forward `/__/auth/` through our own address. Whether the rate limit binding is included in the free plan.

## Build

1. `worker/` with a small router such as Hono. Static files bypass the Worker. Only `/api/*` runs code.
2. A second deployment for the sandbox origin with its own headers.
   - `npm run build` fills `dist` and `dist-sandbox`, with Pyodide in `dist-sandbox/python/<version>`.
   - `sandbox/headers.ts` has the headers of both origins. Use it, so that the tests check what visitors get.
   - Build with `VITE_SANDBOX_ORIGIN` set to the address of the sandbox. `sandbox/server.ts` shows which address of the app the sandbox needs.
   - Files under `python/<version>` never change, so they get `immutable`. Two workers load them, and the second one must find them in the cache.
   - Set no cookie for a domain that both origins share.
   - Check that `pyodide.asm.wasm` arrives compressed.
   - Delete `.github/workflows/deploy.yml`. GitHub Pages cannot serve the second origin, so it stops with an error.
3. D1 with numbered SQL migration files. Table `users`: id, Firebase uid, email, name, picture, age confirmation time, plan limits, created, blocked.
4. **Token check** in the Worker with Web Crypto and Google's public keys, cached as their header allows. No Firebase Admin library.
5. **Sign-in** with Google, GitHub and email link. The Firebase code loads only when the user opens the sign-in window.
6. **Age.** Creating an account needs the confirmation "I am 18 or older". The Worker refuses an account without it.
7. **Account page**: name, linked sign-in methods, download my data, delete my account. Deleting removes the Firebase user too.
8. Security headers and policy from `docs/security-model.md`.
9. Limits per user and per address, body size limit, and error answers in one format without internal details.
10. `npm run deploy`: runs `verify`, applies migrations, deploys both parts, then checks the live address. `npm run deploy -- --preview` uses a separate environment with its own database. Both ask for confirmation.
11. Local development with `wrangler dev`, a local D1 and the Firebase emulator. Tests never touch the real services.

Ask the user before the first deploy to a public address.

## Not in this phase

Saving boards in the cloud, and custom email templates beyond the name of the app.

## Done when

- [ ] Forged tokens are refused in tests: wrong signature, wrong project, expired, issued in the future, `alg: none`, unknown key, empty `sub`.
- [ ] All three sign-in methods work in a browser test with the emulator.
- [ ] The app still works fully when signed out and when the API is down.
- [ ] Deleting an account removes every row and the Firebase user.
- [ ] A request for a static file does not start the Worker.
- [ ] The preview address works, if the user completed the account steps. If not, the report says so.
