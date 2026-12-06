
# Factory Traffic & Bay Interlock System

Internal Factory Logistics & Bay Interlock console for a manufacturing plant.
Forklifts, AGVs, delivery trucks, and emergency vehicles share narrow corridors.
The system exposes a REST transport layer, a framework-agnostic domain engine,
a persisted state/audit layer, and a simulated PLC/controller adapter.

This repository contains:

- `server/` — Express + TypeScript + Prisma (SQLite) backend and domain engine.
- `client/` — React 19 + Vite + Tailwind Operator Console.

---

## 1. Quick Start

Requirements: Node.js 20+, npm.

```bash
# install
npm install
npm install --prefix server
npm install --prefix client

# create local environment files (PowerShell / Windows)
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
# On macOS/Linux use:
# cp server/.env.example server/.env && cp client/.env.example client/.env

# database (SQLite, relative to server/prisma)
npm run db:migrate --prefix server
npm run db:seed --prefix server

# run API (http://localhost:5000) and console (http://localhost:5173)
npm run dev
```

The `.env` files are intentionally gitignored; `.env.example` is committed and
must be copied before running Prisma migrations.

Or separately:

```bash
npm run dev:server
npm run dev:client
```

Environment files:

- `server/.env` — `DATABASE_URL="file:./dev.db"`, `PORT=5000`, `CLIENT_URL=http://localhost:5173`
- `client/.env` — `VITE_API_URL=http://localhost:5000`

Useful checks:

```bash
npm run typecheck --prefix server
npm test --prefix server
npm run build --prefix client
```

The seed creates **Junction A** (`JUNCTION_A`). Junctions B/C/D can be created
at runtime through `POST /api/junctions` or the console form; the engine and UI
are direction/junction agnostic and do not hardcode Junction A.

---

## 2. API Reference

All endpoints are JSON. The junction identifier accepts either the database
`id` or the junction `code` (case-insensitive), including telemetry, commands,
transitions, and controller routes.

Machine-readable API collection: [`server/docs/openapi.yaml`](server/docs/openapi.yaml)
(import into Postman, Swagger UI, or any OpenAPI 3.0 tool).

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Liveness probe |
| GET | `/api/junctions` | List junctions (with signals + queues) |
| POST | `/api/junctions` | Create/configure a junction |
| GET | `/api/junctions/:id` | Junction detail |
| GET | `/api/junctions/:id/state` | Live state: signals, queues, mode, controller, active transition, pending command, active override |
| POST | `/api/junctions/:id/recover` | Operator-acknowledged reset: force ALL_RED + AUTOMATIC |
| GET | `/api/junctions/:id/history` | Filterable immutable audit log |
| POST | `/api/junctions/:id/commands` | `MANUAL_GREEN_REQUEST` / `RETURN_TO_AUTOMATIC` |
| POST | `/api/junctions/:id/transitions/green` | Direct transition intent (still safety-validated) |
| GET | `/api/junctions/:id/transitions` | Transition plan history (`?status=`) |
| POST | `/api/telemetry/events` | Idempotent vehicle telemetry ingestion |
| POST | `/api/controller/ack` | Manual ACK / NACK / OFFLINE for a pending command |
| GET | `/api/controller/pending` | Pending controller commands (`?junctionId=`) |
| GET | `/api/controller/status/:junctionId` | Persisted controller + signal status |
| POST | `/api/controller/simulation/config` | Configure next simulated response |
| POST | `/api/controller/simulation/online` | Simulate controller ONLINE/OFFLINE |

### Telemetry payload

```json
{
  "event_id": "0e0d8f3a-...",
  "junction_id": "JUNCTION_A",
  "vehicle_id": "TRK-1042",
  "vehicle_type": "TRUCK",
  "event_type": "VEHICLE_ARRIVED",
  "direction": "NORTH",
  "sequence_no": 1,
  "timestamp": "2026-12-07T10:00:00.000Z"
}
```

`vehicle_type`: `EMERGENCY | TRUCK | FORKLIFT | EMPLOYEE_VEHICLE`
`event_type`: `VEHICLE_ARRIVED | VEHICLE_CLEARED`
`direction`: `NORTH | SOUTH | EAST | WEST`

