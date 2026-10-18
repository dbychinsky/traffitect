# Traffitect — Phase 4.1: Road Selection, Deletion, and Profile Editing

**Status:** Implementation task, not yet executed  
**Worktree:** `D:\projects\traffitect-clipper2`  
**Branch:** `experiment/clipper2`  
**Legacy reference:** `D:\projects\traffitect` (strictly read-only)  
**Roadmap:** `docs/experiments/clipper2-road-editor-roadmap.md`

## 0. Essential local vs remote state warning

The user has manually accepted Phase 2 (including straight roads, crossings, T-junction, Escape, diagnostics) and Phase 3 (close junctions, 2x2 grid, closed loop, duplicate rejection). The local worktree contains or has contained those implementations. **At the time this task is authored, GitHub's copy of the roadmap on `experiment/clipper2` still says Phase 2 was not started.** This is stale relative to the user's confirmed local work. The task exists in GitHub, but remote state is NOT guaranteed to include the latest Phase 2/3 source or documentation.

Before any edit:
1. Read `AGENTS.md` and this entire task.
2. Read the **current local** roadmap, Phase 2/3 implementation, editor store/actions, rendering components, compiler/geometry contracts, and tests. Treat existing local code as authoritative; do not rebuild from older GitHub versions.
3. Run `git status -sb`, `git log -1 --oneline`, and inspect local modified/untracked files. `git fetch origin` is allowed to read this task from `origin/experiment/clipper2`, without pull/merge/reset/clean/stash or overwriting local changes.
4. If task-file checkout or remote alignment conflicts with local Phase 2/3 work, read the task using `git show origin/experiment/clipper2:docs/tasks/clipper2-phase-4-1-road-management.md` and **leave all existing files unchanged until safely understood**.
5. Never modify or switch the legacy worktree.

All project documentation/code/comment text remains in English per `AGENTS.md`. Communicate with user and prepare the final report in Russian.

## 1. Goal

Add a minimal, reliable road management workflow to the existing Phase 2/3 editor:

- Select an existing **source road segment**, not a derived split piece or an arbitrary triangle.
- Visibly highlight the selected road/centerline, even though asphalt is rendered as one authoritative union mesh.
- Delete the selected road and correctly recompile the remaining network.
- Change the selected road's profile/width and recompile.
- Clear selection with Escape or by clicking empty ground when not building a road.
- Preserve correct road editing, snapping, camera drag, diagnostics, and atomic publication from Phase 2/3.

Target: usable selection and editing, **not** traffic/lane/marking migration, not new road-building modes, and not a big redesign.

## 2. UX and state-machine contract

Choose a simple, explicit tool model (`Road`, `Select`; Delete may be a contextual action). Present a small panel for selection details:

- Stable source segment ID.
- Current road profile and pavement width.
- Profile selector from a small set of explicit options, e.g. `local` with width `2` and `wide` with width `4` world units; reconcile with real existing profile defaults and document if names differ.
- `Delete road` action, clearly affecting **only the selected source segment**.
- Deselection action, selected outline/centerline indication, and concise last-error diagnostics.

Define interactions:
- Selecting a road by click in Select mode. Click empty ground to deselect.
- No unintended placement in Select mode. Road tool continues to place roads with two clicks.
- Click selection must remain possible while compiled pavement mesh itself is intentionally excluded from ground raycasting; use explicit centerline hit-testing against **source segments** in world X/Z or an equivalent well-defined hit layer.
- Consistent world-vs-screen tolerance so selection remains practical at different zoom levels; do not choose segments merely based on world-space distance independent of zoom if that makes selection unreliable.
- On junction overlap/crossing, deterministic ambiguity resolution (nearest centerline, stable ID tie-break; report conflict or enable disambiguation where needed rather than silently choosing random segments). Prefer not to introduce a complex picker UI at this stage.
- Orbit drag must not select/delete/construct roads.
- Escape cancels construction first, then clears selection when appropriate. Clicking UI controls must not also trigger scene clicks.
- Selected ID must never refer to a deleted source road.

Keep editor state actions and UI behavior coherent across tool switches and selection transitions; avoid stale previews or duplicate state sources.

