# Security model

## What needs protection

1. AI provider keys in the user's browser. A stolen key costs the user real money.
2. The user's session and account.
3. Private boards.
4. Our bill and our free limits.
5. The content of public pages.

## Who might attack

- Someone who publishes a board made to harm the people who open it. **This is the main threat**, because a board contains code.
- A signed-in user who tries to reach other people's boards.
- A web page or text that tricks the AI assistant.
- Anyone who sends large numbers of requests.

## Boundaries

| Boundary | What crosses it | Control |
|---|---|---|
| Board to app | Data only | Schema with limits. No evaluation, no HTML |
| App to sandbox | Code, parameters | `postMessage` with a checked origin. No keys, no tokens |
| Sandbox to app | Scene data | Schema with limits |
| Sandbox to network | Nothing except its own files | Content policy with `connect-src 'self'` on the sandbox origin |
| App to AI provider | Key, question, current board | Fixed list of addresses. A custom address is confirmed by the user |
| Browser to API | ID token, board | Token checked on each request, owner checked in each query |
| MCP client to API | Access token with scopes | OAuth. Tokens only for this server |

## Headers

App origin: `script-src 'self'` plus what Firebase sign-in needs, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'` except on the embed page, `nosniff`, a strict referrer policy.

Custom AI addresses need a wider `connect-src` (`https:`). That lets injected script send data anywhere, which is why script injection itself must be impossible: no inline scripts and no HTML from boards.

Sandbox origin: `default-src 'none'`, scripts, workers and WebAssembly from itself, `connect-src 'self'`, and `frame-ancestors` set to the app.

## API keys

- Kept in IndexedDB on the app origin, for this device only. "Forget key" removes it. An option keeps it only until the tab closes.
- Encryption in the browser would not stop a script on the page, because the page must be able to decrypt. The interface does not claim otherwise.
- Users are advised to create a separate key with a spending limit.

## Public content

- Publishing is a separate step with a clear label. New boards are private.
- Each public board has a report button. The owner of the site can hide a board and block an account.
- The gallery shows only approved boards at the start. Boards shared by link do not appear in it.

## 18 and older

Creating an account needs a confirmation of age 18 or above. The time of the confirmation is stored, not the date of birth. The terms state the same rule for use without an account. A self-declaration may not be enough in every country, so a lawyer must check it before launch.

## Personal data

Stored: user id, email, display name, picture address, age confirmation, boards. No tracking. Users can download everything and delete their account, and both must really work.

## If something goes wrong

A key leak on our side is not possible while keys never reach us. For the rest: turn off public boards with one setting, replace the server secrets, restore D1 to an earlier point (7 days on the free plan, 30 on the paid plan), and tell the affected users.
