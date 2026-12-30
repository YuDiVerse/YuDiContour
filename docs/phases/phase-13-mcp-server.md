# Phase 13: MCP server

**Goal:** people use their boards from Claude and other MCP clients.

**Depends on:** 10, 12. **Skills:** ai-and-mcp, security, cost.

## Verify first

The current MCP specification on authorization. On 23 December 2026 it was version 2026-07-28: protected resource metadata is required, client registration uses client ID metadata documents, dynamic registration is out of favour, and tokens must be made for this server. Also read the Cloudflare pages on `createMcpHandler` and `@cloudflare/workers-oauth-provider`, and the current rules for connectors in Claude.

## Build

1. `/mcp` in the Worker, stateless, without Durable Objects.
2. **OAuth** with the Cloudflare library and one KV namespace. The consent page uses the normal sign-in and shows the client's name, its address and what it may do.
3. **Scopes**: `boards:read` and `boards:write`.
4. **Tools**: list boards, read a board, create a board, change a board, list the drawing functions, find an example. They use the shared tools from phase 12. Each has a clear description, schemas for input and output, and hints on whether it only reads.
5. **Changes** by a client create a new version, so the user can go back.
6. **Results** contain a link to the board. The server cannot run Python and says so, and the drawing functions reference tells the model how to write good code.
7. **Connected apps** on the account page: list, last use, disconnect.
8. Limits per user, as for the API.
9. **Setup page** with steps for Claude, Claude Code and other clients.

## Not in this phase

Publishing, deleting, running Python on the server and pictures drawn on the server.

## Done when

- [ ] MCP Inspector connects, signs in and calls every tool on a local server.
- [ ] Claude Code creates a board through the server, and the board opens and runs in the browser. Local server is enough.
- [ ] Refused in tests: a Firebase token, a token for another server, an expired token, a read-only token that tries to write, another user's board.
- [ ] A disconnected app stops working within one minute.
- [ ] KV writes per sign-in and per refresh are measured and written in `docs/costs.md`.
