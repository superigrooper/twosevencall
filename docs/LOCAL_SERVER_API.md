# Local server HTTP API

This document describes the authenticated HTTP API and storage contracts for
the explicit `TWOSEVENCALL_MODE=local` profile. It does not change the existing
web profile or its browser storage.

## Client module

The typed browser-side API wrapper lives in `src/lib/localServerClient.ts`. It centralizes no-store same-origin requests, profile detection through the health endpoint, Host bootstrap/logout, session and template operations, revisioned commands, and structured HTTP errors. The bootstrap secret is sent only in the Authorization header and is not persisted by the client module.

The authenticated Host screen can create a local draft directly in SQLite. The operator can choose the standard built-in tournament settings or a saved template, select the game type, and optionally provide one player name per line. The UI sends only the setup input to `POST /api/local/sessions`; generated IDs, ledger entries, events, and the initial paused timer remain server-owned. This flow does not read or write the browser tournament store.

A saved draft can be opened from the Host screen and edited through the revisioned command endpoint. The current local editor supports the tournament name, buy-in price, starting stack, and draft participant list (add, rename, remove, and guarded restoration of the most recently removable player). Every operation submits the latest known revision and refreshes the client from the server response; a stale revision is surfaced as a conflict. The server continues to generate participant/entry/event IDs and keeps each existing player's original buy-in ledger entry unchanged when the buy-in rule is updated. The local editor also opens the shared blind-structure editor for levels, breaks, durations, blind progression, ante and small-blind rules, and JSON import/export. Saving the grid submits the entire validated `blindStructure` through the same revisioned command; the browser-only "My structures" action is hidden in the local profile, so this workflow does not write tournament data to browser storage. A separate collapsible section configures rebuy price/chips, availability and per-player limits, add-on price/chips and the eligible break, late-registration closing level, and automatic or custom payout distributions. It previews the prize pool from the immutable participant entry ledger and the projected payout amounts. These settings are saved together through `tournament.draft.update`; when the selected add-on level has no following break, the editor inserts that break and rebuilds the canonical structure spec before submission.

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
public reverse proxies. The Host interface is authenticated separately from device capabilities. Phones and TVs use one-time pairing invitations and path-scoped device cookies; they never receive or reuse the Host cookie.
Do not treat an untrusted LAN or an unencrypted public network as a safe place
to expose the host interface.

## Endpoints

- `GET /api/local/health` — readiness check; local profile only.
- `POST /api/local/auth/bootstrap` — exchange the bootstrap secret for a host cookie.
- `POST /api/local/auth/logout` — clear the host cookie.
- `GET /api/local/network` — list private IPv4 addresses for authenticated Host LAN pairing.
- `GET /api/local/sessions` — list persisted tournament sessions and revisions.
- `POST /api/local/sessions` — create a draft from validated setup input or a saved template.
- `GET /api/local/sessions/:id` — read one persisted session and revision.
- `GET /api/local/templates` — list saved templates.
- `POST /api/local/templates` — save a template from an existing draft.
- `PATCH /api/local/templates/:id` — rename a saved template.
- `DELETE /api/local/templates/:id` — delete a template and clear references from linked sessions.
- `POST /api/local/sessions/:id/commands` — apply a validated timer, participant or host lifecycle command.
- `POST /api/local/sessions/:id/devices/pairings` — issue a short-lived Viewer or Remote invitation for a running tournament.
- `DELETE /api/local/sessions/:id/devices/pairings` — revoke all pending invitations for a tournament.
- `GET /api/local/sessions/:id/devices` — list active connected devices without credential material.
- `DELETE /api/local/sessions/:id/devices` — revoke every device session and pending invitation for a tournament.
- `DELETE /api/local/sessions/:id/devices/:deviceId` — revoke one connected device.
- `POST /api/local/devices/claim` — exchange a one-time invitation for a separate device session.
- `GET /api/local/devices/:deviceId` — read the authenticated device session metadata.
- `POST /api/local/devices/:deviceId/commands` — execute one strict, revisioned Remote command through the local application layer.
- `GET /api/local/devices/:deviceId/stream` — subscribe to read-only tournament snapshots over Server-Sent Events.
- `DELETE /api/local/devices/:deviceId` — revoke the current device session and clear its cookie.

