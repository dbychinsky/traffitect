# Traffitect — Phase 4.2: Undo / Redo for Road Editing

**Status:** Authorized implementation task — not yet implemented
**Worktree:** `D:\projects\traffitect-clipper2`
**Branch:** `experiment/clipper2`
**Legacy reference (read-only):** `D:\projects\traffitect`
**Roadmap:** `docs/experiments/clipper2-road-editor-roadmap.md`

## 0. Read first and protect existing work

Read `AGENTS.md`, this task, the current **local** roadmap, geometry contract, Phase 2/3 code, and Phase 4.1 editor actions/tests before changing anything.

The user manually accepted Phase 2, Phase 3, and Phase 4.1 (selection, deletion, profile editing). Do not override that working local state with an older GitHub snapshot. Begin with `git status -sb`, `git log -1 --oneline`, and an inventory of local modified/untracked files. `git fetch origin` may be used to read this task with `git show origin/experiment/clipper2:docs/tasks/clipper2-phase-4-2-undo-redo.md`; do not pull, reset, clean, stash, merge, switch branches or overwrite unrelated changes. The legacy worktree must remain untouched.

All repository docs/code/comments in English, user-facing report in Russian.

## 1. Objective and scope

Add predictable **Undo / Redo** for accepted road network edits in the current Clipper2 Road Editor:

- Construct a road.
- Delete a selected source road.
- Change a selected road's profile/width.
- Restore each accepted edit with Undo and reapply it with Redo.
- Include toolbar buttons, disabled states and keyboard shortcuts.
- Preserve current correctness of union asphalt, junction topology, source IDs, diagnostics, preview, snapping and selection.

This task is **in-memory history for the current browser session**. No localStorage, IndexedDB, backend, cloud saves, cross-refresh persistence, lane graph, routing, traffic, markings, or entire legacy B1–B5 migration.

## 2. Single transactional history boundary

Review Phase 2/4.1 implementation and route **all accepted mutating commands** through one shared transaction/history boundary. Avoid separate competing history stacks for road construction, deletion and profile changes.

Recommended model (adapt to established patterns):

- `past`: bounded list of accepted snapshots before changes;
- `present`: accepted current `RoadNetwork`;
- `future`: snapshots undone but available for Redo;
- `canUndo`, `canRedo` and `lastOperation` as derived UI/dev metadata.

Define a reasonable **bounded capacity** (e.g., 50 accepted operations) and test that trimming oldest entries retains predictable Undo behavior. Do not store Three.js BufferGeometry or React objects inside history.

State snapshots must be immutable by value; mutating shared nested `nodes`/`segments`/`profiles` maps must not corrupt prior history.

History granularity: **one successful user command = one history step**, even if a crossing creates many derived junction/split pieces or deletion removes orphans.

Do not add entries for:
- Road preview/pointermove/camera controls/tool selection.
- Road selection/deselection.
- Escape cancellation.
- Rejected geometry or invalid/no-op commands.
- Re-selecting the same profile or attempting to delete an already absent ID.

No-op edits must not clear a valid Redo stack. A **new successful edit after Undo** must discard the Redo branch. Clearly document and test this rule.

## 3. Atomic publish and geometry correctness

The invariant is: `accepted network` and `accepted compiledGeometry` always refer to the **same accepted revision**.

For construction/deletion/profile editing:
`candidate network → compileRoadGeometry(candidate) → on valid append prior snapshot and publish network+compiledGeometry atomically; on rejected keep present, past, future and geometry unchanged.`

For Undo/Redo:
- Take the requested historical `RoadNetwork` snapshot and **validate/recompile it** with the current pure compiler before publishing, unless a rigorously documented safe immutable compiled snapshot mechanism is already in place.
- On successful compilation, publish restored network and compiled geometry **together**, then shift past/future stacks exactly once.
- On failed recompile, do not move history pointers, do not modify accepted network or mesh, and surface a typed diagnostic.
- Empty network after deleting the last road is valid and must Undo/Redo correctly.
- Preserve exact source segment IDs, node IDs, profile definitions, physical coverage, holes, crossings and deterministic junction IDs when traversing history.

Keep geometry algorithms and renderer independent of the history data structure. Do not change `SNAP_GRID`, tolerance policy, `POSITIVE_AREA_LOST`, triangulation or add legacy fallback.

## 4. UI and input semantics

Add compact Undo and Redo controls to the existing road management toolbar/panel, with clear disabled states and accessible labels/tooltips. Do not redesign the entire UI.

Keyboard behavior:
- `Ctrl+Z` / `Cmd+Z`: Undo.
- `Ctrl+Shift+Z` / `Cmd+Shift+Z`: Redo.
- `Ctrl+Y`: Redo on Windows.
- Ignore repeated keydown appropriately; never duplicate one history step due to a single gesture.
- Do not intercept native Undo/Redo when focus is in `input`, `textarea`, `select`, editable elements, or other relevant form controls. Respect browser modifiers and use preventDefault only when actually handling an editor history command.
- Orbit/camera drag and pointer gestures must never trigger history actions.

Define predictable state cleanup:
- Undo/Redo cancels an unfinished road preview (or explicitly defines a safer consistent alternative) before applying history.
- Selected source road stays selected only if it still exists in restored network; otherwise clear selection. Never retain an invalid/deleted selection.
- Clear stale rejection on a successful history transition; pointer movement must not erase rejection evidence.
- Tool mode should remain stable unless current interaction makes it invalid.

