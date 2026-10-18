# Traffitect — Migration M1: Legacy Straight Source-Network Adapter

**Status:** Implementation task, not yet started  
**Worktree:** `D:\projects\traffitect-clipper2`  
**Branch:** `experiment/clipper2`  
**Legacy reference (read-only):** `D:\projects\traffitect` / `experiment/traffic-mvp`  
**Parent audit:** `docs/experiments/clipper2-legacy-feature-parity-audit.md`

## 0. Goal and scope

Implement a **pure, explicit legacy-to-Clipper2 source-network compatibility adapter** for legacy straight road records and profile identity. This is migration milestone M1, the FIRST dependency in the source-driven parity audit.

This task is NOT the Region 01 scene migration, NOT curves support, and NOT a request to migrate traffic, routing, lane graph, materials, markings, legacy React/Zustand stores, workers or legacy Boolean B1–B5.

The current Clipper2 `RoadNetwork` and `compileRoadGeometry` remain authoritative. Do not replace the accepted Phase 1–4.1 editor or geometry implementation.

## 1. Preparation and safety

- Read `AGENTS.md`, current **local** `docs/experiments/clipper2-legacy-feature-parity-audit.md`, the latest local roadmap, geometry contract, source model and compiler.
- Inspect the legacy worktree strictly read-only, especially `src/core/road-network/roadNetwork.ts`, `src/core/road-network/roadProfiles.ts`, and `src/core/region/regionDefinition.ts`. Inspect actual TS types and serialized record variants; do not guess legacy schema from UI labels.
- Read old straight vs cubic segment definitions and profile/type fallback semantics. Record the relevant exports and source paths.
- Begin with `git status -sb` and preserve all local modified/untracked Phase 2–4.2 work and the audit document. `git fetch origin` is allowed; read this task using `git show origin/experiment/clipper2:docs/tasks/clipper2-m1-legacy-straight-network-adapter.md` instead of pulling/merging or overriding local files.
- Do not edit, checkout, reset, clean, stash, or change branches in either worktree. Do not commit or push. All source/docs/comments in English, report in Russian.

## 2. Adapter contract

Create a small, independently testable, **pure** compatibility layer (name/location should match current project conventions), with typed inputs representing the actual legacy data shape and a discriminated result:

- `ok: true`: compatible current `RoadNetwork`, explicit source ID mappings/metadata when necessary, and a transparent profile identity mapping.
- `ok: false`: typed diagnostic code, message, source subject (node/segment/profile IDs where possible), and explanation of unsupported/invalid input.
- No partial success that silently drops records or converts curved segments into straight segments.
- No direct imports from legacy worktree paths at runtime: keep the adapter self-contained in the current project with source-grounded compatibility types. Avoid adding the entire legacy library as a dependency.
- No React, Three.js, worker, rendering or simulation dependencies in the adapter.
- Preserve stable legacy node and segment IDs, directions, endpoint coordinates, and network identity if representable. If prefixing/normalization is necessary to avoid collisions, document a deterministic reversible ID mapping; do not silently generate random IDs.
- Preserve the **legacy profile identity** and distinguish it from geometric width. Adapt `local`, `wide`, `highway` based on the actual legacy contracts and legacy road type-to-profile fallback. Do not silently map an unknown profile/type to `local`.
- Preserve or explicitly expose non-geometric profile data that must be carried to later migration (lane counts, lane width, material role); do not claim the current width-only `RoadProfile` already models these fields. Prefer a separate typed compatibility metadata/result layer to adding unused routing/rendering fields to the geometry compiler.
- Avoid changing user-created current road profiles, editor selected profile behavior, or width values. Document unit conversions and validate them.
- Validate missing/duplicate node IDs, unresolved segment endpoint IDs, invalid/missing profile references, non-finite coordinates, invalid widths and conflicting identity mapping. Return diagnostic rather than silently skipping records.
- Handle an empty straight-only network deliberately and consistently with the current compiler/store contract.

## 3. Explicit cubic handling

Detect actual legacy cubic/Bezier segment shapes from their source types/fields, including any implicit curve metadata the legacy code uses.

Every unsupported cubic record must produce a typed `UNSUPPORTED_CUBIC_GEOMETRY` (or equivalent consistently named code) with source segment ID, even when its endpoints would form a valid chord. This is an **adapter-level failure**, not an attempted best-effort flattening. Never:
- substitute the straight chord;
- sample the curve into straight segments;
- silently discard control points;
- return a 'successful' partial network that omits cubic records.

