# Traffitect — M7: Traffic Flows & Junction Signals Contract

**Target branch:** `experiment/clipper2`  
**Status:** implementation complete; Canvas acceptance complete  
**Prerequisites:** M5 deterministic source routing, M5.2a/b source-junction topology and geometry, M6 pure directed lane graph and lane routing.

## 1. Objective and boundaries

Introduce a **pure, deterministic transport demand/flow model and junction signal controller** over the M6 lane graph. M7 must answer: where traffic wants to go, which turns conflict, and which movements are permitted during each signal phase. It must NOT create moving cars, traffic physics, queue animation, real-time engine scheduling or M8/M9 analytics.

Keep M5 source routes and M6 lane route results unchanged for identical inputs. Do not create another mutable road/lane graph. Derived flow and signal artifacts are keyed to current accepted source topology and M6 stable lane/connector IDs. Right-hand traffic remains the baseline.

## 2. Mandatory architecture investigation

Before coding inspect the M6 contract and actual implemented `laneGraph`, `laneRouter`, closure handling, CityScene, Zustand store, RoadToolPanel, read-only dev bridge, M5 routing contract, roadmap, parity audit, existing tests and legacy flow/signal code **read-only**. Provide a brief implementation plan and precise ID, unit, geometry and versioning policies. Do not assume M6 supports one-way roads or multiple lanes. Clarify which transitions have geometry suitable for conflict detection.

## 3. Demand and route assignment (pure M7 flow model)

Define serializable validated input: **traffic demand between reachable origins and destinations**, with stable source-node or lane-entry/exit identifiers; nonnegative finite rate measured in vehicles/hour; optional seed or explicit ordering if needed. Prefer explicit manual/sample OD pairs for M7, not an invented city-wide stochastic generation mechanism.

Resolve each OD through the existing directed M6 lane router and assign rate to its lanes and transitions. Include typed outcomes for assigned, invalid endpoint, unreachable, closed/unavailable, zero demand. Use deterministic tie-breaking/iteration independent of array order. For repeated OD pairs define a documented aggregation rule; ensure conservation at intermediate connectors, no duplication/disappearance of demand and no infinite/negative values.

Aggregate desired flow per lane, connector, and junction movement. Define a clear **requested demand vs permitted service** boundary: M7 may compute idealized phase-gated passage rate, but must not claim actual throughput, delay, queues or congestion without M8 simulation. Closure/topology/Undo/Redo/Reset edits must recompute or explicitly invalidate derived assignments, never leave stale IDs.

## 4. Signal model and conflict-safe phases

Create pure types/modules for: `JunctionSignalPlan`, `SignalPhase`, movement permissions (M6 connector IDs), deterministic plan validation, `SignalControllerState`, and time query `getSignalStateAtTime(plan, t)` with no timers or wall-clock access. Explicitly represent uncontrolled junctions; no signal plan should be required at every junction.

Signal plans for supported T/X junctions: deterministic default/fixed-time phases in seconds, minimum positive duration, bounded cycle, explicit all-red/clearance as required. Define initial phase and modular cycle semantics including boundary times, negative time handling (reject or normalize documented), and identical repeated queries. Signal transitions must show permitted/prohibited movements consistently.

**Critical:** detect conflicting paths within a junction using supported transition geometry, or a deliberately conservative validated movement-conflict model. Never allow simultaneous unsafe crossing/merging movements merely because they originate from different roads. Opposing through and protected turns require an explicit safe policy; where conflicts cannot be proven safe, use exclusive protected movements or reject plan with diagnostics. Do not infer safe conflicts from turn labels alone. If the M6 connectors lack reliable movement paths, explicitly add a pure conflict resolver/geometry layer or conservative exclusivity fallback; don't claim full traffic-engineering accuracy.

Turn restrictions, lane directions and U-turn policy from M6 remain authoritative. Red/green is granted to **movements**, not necessarily whole roads. Define unsignalized movement permissions separately without implying real-world give-way priority is implemented.

## 5. Controller semantics and state ownership

Signals are user-configurable source *plans/settings* referenced by stable source junction IDs; evaluated phase and permitted-movement set are pure derived data. Keep an explicit distinction between durable plan definitions, selected junction, temporary hover/UI state and derived snapshots. Avoid storing an independently ticking mutable `phase` that can drift from a deterministic time reference.

