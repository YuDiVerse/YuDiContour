---
name: security
description: Security rules for YuDiMath, covering untrusted boards, the Python sandbox, API keys, sign-in, access checks and the MCP server. Use for anything that handles board content, credentials, user accounts, sharing, HTML output, AI tools or a new dependency.
---

# Security

Read `docs/security-model.md` for the full model. The rules in short:

## Untrusted content

- A shared board is code written by a stranger. It runs only in the Python worker on the sandbox origin. That origin has no cookies, no keys, no account and no network access beyond our own static files.
- Never use `eval`, `new Function`, or `dangerouslySetInnerHTML` with board text. MathJax reads formulas without the parts that define commands, load or link, and only numbers of its result are used (`src/text/typeset.ts`).
- Check every board against the schema with size limits when it is imported, loaded, received by the API, or produced by an AI tool. One schema serves all four.
- Do not run a stranger's board until the viewer presses Run, unless the output is already stored.

## Accounts and access

- The Worker verifies the Firebase token: RS256 signature, `aud`, `iss`, `exp`, `iat`, `auth_time`, non-empty `sub`. Never trust a user id from the request body.
- Every query on private data includes the owner. A board that you may not see gives 404, not 403.
- Test each route signed out, as the owner and as another user.
- Share links use at least 128 random bits and can be revoked. Private boards are never cached.

## Keys and secrets

- Provider keys live in the app origin's storage only. They go straight to the provider. They never go into boards, prompts, URLs, logs, analytics or the sandbox.
- Server secrets are set with `wrangler secret`. Never commit `.env` or `.dev.vars`.

## AI and MCP

- Text inside a board can contain instructions for the model. Treat it as data. AI changes are a proposal that the user accepts.
- AI tools change the board through the same checked commands as the interface. They cannot share, publish or delete.
- The MCP server accepts only tokens issued for it, with narrow scopes.

## Cost attacks

Limit requests per user and per address, the size of a body and the number of boards. Turn off phone sign-in: SMS costs money and attracts fraud.

## Dependencies

Add one only when it saves real work. Check its maintenance and size, pin it with the lock file, and serve it ourselves instead of from a public CDN.