## 3. Source identity, deletion, and graph integrity

- Operate on `RoadNetwork.segments` source IDs and preserve all unrelated IDs.
- Deleting a source segment may remove derived split pieces and junctions during compilation; that is expected. Do not directly delete compiler-derived junction IDs/split pieces as though they were primary road segments.
- Remove orphaned nodes **only when unreferenced by all remaining source segments**. Do not remove shared nodes.
- Decide and document whether empty-network profiles remain registered; maintain consistent semantics.
- Crossing roads must remain intact when the other crossing source segment is deleted.
- Deleting a road from a closed loop must reopen its surface; no leftover asphalt or holes should remain.
- Deleting the last road yields an empty accepted network and no road mesh without stale buffer/preview.
- Deletion must preserve no ghost junction/source selection and no old triangles.

## 4. Profile edit semantics

- Preserve the selected source segment ID while changing its `profileId`.
- Width is driven by the `RoadProfile` definition in the source network, not by mutating rendered triangles.
- Default profile remains consistent with Phase 2/3; add only a small bounded profile catalog if missing, with documented widths and units. Existing roads should not silently change widths.
- Switching profiles may create a wider or narrower junction surface; recompile the **whole affected authoritative network** to preserve correct union and topology.
- The newly edited source road must remain selected after successful profile edit.
- Profile editor UI must not mutate source data prior to successful compilation.
- If width change is unsupported or makes geometry invalid, reject with exact typed diagnostics and retain previous network, selected road, compiled geometry and mesh.
- Do not implement road lane counts or lane graph based on visual width at this stage.

## 5. Atomic actions and error handling

All mutations must use the **same atomic candidate→compile→publish pattern** as Phase 2:

`accepted network + requested edit → candidate RoadNetwork → compileRoadGeometry(candidate) → publish accepted network and compiled geometry together on valid; otherwise publish neither`.

A valid empty network is a supported outcome if the last road is deleted; if compiler cannot compile empty network, add explicit deterministic empty-network support and regression tests without weakening other geometry contracts.

On rejection:
- keep prior accepted network and compiled geometry object/area unchanged;
- keep selected road and prior UI selection visibly stable;
- save error code/message and rejected candidate with attempted operation metadata (`delete` / `change-profile`);
- preserve error on pointermove; only clear as a documented deliberate action.

No silent fallback, no attempt to repair an illegal edit by deleting neighboring roads, and no temporary rendering of rejected geometry.

## 6. Rendering and selection highlight

The accepted asphalt remains **one authoritative compiled union mesh**, using current Phase 3 triangulation and canonical `LatticeFrame`; do not add overlapping per-segment asphalt meshes.

Render selection as an **independent clearly colored line/edge overlay** or equivalent centerline/highlight geometry, not a coplanar second asphalt patch. It must not intercept ground clicks or introduce shadows/occlusions that hide geometry flaws. Explain its position relative to the pavement only for legibility, not to mask overlap defects.

Dispose replaced geometry correctly. Stable highlighting and source segment identity must survive crossings and profile changes.

Do not change `SNAP_GRID`, geometry tolerances, thin-feature policy, or the accepted Clipper2 backend. `POSITIVE_AREA_LOST` remains fail-closed.

## 7. Required tests

Use targeted Vitest/unit/component tests for at least:

1. Select one source road; show correct source ID, profile and highlight.
2. Empty-ground click clears selection.
3. Nearest-centerline picking works at multiple zoom levels; noninteractive asphalt and preview do not steal clicks.
4. Crossing source roads are selected deterministically, not their split pieces.
5. Camera orbit drag and UI button clicks never select or place roads unintentionally.
6. Switching Select↔Road mode does not trap preview, stale selection or construction start.
7. Escape cancellation and deselection priority are correct.
8. Delete an isolated segment; delete the final segment; remove orphan nodes; dispose empty mesh.
9. Delete one member of a crossing and ensure the other member and its valid surface remain.
10. Delete an edge of a closed loop; no ghost asphalt/hole; validate exact coverage.
11. Change profile local→wide→local; preserve ID, unrelated profiles and correct geometry coverage; area responds as expected.
12. Profile edit of one road near a crossing; authoritative surface remains valid, deterministic.
13. Reject invalid profile edit atomically and retain network/compiled geometry/selection/mesh; diagnostics persist after pointermove.
14. Deterministic output and source IDs after source record permutations.
15. Existing Phase 2/3 road building, grids, closed loops, T-junctions, duplicate rejection and thin-feature regression continue to pass.