Do not let history buttons accidentally trigger ground picking or place a road.

## 5. Diagnostics and development bridge

Extend existing read-only `window.__TRAFFITECT_TEST__.getSnapshot()` to show, without changing the established fields:

- Undo/Redo enabled state.
- Past/future depths and history capacity.
- Stable present network identifiers/counts.
- Last successful edit kind and last history command where useful.
- Current accepted geometry area and triangle count.
- Last failed history restoration diagnostic, if any.

Avoid exporting mutable state or exposing production debug APIs. Do not log entire histories or leak large meshes into debug output.

## 6. Required regression tests

Add focused Vitest tests, preserving existing Phase 1–4.1 tests:

1. Construct one road → Undo leaves empty pavement/network → Redo restores exact IDs, geometry and area.
2. Construct two roads crossing → one Undo removes only the second **user command**, not all derived split pieces separately → Redo restores junction.
3. Delete one of two crossing source roads → Undo restores it and the junction; Redo deletes it again, without ghost asphalt.
4. Delete last road → Undo restores it; Redo returns to empty network and disposes/replaces road mesh correctly.
5. Change one source road local→wide → Undo→Redo updates correct profile, width, surface and keeps all unrelated source IDs.
6. Multiple mixed edits: construct, profile change, delete, Undo three times, Redo three times; verify each intermediate accepted network and compiled area.
7. New successful edit after Undo clears future; rejected/no-op edit after Undo does **not** clear future or create a past step.
8. Pointermove, preview, cancel, tool switching, selection and camera drag do not enter history.
9. Bound history capacity under more successful edits than its limit; stable behavior at oldest/newest state.
10. Immutability of prior snapshots and deterministic results after history traversal.
11. Undo/Redo selection lifecycle and unfinished preview cancellation.
12. Keyboard shortcuts on Windows/Mac conventions; focused text fields retain native Undo/Redo.
13. Failed restore compilation leaves history pointers, accepted geometry and network unchanged with visible error.
14. `getSnapshot()` history fields agree with actual state.
15. Regression: regular straight road, diagonal/T junctions, close intersections, 2x2 grid and loop, duplicate rejection, thin-feature failure and profile/edit operations still behave correctly.

Where possible, verify both direction of `REQUIRED/PRODUCED/PARTITIONED` coverage differences and triangle areas, not only matching aggregate surface area.

## 7. Manual browser acceptance checklist

Run/reuse the new worktree's app (typically `http://127.0.0.1:5180/`) without stopping other processes. Report actual URL and whether manually exercised; an HTTP 200 alone is not a click test.

The user should verify:
- [ ] Draw one road; Undo removes it; Redo returns it exactly.
- [ ] Build a crossing; Undo removes the most recently constructed road; Redo restores the crossing with no cracks.
- [ ] Select and delete a road; Undo restores it; Redo deletes it.
- [ ] Change width local→wide; Undo/Redo restores each width with no remaining triangles or ghost pavement.
- [ ] Undo several operations and make a **new road**; Redo is now unavailable.
- [ ] Use Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y and toolbar buttons.
- [ ] Start a preview and use Undo; no stuck preview or new road.
- [ ] Place focus in any editable UI field; shortcuts do not break native text Undo.
- [ ] Orbit camera, click/select, cancel, and trigger a rejected road construction; history depths do not change.

Mark Phase 4.2 **implementation complete — awaiting manual browser acceptance** until the user confirms these interactions. Do not mark Phase 4.2 fully accepted from unit tests alone.

## 8. Explicit exclusions and stop conditions

Not authorized: persistence, import/export, redo-across-refresh, autosave, node dragging, bulk operations, road curves, lane counts, markings, routing, vehicles, workers, traffic simulation, history merging by time, large UI overhaul, full E2E or Playwright.

Do not migrate legacy B1–B5, change geometry tolerances or snap grid, use silent fallback, discard positive-area regions or hide rendering defects via z-offset.

Stop with reproducible evidence rather than claiming success if:
- history cannot restore previous source network identities;
- a restored network cannot be compiled without altered coverage;
- an error leaves current network, geometry and history out of sync;
- shortcuts trigger destructive edits during text entry.

No commit/push without explicit user permission. Do not change legacy worktree or begin Phase 4.3.

## 9. Verification and roadmap

Run targeted Vitest and relevant current suites, `npm run typecheck`, `npm run lint`, `npm run build`, Prettier for changed files and `git diff --check`. Only run `architecture:check` if script exists. Document any baseline-wide format:check failures without mass-formatting unrelated files. No Playwright/full E2E.

Update the **local** roadmap using its actual latest state and preserve Phase 2/3/4.1 acceptance records. Record test counts, code modules, limitations and Phase 4.2 status, but do not claim acceptance before browser review.

## 10. Mandatory final report and clipboard

Write a **complete, detailed Russian report** with changed files, history/transaction architecture, keyboard and UI handling, test counts/results, browser URL, manual checks, limitations, blockers, and accurate status. State explicitly that no commit/push, legacy worktree modification or Playwright/full E2E happened.

1. Print the **entire report** in the agent's answer.
2. Copy the **identical entire report** to the Windows clipboard using PowerShell `Set-Clipboard`.
3. Verify a full `Get-Clipboard -Raw` round-trip, including Cyrillic; normalize only OS trailing line breaks as necessary or compare cryptographic digests.
4. State whether copying succeeded or the precise error. Do not claim clipboard success without verification.