Session, template and Host-side device-list reads require the Host cookie. All
mutating endpoints require an exact same-origin `Origin` / `Host` match.
Host-side mutations (session/template operations, pairing issuance and Host
device revocation) also require the Host cookie. Device claim does not use the
Host cookie; device metadata and self-disconnect use the separate path-scoped
device cookie issued by a successful claim.

## LAN address discovery

The Host-only `GET /api/local/network` endpoint returns the IPv4 addresses
of active, non-internal network interfaces only when they belong to a private
RFC 1918 range. Loopback, link-local, public and IPv6 addresses are omitted.
The response contains the interface name and address, but no host secrets or
device credentials.

The Host device panel uses the selected address together with the protocol and
port of the current Host page to construct a Viewer pairing URL. The
one-time invitation token is placed in the URL fragment, never in the query
string or path. The TV must be connected to the same LAN. When the
computer has multiple network interfaces, the operator selects the address
that belongs to the intended Wi-Fi or Ethernet network.

## LAN device invitations and host access management

The Host issues an invitation with a strict JSON body containing only the role:

```json
{
  "role": "viewer"
}
```

The role is either `viewer` (read-only TV) or `remote` (mobile controller).
Invitations can be created only while the target tournament is `running`. The
server generates a cryptographically random 256-bit base64url token and gives
the raw token to the authenticated Host exactly once in the HTTP 201 response.
The invitation expires after five minutes. SQLite stores only its SHA-256 hash;
unknown body fields and caller-supplied tokens are rejected. The Host response
is marked no-store and uses the same Origin/Host protection as other mutations.

## Claim a device invitation

`POST /api/local/devices/claim` is the only exchange path for a pairing token.
It accepts a strict JSON object with one `token` property; the token is sent
in the request body, never in the URL, query string or Referer. The endpoint
requires an exact same-origin `Origin` / `Host` match but does not require the
Host cookie. The pairing repository consumes the invitation and creates the
device capability session atomically. Replays return HTTP 400, expired
invitations return HTTP 410, and a second active Remote claim returns HTTP 409
without consuming that still-pending invitation.

On success the server generates a fresh 256-bit device token and returns only
the device ID, tournament ID, role and expiry in the JSON body. The raw device
token is never returned to JavaScript: it is set as an HttpOnly cookie named
`twosevencall_local_device`, with `SameSite=Strict`, `Secure` on HTTPS and a
Path scoped to `/api/local/devices/:deviceId`. The cookie expires with the
24-hour device session. SQLite stores only the SHA-256 token hash. Each device
has its own path-scoped cookie; the Host cookie and bootstrap secret are never
shared with a phone or TV.

`GET /api/local/devices/:deviceId` authenticates the cookie against the stored
hash, expiry and revocation state, and updates `lastSeenAt`. It returns only
device metadata. `DELETE /api/local/devices/:deviceId` performs a same-origin
self-disconnect, revokes that device session and clears its path-scoped cookie.
A Host-side revocation immediately makes the same cookie unusable. Device
session metadata and raw tokens are never exposed by the response body.

`GET /api/local/devices/:deviceId/stream` opens an authenticated
Server-Sent Events connection for the device's tournament. The first message
is a complete `snapshot` event; its `id` is the SQLite revision. Each
committed revision for this tournament causes the server to reload the
aggregate from SQLite and publish a fresh minimal
`projectTournamentTvSnapshot` projection. The stream never exposes the full
aggregate, event history, financial ledger, token hashes or other device
credentials.

A reconnect always starts with a new full snapshot; `Last-Event-ID` replay is
not required because the stream is a state projection, not an event log. The
server sends a named `heartbeat` event every 15 seconds and revalidates the
path-scoped device cookie during each heartbeat. A revoked or expired session produces
`access-revoked` and closes the stream. When the tournament stops running,
the server sends `session-ended` and closes the stream. Cancelling the HTTP
request removes the revision subscription and heartbeat timer. The stream
uses the process-local revision publisher and SQLite; it does not depend on
Redis.

`GET /api/local/sessions/:id/devices` returns active, unexpired sessions with
their device ID, role, creation/expiry/last-seen timestamps and revocation
state. It never includes the stored token hash. The Host can revoke one device
with `DELETE /api/local/sessions/:id/devices/:deviceId`, revoke all devices
and pending invitations with `DELETE /api/local/sessions/:id/devices`, or
revoke only pending invitations with `DELETE /api/local/sessions/:id/devices/pairings`.
All mutations require Host authentication and same-origin validation.