Responses:

- `201 PROCESSED` — applied to queues.
- `200 DUPLICATE` — `event_id` already seen; no side effects.
- `202 OUT_OF_ORDER` — stored for traceability, queue unchanged.
- `409 REJECTED` — e.g. clearing an empty queue (queue never drops below 0).
- `400` — malformed payload (Zod validation).

### Command payload

```json
{ "command": "MANUAL_GREEN_REQUEST", "direction": "EAST" }
{ "command": "RETURN_TO_AUTOMATIC" }
```

Clients submit **intents only**. They can never write raw signal states.

### History filters

`GET /api/junctions/:id/history?eventType=EMERGENCY_PREEMPTION_REQUESTED&direction=EAST&mode=EMERGENCY&from=2026-12-01T00:00:00.000Z&limit=50&offset=0`

Supported filters: `eventType`, `direction`, `mode`, `entityType`, `from`, `to`,
`limit` (1–200), `offset`. Ordered newest-first.

---

## 3. Architecture & Concurrency Strategy

Layered separation:

```
REST routes (transport)
   -> application services (telemetry, commands/arbitration, transitions, recovery)
      -> domain engine (framework-free state machine, scheduling, invariants)
         -> persistence (Prisma / SQLite: junction state, queues, transitions, audit)
         -> controller adapter (simulated PLC: ACK/NACK/OFFLINE/delayed)
```

The domain layer (`server/src/domain`) imports no Express, no Prisma, and no
browser code. It can be unit-tested with plain objects (see
`server/src/domain/__tests__`).

### Race-condition prevention

1. **Per-junction actor** — `JunctionActor` (`server/src/domain/junction-actor.ts`)
   chains promises per `junctionId`. `telemetry`, automatic scheduling, manual
   commands, emergency preemption, and controller stage execution for the same
   junction run in a serialized order. Different junctions run independently.
2. **Plan-level reservation** — `startGreenTransition` synchronously reserves a
   junction in `activePlans` before any await, so two concurrent callers cannot
   both build a plan. The reservation also carries a cooperative
   `cancelRequested` flag.
3. **Database transactions** — telemetry ingestion, queue updates, transition
   plan creation, and command acknowledgement are transactional. Queue
   decrements use `count > 0` guards, and event/sequence uniqueness constraints
   are the final guard against concurrent duplicate writes.
4. **Idempotency** — `event_id` is unique; per-vehicle `sequence_no` is advanced
   atomically through `VehicleSequenceCursor`.
5. **Desired vs actual** — controller commands never mutate actual signals
   until an ACK is received. The console renders both values for every direction.

Limitation (documented trade-off): the actor is **in-process**. This is safe for
one API instance. If the backend is horizontally scaled, the actor must be
replaced by a distributed lock (e.g. Postgres advisory locks / Redis) or a
single-writer queue.

---

## 4. Scheduling & State Machine

### Scheduling formula

For each direction, with `now` supplied by the caller (deterministic; the engine
never reads the clock internally):

```
QueueScore      = queueCount * 10
PriorityScore   = highest priority vehicle in queue
                  EMERGENCY=100, TRUCK=60, FORKLIFT=30, EMPLOYEE_VEHICLE=10
WaitScore       = min(floor(waitSeconds), 300) * 2
StarvationBonus = 0                                      if wait < 120s
                = 500 + min(extraWaitSeconds, 300) * 5    if wait >= 120s
TotalScore      = QueueScore + PriorityScore + WaitScore + StarvationBonus
```

- Scores are aggregated per axis: `NORTH_SOUTH` and `EAST_WEST`.
- The highest-scoring axis is selected; only directions with a non-empty queue
  are returned.
- If any direction is starved (>= 120s), starvation protection overrides normal
  scoring and selects the longest-waiting direction's axis.
- Equal aggregate scores use a deterministic tie-break: `NORTH_SOUTH` wins.
- Full details: `server/docs/scheduling-policy.md`.

Scheduling only returns a decision. It never changes signals directly; the
safety-validated transition service performs execution.

### State machine and safety invariants

