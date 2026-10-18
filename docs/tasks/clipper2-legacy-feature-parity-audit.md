# Traffitect — Legacy Feature Parity Audit and Selective Migration Plan

**Status:** Research and planning task only — no implementation authorized  
**New worktree:** `D:\projects\traffitect-clipper2` (branch `experiment/clipper2`)  
**Legacy worktree:** `D:\projects\traffitect` (branch `experiment/traffic-mvp`; STRICTLY read-only)  
**Purpose:** Restore the useful, existing legacy game functionality on top of the accepted Clipper2 road geometry and editor, without transferring the broken custom B1–B5 Boolean stack.

## 0. Priority and safety rules

1. First read `AGENTS.md`, this entire task and **local, latest** `docs/experiments/clipper2-road-editor-roadmap.md`. Read other current architecture/product documents that genuinely describe the old game.
2. Inspect both worktrees with read-only commands: current paths, `git status -sb`, `git log -1 --oneline`. Note that local files, especially Phase 2–4.2 code, may not be committed or pushed and GitHub may contain an older roadmap. **Read the actual local working trees, not just remote branch diffs.**
3. A `git fetch origin` is allowed to read this task with `git show origin/experiment/clipper2:docs/tasks/clipper2-legacy-feature-parity-audit.md`, but do not pull, merge, reset, clean, stash, switch branches or overwrite local modifications.
4. Do not modify either worktree's source code, dependencies, tests or current product behavior during this task. You may create **one new audit report file** in the new worktree under `docs/experiments/clipper2-legacy-feature-parity-audit.md` and, only if safe and necessary, append a reference to the roadmap. Do not rewrite/overwrite the existing roadmap. If the report target already exists, preserve it and choose a versioned addendum instead.
5. Do not commit/push. Do not run Playwright, browser E2E or full suites; this is source-and-documentation inspection, not feature development.
6. Keep all repository markdown/code in English per `AGENTS.md`; the user-facing report must be Russian.

## 1. Central objective

Inventory **features that actually exist in the legacy `experiment/traffic-mvp` working tree**, compare them with the current local `experiment/clipper2` working tree, and prepare a practical, source-grounded sequence of selective migration tasks.

**Do not invent new gameplay features or prioritize convenience features unrelated to parity.** In particular, Undo/Redo Phase 4.2 may already exist in the new worktree, but it is NOT the priority and must not drive the roadmap. Preserve it without expanding it.

The new Clipper2 road surface, geometry compiler, constrained triangulation, typed validation, atomic editor transactions and regression fixtures are the authoritative foundation. Do not suggest porting the legacy Boolean geometry / B1–B5 wholesale.

## 2. Source-driven inventory of old functionality

Read old worktree UI, state/store, services, simulation modules, 3D scene, geometry, tests and docs. Demonstrate feature existence with specific source paths and relevant symbols/exports, preferably also screenshots or existing UI labels if source-backed.

Investigate at least these categories, but include or exclude individual functions based on **actual code evidence**:

- Road construction tools, road profiles and editor modes — notably whether `Curved road` is actually implemented and how its input/geometry works.
- Road selection, editing, deletion, snapping, and existing user controls.
- Surface visuals, road markings, lanes and intersections.
- Road graph representation, segment splitting, connectivity and junction semantics.
- Lane graph and vehicle maneuver/turn connectivity.
- Routing/pathfinding and trip/OD generation.
- Vehicles: spawning, movement, visuals, occupancy/following, intersection rules.
- Traffic simulation controls, pause/resume, speed, traffic volume, counters and stats.
- Map/city environment, camera, controls, debug, performance HUD, scene components.
- Workers, typed messaging and service boundaries.
- Region presets and test fixtures, if present.
- Persistence/import/export only **if implemented**, not merely listed in plans.

For each item distinguish:
`implemented and wired in runtime`, `implemented but inaccessible/unwired`, `stub/placeholder`, `prototype/incomplete`, `documented only`, or `not found`.
Tests alone do not prove runtime wiring. If evidence is ambiguous, state uncertainty explicitly.

## 3. Compare with current Clipper2 editor

Inspect the new local source and UI state, including Phase 2 Road tool, Phase 3 robustness, Phase 4.1 source-road management and Phase 4.2 history if present.

Build a **feature parity matrix** with columns:
1. Feature/subfeature (not just broad category).
2. Legacy runtime status and evidence (specific file/path + key component/function).
3. New runtime status and evidence.
4. Gap: `already present`, `missing`, `partial`, `not needed`, or `blocked`.
5. Migration approach: `reuse unchanged`, `adapt via new contract`, `reimplement`, `defer`, or `do not port`.
6. Dependencies and meaningful acceptance test/browser scenario.
7. Priority justified by **parity dependencies**, not speculative feature value.

Clearly separate `source code exists`, `tests pass`, and `manually verified in browser`.

## 4. Architecture dependency map