## Local TV viewer connection

The shared TV page uses the local transport when opened with
`/tournaments/tv?mode=local#<pairing-token>`. The one-time pairing token is
placed only in the URL fragment, so it is not sent in the HTTP request or
Referer. The page posts it to `POST /api/local/devices/claim` in a JSON body.
After a successful claim, the page removes the fragment and replaces the URL
with `/tournaments/tv?mode=local&deviceId=<device-id>`. The device ID is an
identifier, not a credential; access is carried only by the path-scoped
HttpOnly device cookie.

The page opens `EventSource` at
`/api/local/devices/:deviceId/stream`. It renders the initial `snapshot`
and subsequent revision snapshots using the same TV presentation as the
existing cloud mode. The server's `heartbeat` events update connection
status. On a network interruption, EventSource reconnects and the server
sends a fresh full snapshot; the browser does not need the cloud TV cache or
Redis. Reloading the page uses the device ID and HttpOnly cookie without
reclaiming the consumed invitation. Host revocation or expiry ends the view.

The existing cloud TV route remains unchanged and continues to use its
`?id=<stream-id>#<viewer-token>` link format.

## Local mobile Remote controller

The mobile controller uses the existing `/tournaments/remote` page with
`?mode=local#<pairing-token>`. The one-time token stays in the URL fragment and
is submitted only in the JSON body of `POST /api/local/devices/claim`. After a
successful claim, the page removes the fragment and replaces the URL with
`?mode=local&deviceId=<device-id>`. Reloads authenticate with the separate
path-scoped HttpOnly device cookie; the Host credential is never sent to the
phone.

The controller subscribes to
`GET /api/local/devices/:deviceId/stream`, the same minimal read-only snapshot
stream used by the TV. It does not open the cloud Redis/Upstash transport.
The server sends a complete snapshot on connect and reconnect, and committed
revisions arrive over SSE. A revoked capability ends the stream.

Remote commands are sent directly to
`POST /api/local/devices/:deviceId/commands`. The strict JSON body contains
only:

```json
{
  "commandId": "remote-command-0001",
  "expectedRevision": 4,
  "command": {
    "type": "timer.pause"
  }
}
```

The endpoint requires a valid device cookie with the `remote` role and an exact
same-origin request. Viewer devices receive HTTP 403. The caller cannot supply
an actor identity; the server attributes the event to the authenticated
device. The allowed command schema is the existing `tournamentTvRemote.ts`
contract, so Host-only commands such as tournament start, draft edits, timer
synchronization and history undo are not available to the mobile controller.

The local `TournamentCommandService` checks the expected SQLite revision,
validates the domain transition, binds the command ID to its canonical payload,
and commits the receipt with the updated aggregate atomically. Exact retries
return the original receipt without applying the operation twice. Reusing the
same ID with a different payload returns HTTP 409; a stale revision returns
HTTP 409 with the current revision. Domain-rule rejection returns HTTP 422.

Command responses contain only the revision and the same minimal TV snapshot
projection used by the SSE stream. They do not return the full session
aggregate, operation history, participant financial ledger, device token or
other Host-only data. If the HTTP response is lost, the phone can resend the
same command ID and payload to recover the stored receipt safely.

## Create a tournament draft

`POST /api/local/sessions` accepts a strict JSON object containing only setup
data. For a new custom draft its fields are `name`, optional `gameType`,
complete `settings` and optional `players`. A request may instead provide
only `templateId` and optional `name` / `gameType` / `players` to create
a fresh draft from a stored template.

- `name` is required for a custom draft and trimmed/limited to 80
  characters; for a template draft it is optional and defaults to the template
  name.
- `gameType` is optional and accepts `standard` or `horse`.
- `settings` is required for a custom draft and validated with the same
  settings normalizer used for persisted browser data. Blind rows,
  buy-in/rebuy/add-on rules and payout settings are normalized before the
  aggregate is constructed.
- `templateId` is an alternative to `settings`. The server loads the saved
  template and uses its validated settings; the request cannot combine a
  template ID with replacement settings.
- `players` is optional, with at most 500 names of at most 80 characters.
  Blank names are ignored, matching the browser draft-creation behavior.