```
GREEN -> YELLOW (5s) -> ALL_RED (2s) -> GREEN
```

- No direct GREEN -> GREEN; clearance is mandatory.
- NORTH/SOUTH and EAST/WEST must never be GREEN simultaneously (checked for both
  desired and actual signals on every state transition).
- Transitions are persisted as ordered stages before execution begins.
- Each stage is dispatched to the controller; actual signals change only after
  a successful ACK. NACK, OFFLINE, or acknowledgement timeout changes no actual
  signal and moves the junction to `FAIL_SAFE` (controller `DEGRADED`/`OFFLINE`).
- Timers use non-blocking `setTimeout` in the transition orchestrator; HTTP
  handlers never call blocking `sleep`.

### Emergency preemption

`EMERGENCY` arrival:
1. Validates the controller is ONLINE.
2. Cancels any active manual override.
3. Sets mode `EMERGENCY` and writes an audit entry.
4. Requests cooperative cancellation of the in-flight plan.
5. Waits (outside the actor) until the plan stops at a safe stage boundary.
6. Starts a fresh GREEN plan for the emergency direction, which still obeys
   YELLOW -> ALL_RED -> GREEN based on the settled actual state.

When the last emergency vehicle clears, the junction returns to `AUTOMATIC` and
normal scheduling resumes.

### Manual override arbitration policy

- **Conflicting operator commands**: only one active manual override is allowed
  per junction; a second `MANUAL_GREEN_REQUEST` is rejected with `409`.
  `RETURN_TO_AUTOMATIC` cancels the active override immediately.
- **EMERGENCY during MANUAL**: emergency always wins. The manual override is
  cancelled, mode becomes `EMERGENCY`, and the emergency transition executes.
- **Manual override expiration**: overrides expire after 5 minutes. On expiry
  the override is marked `EXPIRED`, the junction returns to `AUTOMATIC`, an
  audit entry is written, and normal scheduling resumes.
- **Manual commands during EMERGENCY / FAIL_SAFE / OFFLINE controller** are
  rejected.

---

## 5. Crash Recovery Protocol

Everything that defines state survives restarts: junction mode, controller
status, signals (desired + actual), queues, telemetry events, transition plans,
controller commands, manual overrides, and the audit log.

On startup, `recoverAfterRestart()` (`server/src/recovery/recovery.service.ts`)
runs before the HTTP server begins listening:

1. Expire manual overrides whose `expiresAt` has passed.
2. Find transitions still `PENDING`/`RUNNING` and mark them `INTERRUPTED`.
3. Find controller commands still `PENDING` and mark them `TIMEOUT`.
4. For every affected junction, move to `FAIL_SAFE` + controller `DEGRADED` and
   write a `CRASH_RECOVERY_FAIL_SAFE` audit entry.
5. Re-arm expiry timers for still-valid manual overrides.
6. Log a recovery summary.

Why FAIL_SAFE: if the process dies after issuing a command but before persisting
the ACK, the last stored actual state may not match the physical controller. The
safe assumption is unknown, so the junction requires an operator decision.

**Mid-transition crash handling**: the mandatory clearance is re-established,
not resumed optimistically. An operator confirms the physical intersection is
clear and calls `POST /api/junctions/:id/recover` (the console exposes
"Recover / All-Red Reset"). That forces every signal to RED, cancels in-flight
work, returns the junction to `AUTOMATIC`, and writes
`OPERATOR_RECOVERY_RESET` to the audit log.

---

## 6. Assumptions / Questions / Requirement Issues

- **Axes**: assuming each junction has exactly four approaches with the fixed
  conflicting pairs N/S vs E/W. A richer layout would need a configurable
  conflict matrix; the engine is structured so directions are data, not magic
  constants, but the conflict pairs are currently fixed to those two axes.
- **Controller scope**: the simulated controller's ONLINE/OFFLINE toggle applies
  to all junctions (one shared simulator). A real plant would have one controller
  per junction; the adapter boundary makes that replaceable.
- **Single-writer concurrency**: the actor is in-process. Multi-instance
  deployment would need distributed locking.