Mixed straight+cubic input must reject the whole mapping atomically. Preserve enough metadata in the failure for a future curve-support milestone.

## 4. Integration boundary

The adapter returns data, it does not mount a scene or mutate the editor store.

- Do not auto-load the legacy Region 01 fixture in `CityScene` or change the initial user network in this task.
- Verify that the converted straight-only network **can be fed directly to the current `compileRoadGeometry`** and obeys its typed valid/rejected result. The compatibility adapter may succeed while the compiler rejects unsupported geometric topology; report those as distinct outcomes.
- Do not bypass `roadEditorTransaction`, store, compiler or geometry validation when later integrating the adapter. If the future import transaction interface needs work, document it as a follow-on task, but do not implement region import now.
- The adapter must not touch Clipper2 internals, `SNAP_GRID`, thin-feature policy, triangulation, buffer geometry or ownership surface contracts.

## 5. Required tests and test data

Construct test fixtures from **actual** legacy type definitions and representative straight records, not hand-waved guessed API structures. Tests should include:

1. Straight-only network with known coordinates and profiles maps correctly.
2. Stable IDs and direction preserved; conversion is deterministic for shuffled record insertion order and repeated calls.
3. Legacy road type fallback maps to the correct exact legacy profile ID and width.
4. Explicit `local`, `wide`, `highway` identity mapping, preserving non-geometric metadata or reporting unsupported metadata explicitly.
5. A representative compatible straight network passes the new `compileRoadGeometry` and exact source pavement coverage checks; no geometry generation occurs inside the adapter.
6. One cubic segment fails with typed source-specific diagnostic; mixed straight+cubic network fails **atomically**.
7. Unknown/ambiguous profile, missing node, duplicate ID, invalid coordinate/width and inconsistent type/profile combinations fail without partial result.
8. Empty network is explicit and deterministic.
9. Input immutability: deep input objects are not changed; output cannot mutate source objects by shared reference.
10. No runtime dependency on the legacy Boolean implementation or old worktree source; geometry tests and current editor tests remain green.
11. If the legacy Region 01 includes cubic records, it is correctly rejected as a whole by the adapter; separately demonstrate a **source-grounded straight-only subset** without pretending it recreates the whole region.

Where the actual legacy model supports a case differently from the above, preserve the model faithfully, explain the difference and test actual behavior. Do not invent a fallback just to pass tests.

## 6. Output docs and next milestone

Create a short English contract document, e.g. `docs/experiments/clipper2-legacy-source-adapter-contract.md`, describing:
- concrete legacy type mapping and source references;
- input/output TS types and error codes;
- exact profile/width/unit semantics;
- preserved IDs and non-geometric profile metadata;
- cubic and unsupported input rejection policy;
- supported input scope and limitations;
- how milestone M2 can later load the authored region as data safely.

Update the latest **local** parity audit/roadmap only narrowly, preserving Phase 2/3/4.1 acceptance and Phase 4.2 deferred status; do not replace local docs with older GitHub versions. State the next proposed work as M2 region data/scenery/camera after adapter acceptance, but do not implement it.

## 7. Verification and stopping criteria

Run targeted Vitest for adapter and existing geometry/editor suites, `npm run typecheck`, `npm run lint`, `npm run build`, targeted Prettier for changed files and `git diff --check`. If scripts are unavailable, state so. No Playwright/full E2E, no unrelated mass formatting.

**Stop and report a blocker** if:
- legacy input type/schema cannot be grounded in inspected code;
- a common straight segment cannot be converted without losing IDs or profile semantics;
- conversion would need to silently flatten a cubic;
- introducing the adapter would require replacing the new compiler or breaking existing editor behavior.

Do not claim browser feature parity from an adapter test. This milestone's acceptance is a pure data/domain compatibility boundary; the next visible browser milestone is M2.

## 8. Full Russian report and Windows clipboard — mandatory

Provide the entire report in Russian including:
- inspected legacy paths and exact schema facts;
- implementation files, API and profile mapping;
- accepted and rejected fixture examples;
- proof converted straight network compiles under current compiler;
- test/check results with exact counts, known unsupported cases and limitations;
- updated docs, status and proposed M2 next step;
- confirmation no commit/push, no legacy worktree mutation, no Playwright/full E2E.

Print the **complete report** and copy the **identical complete report** through Windows PowerShell `Set-Clipboard`. Verify equality with `Get-Clipboard -Raw` (including Cyrillic; normalize only necessary platform trailing newlines), then state exact clipboard success/failure. Do not copy just the summary.