- The request body is limited to 256 KiB. Unknown top-level properties are
  rejected.

The server creates the session, participant and entry IDs, buy-in ledger
entries, registration events and event actor. The initial state is always a
`draft` with a paused timer, empty remote-command receipts and revision 0.
The client cannot supply an aggregate ID, participants, entries, event history,
completion state, timer state, revision or actor attribution. The endpoint
returns the created `session` and `revision` with HTTP 201.

The web Zustand store and local API call the same pure draft factory, keeping
initial player, ledger, event and timer semantics aligned between profiles.
When `templateId` is supplied, the new aggregate records that template ID
and receives fresh participant, entry and event IDs. Existing template data
is never copied as a session snapshot. Importing existing browser sessions
and backups remains a separate migration feature.

## Local tournament templates

Templates are stored in SQLite separately from tournament sessions. A template
contains only a name and validated tournament settings; it does not contain
players, financial entries, timer state or event history.

### Save a template from a draft

`POST /api/local/templates` accepts a strict object with `sessionId` and an
optional `name`. The server reads the session itself and only saves settings
when its status is `draft`. If no name is supplied, the draft name is used.
The request cannot submit settings or a template snapshot of its own.

### Rename a template

`PATCH /api/local/templates/:id` accepts only `{ "name": "New name" }`.
Names are trimmed and limited to 80 characters. Renaming a template does not
rewrite sessions that were previously created from it; those sessions already
have their own settings snapshot.

### Delete a template

`DELETE /api/local/templates/:id` removes the template and, in the same SQLite
transaction, clears matching `templateId` references from saved sessions.
Each changed session receives an updated timestamp and its revision increases
by one. The local revision publisher is notified after the transaction commits.
Deleting a missing template returns HTTP 404.

### Create a draft from a template

Send `POST /api/local/sessions` with `templateId` and omit `settings`.
The server loads the template, validates its settings again and creates a new
draft with fresh IDs, an empty roster and a paused timer. The new session keeps
the template ID until the template is deleted. A caller may provide a new
`name`; otherwise the template name is used.

Template reads and mutations are Host-only. SQLite schema v2 adds template
storage without changing existing tournament sessions. Schema v3 adds
`local_device_pairings` and `local_device_sessions` for LAN device access.
Those tables persist only token hashes, role, expiry, last-seen and revocation
metadata; raw pairing and device tokens are returned only once to the caller
that is allowed to deliver them. Pairing invitations are consumed atomically,
cannot be replayed, and a tournament can have only one active Remote session
at a time while multiple Viewer sessions are allowed. The Host API issues
five-minute Viewer/Remote invitations and supports listing and revoking device
access. The device claim route, separate 24-hour HttpOnly device cookies,
server-side authentication, last-seen updates and self-disconnect are
implemented. Phone/TV pages, QR display and LAN discovery remain separate
UI/network steps. SQLite online backups include templates and local device
capability metadata automatically.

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
The endpoint accepts the current shared remote commands from
`tournamentTvRemote.ts`: timer pause/resume/set-level and participant late
registration, rebuy, add-on, stack update, elimination and reinstatement. It
also accepts Host-only application commands that are not part of the mobile
remote schema and cannot be submitted by a Remote actor: `tournament.start`,
`timer.sync`, draft updates and draft participant operations.

### Edit a tournament draft

Draft edits use the same command envelope, revision checks and payload-bound
idempotency as tournament start. The supported Host-only commands are:

- `tournament.draft.update` — optionally update `name` and/or `settings`.
  Settings are normalized with the same validator used when a draft is created.
- `participant.draft.add` — register a player in the draft. The server
  creates the player ID, buy-in entry and registration event using the
  tournament's current buy-in rules.
- `participant.draft.rename` — change a participant's name and append a
  `participant-renamed` event.
- `participant.draft.remove` — remove a participant while recording the
  participant snapshot and original roster position in an immutable event.
- `participant.draft.restore-removal` — append a compensation event and
  restore that snapshot at its original position, only while the existing
  history guard confirms no later operation makes restoration unsafe.

All these commands are rejected after the tournament leaves `draft`. Invalid
settings, missing participants and unavailable restorations return HTTP 422;
the aggregate and revision are not changed. The server generates IDs and
actor attribution. The request cannot supply a replacement participant list,
event history or complete session snapshot. Command bodies are limited to
256 KiB to allow validated blind structures to be submitted.