- **Sequence semantics**: `sequence_no` is treated as per-vehicle and monotonic.
  Out-of-order events are persisted but not applied, and reused sequence numbers
  are rejected to preserve traceability.
- **Emergency identification**: emergencies are inferred from
  `vehicle_type == EMERGENCY`; there is no separate siren/hardware input.
- **Manual override duration**: 5 minutes is an assumption; no requirement value
  was supplied.
- **Authentication/RBAC**: out of scope for this assessment; the console assumes a
  trusted operator network.
- **Real-time transport**: implemented with polling (1.5s). SSE/WebSocket/MQTT
  are natural next steps but were deprioritized in favor of safety and
  consistency.
- **Requirement issue**: "DEGRADED / FAIL_SAFE" is ambiguous about whether both
  are entered. This implementation sets controller status to `DEGRADED`/`OFFLINE`
  and junction mode to `FAIL_SAFE` on controller divergence/timeout, and treats
  `DEGRADED` as a controller-health value.

---

## 7. Implementation Status & Next Steps

### Completed

- Domain engine: safety invariants, state machine, deterministic scheduler,
  vehicle priority, starvation protection.
- Idempotent telemetry ingestion (dedupe, out-of-order, queue floor).
- Per-junction concurrency actor and plan reservation.
- Controller adapter: ACK, NACK, OFFLINE, delayed ACK, manual ACK, timeout ->
  FAIL_SAFE.
- Desired vs actual signal tracking and persistence.
- Manual override, return-to-automatic, expiry, emergency preemption.
- Dynamic junction creation and junction switching.
- Filterable immutable audit history API.
- Pending command listing + manual acknowledgement API.
- Crash recovery on startup + operator recovery reset.
- Id/code resolution across telemetry, commands, transitions, and controller routes.
- Transition-safe operator recovery and emergency-clear handling (in-flight plans
  are cancelled and awaited before mode changes).
- Operator Console: live intersection, desired vs actual, queues, mode,
  controller status, telemetry simulation, emergency, manual override, stress
  test, controller simulation/ACK, audit filtering, junction create/switch,
  loading/disabled/error states, backend-online detection.
- Backend unit tests (102 passing) and production builds for server and client.

### Partial / known limitations

- Real-time updates use polling, not SSE/WebSocket.
- Actor is single-process only.
- Controller online toggle is global.
- Audit history is server-filtered with simple offset pagination (no full-text).

### Next steps

1. Add SSE endpoint (`GET /api/junctions/:id/stream`) for push updates.
2. Add per-junction controller instances and MQTT ingestion (bonus).
3. Add integration tests around HTTP handlers and crash recovery.
4. Add authentication/authorization and operator identity in audit entries.
5. Add configurable junction topology/conflict matrix for junctions B–D.
6. Add rate limiting and structured request logging.

---

## 8. AI / Tool Usage

- AI coding assistant (opencode) was used to review the existing backend,
  identify compile/routing gaps, implement the missing endpoints (audit history,
  pending commands, recovery reset), add emergency preemption handling, add
  crash recovery, build the React operator console, and draft this README.
- The developer remains responsible for the safety logic, review, and
  verification. Verification performed: TypeScript typecheck, 102 unit tests,
  production builds for server and client, and live smoke tests covering
  idempotency, out-of-order telemetry, queue underflow, manual ACK flow,
  emergency preemption during an active transition (zero conflicting greens),
  and crash recovery after a forced kill.

---

## Repository Structure

```
factory-traffic-interlock/
  server/
    prisma/            schema, migrations, seed, SQLite dev.db
    docs/              scheduling-policy.md
    src/
      app.ts           Express wiring + error handler
      server.ts        startup + crash recovery
      domain/          framework-free engine (state machine, safety, scheduler, actor)
      telemetry/       idempotent ingestion
      transitions/     plan persistence + orchestration/preemption
      controllers/     adapter, simulator, persistence
      commands/        manual/emergency arbitration
      junctions/       junction CRUD, state, audit history, recovery reset
      recovery/        startup reconciliation
  client/
    src/
      api/             typed API client
      components/      console UI
      hooks/           polling
      lib/             formatting/ids
      App.tsx          operator console
```