M7 should expose a user-controlled **inspection time** (e.g. slider/play-free manual step; no automatic simulated clock required) to inspect a signal cycle; use this to validate deterministic phases visually. Network changes must remove/revalidate missing junction plans and reassess connector memberships. Handle closure, split, Delete, Upgrade, Reset, Undo/Redo and restoration atomically or with documented invalidation rules; preserve histories without stale selection or signal overlays. Adding/changing a plan should have a defined Undo/Redo boundary if the current store history architecture supports it; otherwise document an explicit isolated configuration history rather than silently ignoring history expectations.

## 6. Minimal meaningful UI / visual inspection

Add a compact Traffic/Signals inspection section or tool mode without cluttering Build/Route. Allow:
- Display OD demand input or deterministic sample scenario (units veh/h).
- View selected junction and valid phase plan, cycle length, active phase and allowed movement identifiers in human-readable terms (not raw IDs as primary labels).
- Toggle non-raycastable flow overlay (directions/intensity **requested**, not actual cars).
- Toggle signal overlay showing allowed vs blocked movements at a selected time, with clear color/shape distinctions and color-blind-friendly states.
- Select junction on 3D map via real source node, not merely apparent pavement intersection; do not steal existing Build/Route pointer gestures.
- Show invalid or unsupported junction diagnostics, no fake green signals.

UI must never visually imply a road has physical queues/vehicles or simulated throughput. No mandatory complex flow editor or timing optimization in M7; minimal deterministic defaults and editability sufficient for inspection.

## 7. Core invariants and tests (regression-first)

Write RED cases before implementation, prove GREEN. Cover at least:

1. One OD on a straight lane route assigns exact requested flow to correct directed lane(s).
2. Aggregating shared OD corridors and branches preserves totals and determinism across input permutations.
3. Invalid, disconnected, closed endpoints and zero/non-finite/negative demands yield typed results, not NaNs.
4. Straight/cubic and explicit T/X junction connector flow follows M6 routing; unsnapped crossings stay disconnected.
5. Closed/open road, inherited split closures, Undo/Redo, Delete/Upgrade/Reset invalidate or rebuild flow consistently.
6. Unique stable signal/junction/movement IDs and deterministic plan validation.
7. Safe phase conflict checks including T/X left turns, crossing/merging and conservative ambiguous geometry fallback.
8. Exact time boundaries (t=0, phase ends, cycle wrap, long elapsed time), invalid durations and all-red/clearance policy.
9. Signal permission computed per connector; unsupported plans cannot silently show green.
10. Manual time change modifies derived signal overlays, not source topology or lane routes.
11. UI pointer isolation and regression coverage for M4 RMB/cancel, M5 progressive routing, Curve snapping, M6 lane debug overlay.

Do not substitute screenshot snapshots for numeric/conservation/conflict assertions.

## 8. Mandatory Playwright acceptance — real 3D Canvas

Use actual browser clicks/drags for construction; test-only world-to-screen helper may locate points but must not directly insert roads instead of Canvas interactions.

A. Build straight/cubic network and input/sample OD; verify desired lane/connector flow numerically and with arrows.

B. Construct explicit T-junction; choose it on map; show safe phase plan, allowed movements and different states at phase boundary.

C. Construct X-junction with left and through movements; validate that conflicting movements are not simultaneously green.

D. Unsnapped visual crossing: no fake junction signal or flow connection.

E. Close/Open route segment and verify requested assignment re-evaluates with typed unreachable/recovery.

F. Undo/Redo, Delete, Upgrade, Reset; assert no orphan flow or signal IDs, overlay matches source data.

G. Regression Build/Curve tangent snapping, Route, M6 Lane Debug, RMB/blur/cancel and no console errors.

Save screenshots and structured state assertions. Report PASS/FAIL **for each**; no UI-only smoke declared full browser acceptance.

## 9. Verification, documentation and deliverable

Run full Vitest, targeted M7 tests, typecheck, lint, production build, targeted Prettier and `git diff --check`. Report existing Three.js warnings/bundle-size warning separately.

Update roadmap, parity audit, M6 contract (dependency boundary) and create M7 implementation notes with exact flow units, routing policy, phase conflict strategy, invalidation/history semantics, exclusions and browser evidence.

**Out of scope:** M8 time-stepped traffic simulation, moving vehicles, queue lengths, actual waiting-time/congestion metrics, responsive signals, pedestrian phasing, emergency preemption, advanced real-world right-of-way, lane changes, network persistence/backend, and M9 analytics. Do not touch legacy worktree. Do not commit/push/merge implementation without user permission.

**Acceptance:** deterministic pure requested-flow assignment, conflict-safe time-indexed signal movement permissions at real source junctions, reproducible non-raycastable visual inspection and complete Playwright verification without breaking M5/M6.
