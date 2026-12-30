---
name: ai-and-mcp
description: The AI assistant with the user's own keys (Claude, OpenAI, Gemini, OpenAI-compatible) and the YuDiMath MCP server. Use for provider adapters, prompts, AI tools, key handling in the browser or MCP work.
---

# AI and MCP

## Assistant

- Calls go from the browser straight to the provider. Our server is never in between. Test each provider with a browser preflight request: all four answered with CORS headers on 23 December 2026.
- One internal interface: messages in, a stream of text and tool calls out. One adapter per provider. Differences stay inside the adapter.
- Before you write the Claude adapter, load the `claude-api` skill. For the others, read their current official documentation. Model names and parameters change often, so do not write them from memory.
- Let the user choose the model from the provider's own model list. Show the tokens used, and an estimated cost where the price is known.
- Handle: wrong key, no credit, rate limit, refusal, cut-off answer, lost connection, and stop pressed by the user.
- An OpenAI-compatible address is typed by the user. Require HTTPS except for localhost, show clearly where the key will be sent, and never send one provider's key to another.

## Tools

- The assistant and the MCP server share one tool set, defined once with schemas: read the board, add or change a frame, set code, set parameters, run, read errors.
- Check every tool input against the schema. Streamed input can be cut off.
- The assistant sees the result of a run, including errors, and can correct itself. Limit this to a few rounds.
- Changes appear as a preview. The user accepts or rejects, and undo takes back the whole proposal.
- Send only the current board. Say what is sent before the first request.

## Mathematics

The model proposes and Python computes. Never show a number from the model as a result when it can be calculated.

## MCP server

- Stateless HTTP in the same Worker as the API (`worker/mcp`), with `createMcpHandler` of the MCP SDK. No Durable Object is needed.
- OAuth with `@cloudflare/workers-oauth-provider` (`worker/oauth.ts`). The consent page is `/authorize` in the app and uses the normal Firebase sign-in. Read the current specification first.
- Apps identify themselves with a client ID metadata document only. Nothing that a stranger does may write to KV, because 1,000 writes a day are free. `tests/worker/connections.test.ts` counts them.
- Each request looks in D1 whether the app is still connected, because KV can be a minute behind.
- Code that an app wrote is foreign code: it waits until the user presses Run.
- Separate scopes for reading and writing. No tool publishes or deletes.
- The server cannot run Python. It stores and checks boards, and returns a link that opens in the browser.
- Board text returned by a tool is untrusted. Label it as data.