For accepted networks validate `REQUIRED`, `PRODUCED`, `PARTITIONED` area/region invariants and triangulation. Do not mistake matching total areas for independently proven geometric equality.

## 8. Browser acceptance / visual evidence

Run or reuse the new worktree's own Vite server; prefer `http://127.0.0.1:5180/` if available, without killing other project processes. Report actual URL, availability and what was / was not tested.

Provide user with this exact manual checklist:

- [ ] Draw three roads including a crossing, then switch to Select.
- [ ] Select an individual source road; verify obvious visual highlight and correct source ID.
- [ ] Change its profile to wide and back; asphalt recomputes with no holes/spikes/overlaps; other roads remain unchanged logically.
- [ ] Delete one road at a crossing; verify the other survives, the deleted asphalt disappears, and junction count updates.
- [ ] Delete the last road; no ghost asphalt or stale selection.
- [ ] Make a closed loop, then delete one side; the interior opening and remaining pavement stay correct.
- [ ] Click empty ground, Escape, switch tools, and drag the camera without unwanted editing.
- [ ] Trigger a rejected profile edit (if naturally reproducible) and verify previous geometry remains with diagnostic.
- [ ] Build a new road after editing; preview, snapping and construction still work.

A task with green unit tests is **implementation-complete, awaiting manual browser acceptance**. Do not mark Phase 4.1 accepted until user verifies the scenario.

## 9. Out of scope and stop conditions

Not authorized: migration of legacy B1–B5, vehicle traffic, lane topology, routing, workers, markings, persistence, history/undo-redo, bulk editing, node dragging, Bézier/curved roads, variable width along a segment, major UX restyle, autosave or data import/export.

Do not run Playwright or full E2E. Do not modify legacy worktree. Do not commit/push, reset/clean/stash, merge or change branches without user approval. Do not silently rewrite local Phase 2/3 docs from stale origin copies.

Stop and report a reproducible blocker if:
- a valid simple edit cannot preserve exact coverage;
- clicking an asphalt road cannot be made reliable at realistic zoom levels;
- a deletion or profile edit can leave network and mesh out of sync;
- a common junction edit requires silently dropping positive-area geometry.

## 10. Verification and reporting

Run targeted Vitest plus current relevant Phase 1–3 suites; `npm run typecheck`; `npm run lint`; `npm run build`; changed-files Prettier check; `git diff --check`. Report baseline full `format:check` limitations without unrelated bulk formatting. Check whether `architecture:check` exists; otherwise report unavailable.

Update the **local** `docs/experiments/clipper2-road-editor-roadmap.md` with actual manual acceptance status of prior Phase 2/3 and Phase 4.1 progress, without destroying newer local notes. Correct stale Phase 2 text only if the surrounding document is genuinely the local latest version; otherwise append a dated Phase 4.1 progress note without losing previous content.

**Final Russian report** must contain:
- files and modules changed;
- tool/selection/editor state machine and click behavior;
- road deletion/orphan policy, profile catalog and atomic mutation details;
- diagnostics/coverage/triangulation checks and test results;
- actual browser URL and a clear list of manual checks still needed;
- unsupported cases and blockers;
- exact status: `implementation complete — awaiting manual browser acceptance` or `blocked`;
- confirmation that no commit/push, legacy worktree changes or full E2E occurred.

Print the **entire report in Russian** in the agent response and copy the **identical full report** to the Windows clipboard through PowerShell `Set-Clipboard`. Verify a full `Get-Clipboard -Raw` round trip including Cyrillic, comparing the full string (or cryptographic digest after normalizing the platform's trailing newline behavior), and report exact copy success/failure. Do not claim success without verification.
