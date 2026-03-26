# Design: Wire websocket-ui to server_agent.py

**Date:** 2026-03-21
**Status:** Approved

---

## Overview

Update the Angular `websocket-ui` app to communicate with `server_agent.py` at `ws://localhost:8766/ws`. The server runs a Claude agent per WebSocket client with a human-in-the-loop tool approval workflow. The UI exposes three persistent panels: a prompt input, a tool approval panel, and a message log.

---

## Architecture

**Approach:** Typed observables on `WebsocketService` (Option A).
The existing singleton `WebsocketService` is expanded to expose filtered observables. All three components inject the service directly — for reading events and for sending messages. No new services or routing changes are needed.

---

## Components & Data Flow

### WebsocketService

- **Fix URL:** `environment.ts` currently has `ws://localhost:8766` (missing `/ws`). Change it to `ws://localhost:8766/ws`. Without this the connection silently fails.
- Expose two new observables derived from `messages$`:
  - `toolApprovalRequest$` — filters for `event === 'TOOL_APPROVAL_REQUEST'`
  - `serverEvent$` — emits **all** incoming messages; a shared broadcast consumed by multiple components (not owned by any single one). Note: `TOOL_APPROVAL_REQUEST` fires on both `toolApprovalRequest$` and `serverEvent$`. `ToolApprovalComponent`'s `serverEvent$` subscription must only handle `TOOL_APPROVED` and `TOOL_REJECTED` — not `TOOL_APPROVAL_REQUEST` — to avoid double-handling.
- `sendMessage()` remains unchanged.
- **`connect()` is called exactly once** — by `ChatComponent.ngOnInit()`. `ToolApprovalComponent` and `MessageLogComponent` only subscribe to observables; they never call `connect()`.

### ChatComponent

- Input placeholder: "Ask the agent..."
- Send button label: "Run"
- On send: `{ action: 'RUN_AGENT', prompt: string }`
- Subscribes to `serverEvent$`:
  - `AGENT_STARTED` → disables input + button, shows "Agent running..." status
  - `AGENT_DONE` / `AGENT_ERROR` → re-enables input + button, clears status
  - `ERROR` → re-enables input + button, shows error message in status area (the server also sends `ERROR` for double-submit attempts, but this cannot occur in normal flow because the UI disables the button on `AGENT_STARTED` — the `ERROR` handler re-enables the UI as a defensive fallback)
  - `WELCOME` → no action in this component
- **Disconnect:** when the WebSocket `onclose` fires while an agent is running, log an `ERROR`-type entry in the message log and show "Connection lost. Please reload." in the `ChatComponent` status area. The input remains disabled. No auto-reconnect in this iteration.

### ToolApprovalComponent

- Hidden by default (`pendingApproval = null`)
- Subscribes to `toolApprovalRequest$` → stores the full `TOOL_APPROVAL_REQUEST` payload as `pendingApproval` (including `tool_use_id`, `tool_name`, `tool_input`), shows panel
  - `tool_use_id` is stored for display context only; it is **not** sent back in `APPROVE`/`REJECT` (server does not require it)
- Approve button → `sendMessage({ action: 'APPROVE' })`, clears `pendingApproval`
- Reject button → `sendMessage({ action: 'REJECT' })`, clears `pendingApproval`
- Also subscribes to `serverEvent$` for `TOOL_APPROVED` / `TOOL_REJECTED` → clears `pendingApproval` (handles server-side timeout case where panel may still be open)
- `toolInput` is displayed as formatted JSON: `JSON.stringify(toolInput, null, 2)` inside a `<pre>` tag

### MessageLogComponent

- Subscribes to `serverEvent$`
- Auto-scrolls to the latest entry on each new message
- Displays each event as a row: **client-side timestamp** (from `Date.now()` — used as fallback when the server message has no `timestamp` field) + event type + key detail:

| Event | Key detail shown |
| ----- | ---------------- |
| `WELCOME` | `message` field |
| `AGENT_STARTED` | `message` field |
| `TOOL_APPROVAL_REQUEST` | tool name + truncated input |
| `TOOL_APPROVED` | tool name |
| `TOOL_REJECTED` | tool name + reason |
| `AGENT_MESSAGE` | agent text |
| `AGENT_DONE` | stop reason |
| `AGENT_ERROR` | error message |
| `ERROR` | error message |

- Color-coded by type: blue (agent messages), yellow (tool requests/resolution), green (done), red (errors)

### Subscription Cleanup

All components unsubscribe in `ngOnDestroy` using a `Subject` + `takeUntil` pattern to avoid memory leaks.

---

## App Layout

```
AppComponent (vertical stack)
├── ChatComponent          — prompt input + Run button + agent status
├── ToolApprovalComponent  — hidden unless pending tool approval
└── MessageLogComponent    — scrollable, auto-scrolling event log
```

No routing changes. Single-page, no auth guard.

---

## WebSocket Protocol (server_agent.py)

### Client → Server

| Action | Payload | When |
|--------|---------|------|
| `RUN_AGENT` | `{ action, prompt }` | User submits prompt |
| `APPROVE` | `{ action }` | User approves tool call |
| `REJECT` | `{ action }` | User rejects tool call |

### Server → Client

| Event | Key Fields | UI Response |
|-------|-----------|-------------|
| `WELCOME` | `message` | Log it |
| `AGENT_STARTED` | `message`, `timestamp` | Disable input, log it |
| `TOOL_APPROVAL_REQUEST` | `tool_name`, `tool_input`, `tool_use_id` | Show approval panel, log it |
| `TOOL_APPROVED` | `tool_name` | Clear panel, log it |
| `TOOL_REJECTED` | `tool_name`, `reason` | Clear panel, log it |
| `AGENT_MESSAGE` | `text`, `timestamp` | Log it |
| `AGENT_DONE` | `result`, `stop_reason` | Re-enable input, log it |
| `AGENT_ERROR` | `message` | Re-enable input, log error |
| `ERROR` | `message` | Re-enable input (defensive), log error |

> **Note:** `TOOL_APPROVED`, `TOOL_REJECTED`, and `AGENT_ERROR` do not include a `timestamp` field from the server. The UI generates a client-side timestamp using `Date.now()` as a fallback for all rows in the message log.

---

## Error Handling

- **Tool approval timeout (30s server-side):** server sends `TOOL_REJECTED` with `reason: "Approval timed out"` — UI clears panel on receipt.
- **WebSocket disconnect:** `WebsocketService.onclose` pushes a synthetic `ERROR` event into `serverEvent$`. `ChatComponent` shows "Connection lost. Please reload." in the status area. Input remains disabled. No auto-reconnect in this iteration.
- **Double-submit:** prevented client-side by disabling the input on `AGENT_STARTED`. Server-side `ERROR` response is handled defensively by re-enabling the input.

---

## Out of Scope

- Auto-reconnect logic
- Routing / multi-page navigation
- Authentication
- Persistent message history across sessions