The browser Zustand store and local server use the same pure draft command
transitions, so buy-in ledger, participant history and restoration semantics
stay aligned. Template persistence remains a separate stage.

### Start a tournament

After creating a draft and registering at least two players, the Host submits
the normal revisioned command envelope with:

```json
{
  "commandId": "cmd_0123456789abcdef",
  "expectedRevision": 0,
  "command": {
    "type": "tournament.start"
  }
}
```

The server runs the same `validateTournamentForStart` rules as the browser
manager. On success, the session becomes `running`, the first blind row starts
with its configured duration, the timer is unpaused and a server-attributed
`tournament-started` event is appended. Invalid setup returns HTTP 422 with
the validation message; the draft and revision remain unchanged. The command
uses the same payload-bound idempotency and optimistic revision guarantees as
other state transitions.

The server supplies the actor identity as the local host. It does not trust
an actor ID, role, device name or event source from the request body.

The existing `TournamentCommandService` performs strict command validation,
payload-bound idempotency, optimistic revision checks and atomic repository
commit. A repeated command ID with the same payload returns the stored receipt;
reusing it with a different payload returns HTTP 409. A stale revision also
returns HTTP 409 with the current revision and session. Domain-rule rejection
returns HTTP 422. Responses are marked `Cache-Control: no-store`.

### Operate a running local tournament

The local host screen opens both running and completed sessions. A running
session displays the current and next blind rows, the remaining time, prize
pool and participant stacks. Timer controls submit the same revisioned command
envelope as the start and draft operations:

- `timer.pause` and `timer.resume` pause or resume the timer.
- `timer.set-level` selects a structure row and resets its configured duration.
- Host-only `timer.sync` catches up an expired timer after a suspended tab,
  reload or application restart. The server calculates how many rows elapsed,
  appends automatic level-change events, and marks the final row finished when
  the full structure has elapsed.

The browser countdown is a display derived from the server timestamp; it is
not persisted every second. When it reaches zero, the host requests
`timer.sync`; SQLite remains authoritative for the recovered row and time.
The command is rejected when the server determines that the current level has
not yet expired. A stale revision response includes the current session so the
host can recover without overwriting another operation.

### Operate on tournament participants

The local live screen exposes participant operations through the same revisioned
host command endpoint. Late registration creates a new participant with the
configured buy-in and starting stack. Rebuy and add-on buttons are enabled only
when the current level or break and the participant's purchase limits allow
them; each purchase records the configured amount, chips and level in the
participant ledger and updates a known stack.

Manual stack corrections are persisted as `participant.set-stack` events.
When a previous stack is known, the domain distributes the difference evenly
across the other active players so that chips are neither created nor lost.
Elimination records the finish place, sets the eliminated stack to zero and
redistributes those chips among the remaining active players. Eliminating the
last opponent completes and pauses the tournament automatically. Reinstating
an eliminated player returns them to the active list and recalculates the
remaining finish places. All actions use optimistic revisions, idempotency
receipts and the shared domain transition rules.

The local live screen also exposes a browsable operation history, newest first,
with the event time, actor name and device label when recorded. The Host-only
`tournament.event.undo` command accepts an `eventId`; the server re-evaluates
the existing undo-safety rules against the current session revision before
applying it. An unsafe or already compensated event is rejected with HTTP 422.
A successful undo appends a compensation event that references the original
event, preserving the complete audit trail instead of deleting or rewriting
history. The same shared domain transition is used by the browser tournament
store and the local server.

## Persistence and notifications

SQLite remains the source of truth. The local runtime composes the SQLite
repository, shared domain command applier, secure event ID generator, SHA-256
payload hasher and command service.

A successful command is committed before the in-process revision publisher is
notified. Authenticated device streams subscribe to that publisher and reload
the latest session from SQLite before sending a new minimal TV snapshot. The
publisher is process-local and does not retain an event log; every connection
and reconnection starts with a full snapshot, so no update is lost across a
network interruption or server restart. Redis and the existing cloud TV
synchronization are not used by this local API.

## Not included in this stage

- Importing sessions or templates from the browser profile and backup files.
- HTTPS certificates and firewall integration.
- ICM settlement and report exports.
- Desktop shell and installer packaging.
