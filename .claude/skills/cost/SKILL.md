---
name: cost
description: Keeps YuDiMath cheap to run on Cloudflare and Firebase. Use when adding a service, a stored field, an index, a background job, a polling call or large files, or when asked what something costs.
---

# Cost

`docs/costs.md` holds the model and the prices with their dates. Check a price at its source before you rely on it.

## Principles

- The user's browser does the computing: Python, rendering, thumbnails and AI calls.
- Static files are free on Cloudflare and Worker requests are not. Never route a static file through Worker code.
- Large and rarely changing files get a hashed name and `immutable`. Pyodide is the largest download, so load SciPy only when it is needed.
- Public boards are cached. Private boards are not.

## Limits that are reached first on free plans

| Limit | Consequence |
|---|---|
| D1: 100,000 written rows a day, and each index adds one | Save after a pause in editing, not for each key. Add an index only for a query that exists |
| Workers: 100,000 requests a day | No polling. Put several changes in one request |
| Workers: 10 ms CPU per request | Do not parse or check large documents twice |
| KV: 1,000 writes a day | OAuth for the MCP server only. Not for sessions, counters or rate limits |
| Firebase free plan: 5 email links a day | Email sign-in needs the Blaze plan |

## When you add something that costs

1. Work out units per active user per day: requests, rows read, rows written, bytes stored.
2. Give the monthly cost at 100, 1,000 and 10,000 active users, and which free limit breaks first.
3. Say what happens at the limit. The app must keep working locally when the cloud says no.
4. Add a cap in code. A budget alert reports spending; it does not stop it.
5. Update `docs/costs.md` in the same commit.
