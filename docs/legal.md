# Legal texts: what is open

The [terms of use](../src/features/help/TermsPage.tsx) and the [privacy policy](../src/features/help/PrivacyPage.tsx) are **drafts that no lawyer has checked**. The pages say so at the top. `npm run deploy` for visitors stops until [contact.ts](../src/features/help/contact.ts) has a contact address, the name and postal address of who runs the app, and the day from which the texts are valid. The preview works without them.

## To decide or fill in

1. A contact address that somebody reads. The help, both texts and people who object to a decision need it.
2. Who runs the app, as a person or a company, with a postal address. Many countries ask for it.
3. The day from which the texts are valid. Set it only after a lawyer has checked them.

## Questions for the lawyer

1. **Legal basis** for each row of the table in the privacy policy, and for the network addresses that count requests for some seconds.
2. **Contracts with those who process data for us.** Cloudflare and Google have standard ones. Which of them have to be accepted, and does the transfer to the USA for the sign-in (Firebase) need more?
3. **Blocked accounts.** After a blocked user deletes the account, we keep the user id, the times of the confirmation, the account and the block, the user's own limit of boards, and the email address with the sign-in service. Is that allowed, and for how long?
4. **Backups.** A weekly copy of the database is kept for up to five weeks, so deleted data stays in it for that long. Is the sentence about it enough?
5. **The download of data** has the account and the newest version of every board with its data. It does not have older versions, pictures, shared copies and the random secret that opens the AI keys in the browsers of the user. The policy offers these on request. Is that enough for the right to a copy?
6. **Adults only.** The user confirms with one tick that they are 18 or older. Is that enough where the app is offered?
7. **Shared boards.** Everybody can report a board without an account. What must the answer to a report and to an objection have, and by when (in the EU: the Digital Services Act)?
8. **Limits of liability**, how long before the end of the service we tell users, which law applies and which court.
9. **Data without special protection only.** The help says that Contour is not made for medical data. Does this belong in the terms?
10. **Storage in the browser.** Boards, settings and the sign-in are stored there because the app needs them, and nothing is used for tracking. There is no question about cookies for that reason. Is that right in every country where the app is offered?

## What the texts promise, and where the code does it

| Promise | Code |
|---|---|
| Deleting the account deletes its boards, pictures, data and shared copies | `worker/app.ts`, tests in `tests/worker/data.test.ts` and `shares.test.ts` |
| Boards in the trash go after 30 days | `worker/app.ts`, the daily task |
| Copies of the database go after five weeks | `KEPT_DAYS` in `worker/backup.ts` |
| Connected apps end 31 days after their last use | `worker/oauth.ts` |
| The log has nothing about users and boards | `tests/worker/app.test.ts` |
| No cookies | `tests/worker/app.test.ts` |
| Keys for AI providers never reach the server | `e2e/assistant.cloud.spec.ts` |

Change the text together with the code.
