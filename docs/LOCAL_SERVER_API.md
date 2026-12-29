# Local server HTTP API

This document describes the first authenticated HTTP API for the explicit
`TWOSEVENCALL_MODE=local` profile. It does not change the existing web profile
or its browser storage.

## Host authentication

The host API uses a bootstrap secret supplied through the process environment:

```bash
TWOSEVENCALL_MODE=local
TWOSEVENCALL_LOCAL_SERVER_BOOTSTRAP_TOKEN=<43-character-base64url-secret>
```

Generate a 256-bit secret with:

```bash
node -p "require('node:crypto').randomBytes(32).toString('base64url')"
```

The host exchanges the secret once at `POST /api/local/auth/bootstrap`. The
server compares it in constant time and returns a signed, 24-hour
`HttpOnly; SameSite=Strict` cookie scoped to `/api/local`. The signing key is
generated on first use and stored in the local data directory as
`.local-server-host-session-key` with owner-only file permissions. It is not
returned to the browser. Deleting that key invalidates existing host sessions.

Mutating requests require an exact same-origin `Origin` / `Host` match. The
bootstrap token is never accepted in a query string or JSON response. A
logout endpoint clears the browser cookie.

The bootstrap credential is an operator secret. Do not expose it through
client-side environment variables, logs, screenshots, source control, or
public reverse proxies. The first API stage is host-only; remote phone and TV
capabilities will use separate pairing flows and cannot reuse this host cookie.
Do not treat an untrusted LAN or an unencrypted public network as a safe place
to expose the host interface.

## Endpoints

| Method | Path | Purpose | Access |
| --- | --- | --- | --- |
| GET | `/api/local/health` | Readiness check; does not expose tournament data | Local profile |
| POST | `/api/local/auth/bootstrap` | Exchange bootstrap secret for host cookie | Same origin + bootstrap secret |
| POST | `/api/local/auth/logout` | Clear host cookie | Same origin |
| GET | `/api/local/sessions` | List persisted tournament sessions and revisions | Host cookie |
| GET | `/api/local/sessions/:id` | Read one persisted session and revision | Host cookie |
| POST | `/api/local/sessions/:id/commands` | Apply an allowed timer or participant command | Same origin + host cookie |

Session creation/import is intentionally not exposed as arbitrary client
snapshot upload. A later application-layer use case will construct a valid
draft from validated setup input so the client cannot overwrite the server's
aggregate, event history, or financial ledger.

## Command contract

The command body is a strict JSON object:

```json
{
  "commandId": "cmd_0123456789abcdef",
  "expectedRevision": 4,
  "command": {
    "type": "timer.pause"
  }
}
```

Unknown fields (including caller-supplied actor identity) are rejected.
Supported commands are the current shared domain commands from
`tournamentTvRemote.ts`: timer pause/resume/set-level and participant late
registration, rebuy, add-on, stack update, elimination and reinstatement.

The server supplies the actor identity as the local host. It does not trust
an actor ID, role, device name or event source from the request body.

The existing `TournamentCommandService` performs strict command validation,
payload-bound idempotency, optimistic revision checks and atomic repository
commit. A repeated command ID with the same payload returns the stored receipt;
reusing it with a different payload returns HTTP 409. A stale revision also
returns HTTP 409 with the current revision and session. Domain-rule rejection
returns HTTP 422. Responses are marked `Cache-Control: no-store`.

## Persistence and notifications

SQLite remains the source of truth. The local runtime composes the SQLite
repository, shared domain command applier, secure event ID generator, SHA-256
payload hasher and command service.

A successful command is committed before the in-process revision publisher is
notified. The current publisher is process-local infrastructure for the next
SSE step; it is not yet a network event stream. Clients can always recover by
reading the persisted session and revision again. Redis and the existing
cloud TV synchronization are not used by this local API.

## Not included in this stage

- Creating or importing sessions through the API.
- Phone/TV pairing, device management and separate viewer/remote capabilities.
- LAN discovery, HTTPS certificates and firewall integration.
- SSE delivery to remote devices.
- Switching the existing UI to the local server.
- Desktop shell and installer packaging.