Identify which legacy modules are:

- Independent of road geometry (likely candidates for safe reuse after examination).
- Dependent only on stable road graph / lane graph interfaces (adapter opportunities).
- Directly coupled to old B1–B5 polygons, junction ownership, triangulation, old editor/store/worker protocol (must adapt or replace).
- Tightly coupled to simulation frames, vehicle coordinate spaces and terrain/region presets (integration risk).
- Obsolete/duplicate once the new Clipper2 surface compiler is authoritative.

Map actual imports and call chains, not just filenames. Include specific TypeScript types, events, compiler outputs, services and worker messages needing contract translation.

Keep explicit distinction between **physical road pavement** and **transport connectivity/lane graph**. Correct-looking Clipper2 surfaces do NOT automatically produce routable vehicle lanes.

Investigate coordinate conventions, source road identity vs compiled split pieces, segment direction, unit widths and road profiles, and worker ownership of network state.

## 5. Recommended migration sequence

Produce a **concrete dependency-ordered roadmap from old feature parity**, minimizing time until the old game works on the new geometry.

Each proposed milestone must:
- Name the legacy capability being restored and the exact source modules to reuse/adapt.
- Name the minimum new road/graph contract changes required.
- Exclude unnecessary new features and unrelated UI redesign.
- Define **visible browser acceptance** and targeted tests.
- State blockers, migration risks and any data/fixture compatibility issues.
- Remain small enough that a single Codex task can be validated before the next.

Evaluate, rather than blindly assume, sequencing for:
road construction mode parity / curved road → surface markings → topology/lane graph → routing → vehicles and traffic simulation controls → remaining scene/UI.
If curved-road support requires a separate robust compiler contract, explicitly flag it as a discrete prerequisite rather than copying legacy polygons.

Do not start implementing any milestone. Do not automatically schedule follow-on steps. Do not declare a roadmap phase accepted without user verification.

## 6. Preserve existing known evidence and limitations

- New Phase 2 Road tool and geometry have been manually verified: straight roads, crossings, T-junction, orbit drag, Escape and diagnostics.
- New Phase 3 was manually accepted: close junctions, 2x2 grid, rectangular loop, duplicate construction rejection.
- New Phase 4.1 was manually accepted: selecting, deleting and changing road widths.
- New Phase 4.2 Undo/Redo implementation has been reported with 77 tests passing but was **not** manually accepted; deprioritize further history work.
- Legacy browser fixtures `FORBIDDEN_SURFACE` (13 nodes, 14 segments) and `MATERIAL_PARTITION_MISMATCH` (17 nodes, 21 segments) remain historical diagnostic fixtures, not automatic requirements to accept their old broken polygon boundaries.
- Legacy `COVERAGE_MISSING = 0.4215177766000001` diagnoses old required/produced contract and must not be taken as a pass/fail output of the new compiler.
- `clipper2-ts@2.0.1-18` has a demonstrated `POSITIVE_AREA_LOST` on a one-lattice-step thin triangle (doubled lattice area 193341). Do not hide or relax this limitation.
- No rebuilding the old custom Boolean engine, no blanket B1–B5 cherry-pick, no zero-area sliver suppression or validation-tolerance increases.

## 7. Output artifacts — report and actionable next task

Create an English Markdown report at:
`docs/experiments/clipper2-legacy-feature-parity-audit.md`

It must include:
- examined commits, local working tree status and evidence limits;
- inventory and detailed comparison matrix (with source evidence paths);
- dependency architecture map and explicit blockers;
- named proposed migration steps and rationale;
- precise acceptance criteria for each step;
- **one recommended NEXT Codex implementation task**, scope limited to the first highest-value parity dependency, with inputs and outputs;
- explicit `not implemented in this audit` statement.

If additional local docs are stale, do **not** overwrite them from GitHub; note the divergence, and update only narrowly if permitted/safe.

## 8. Checks and final reporting

Because this is read-only audit, do not install packages or alter source. If any documentation file is created, run a Prettier check on it when feasible and `git diff --check`, and report results. Unit tests/typecheck/build are not required for a no-code audit; if not run, say so explicitly.

Write a complete Russian end report listing:
1. Exact inspected paths/branches and evidence limitations.
2. Major legacy features and present/missing status in the new worktree.
3. Specific reusable/adapter-needed/disallowed modules.
4. Proposed practical parity restoration order and the FIRST implementation milestone.
5. Output audit document path and checks.
6. Confirmation: no code changes, no commit/push, no legacy worktree modifications, no Playwright/full E2E.

**Mandatory clipboard:** Print the full Russian report in the agent response and copy the **identical full report** to Windows clipboard via PowerShell `Set-Clipboard`. Verify full `Get-Clipboard -Raw` round-trip preserving Cyrillic (accounting only for terminal line-ending normalization); explicitly report whether it succeeded or provide the error. Do not copy a shortened summary.
