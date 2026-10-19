# Traffitect — M3.2: Reliable Editor Input, Camera Buttons, Undo and Redo

**Status:** Implementation task; user-reported browser regressions, not yet fixed
**Current worktree:** `D:\projects\traffitect-clipper2`
**Branch:** `experiment/clipper2`
**Read-only legacy worktree:** `D:\projects\traffitect`
**Priority:** Fix before M3 acceptance and before starting M4 curves.

## 1. User-reported failures and reproducibility

During live manual review of M3.1 the user reported three editor interaction problems:

1. **Dragging the left mouse button moves the map/camera.** Left drag should not pan, orbit or zoom the view in any editor tool mode.
2. **Ctrl+Z does nothing.** This was reproduced in the browser after deleting a road in Edit mode, after creating a new road in Build mode, and even after left-clicking the ground to remove focus from UI controls. Do not assume the failure is only the Delete action or focus.
3. **The first left mouse click occasionally seems to be ignored.** This is an intermittent observation, not yet a confirmed root cause. Investigate click delivery, OrbitControls click/drag suppression, R3F raycasting/hit targets and input timing; do not claim it is fixed merely because a unit test passes.

Do not reopen M3.1 junction marking algorithms or Clipper2 geometry without specific new evidence. User-reviewed markings at intersections now appear considerably better. Treat their accepted geometry/rendering as a regression guard.

## 2. Known current source evidence (GitHub branch; recheck latest local source)

In current `src/scene/CityScene.tsx`, `<OrbitControls mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN }} />` explicitly assigns camera panning to **LEFT**, contrary to agreed editor UX. This is a *confirmed source configuration defect*, but it may not explain the separate Undo issue.

The same scene:

- handles road click through the ground plane `onClick` and rejects `event.nativeEvent.button !== 0 || event.delta > 4`;
- registers a window `keydown` listener inside a React effect, calls `getRoadEditorHistoryShortcut(event)`, `preventDefault()`, then store `undo()` or `redo()`;
- separately handles right-click contextmenu/pointerdown/pointerup and pointer move for Build/Upgrade;
- draws compiled road mesh, marking overlay, hover/selection, preview and scenery.

`src/editor/roadEditorKeyboard.ts` appears to recognize Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y; `src/state/roadEditorStore.ts` exposes `undo`, `redo`, history `past/future`. Therefore the browser failure must be diagnosed on the actual runtime dispatch/history path rather than presuming absent shortcut support.

Recheck the newest local files: some work may remain uncommitted or ahead/behind the GitHub docs; preserve it.

## 3. Intended controls — strict contract

- **Left click:** only interact with editor scene: Build first click sets start, second click completes road; Upgrade changes clicked segment to selected target; Edit selects a road for optional deletion.
- **Left-button drag:** **never** translate, orbit or zoom camera. Avoid accidentally accepting a Build second point/Upgrade/Edit on a real drag. A small normal click jitter is allowed; dragging must not silently swallow a legitimate stationary click.
- **Right click:** cancel only an unfinished Build action; suppress browser context menu on scene. No delete, build or upgrade. Right-drag must not perform editing and should not accidentally cancel; do not arbitrarily assign right button camera pan unless product UX explicitly requires it. Favor right button being unassigned for camera control.
- **Middle-button hold + drag:** rotate/orbit camera freely around current target, preserve existing 360-degree azimuth behavior and pitch limits. The user previously requested moving the view as well, but **do not silently substitute pan for orbit**; preserve the already implemented middle-drag orbit behavior. If panning must remain available for navigation, document a nonconflicting control (e.g. modified middle drag) without modifying essential mouse mappings.
- **Wheel scroll:** zoom only.
- **Escape:** cancel unfinished construction; do not delete accepted roads.
- **Ctrl+Z / Cmd+Z:** undo last successfully accepted editor mutation (new road, Delete, Upgrade), restoring road graph, canonical compiled pavement and derived markings.
- **Ctrl+Shift+Z / Ctrl+Y / Cmd+Shift+Z:** redo. A new accepted edit after Undo clears future history. Invalid/rejected candidate must not create a history entry.
- Keyboard shortcuts must work with the Canvas in focus, when a neutral scene area was last clicked and following ordinary UI focus changes, except when typing in editable text fields or using browser/system shortcuts that should not be hijacked. On supported systems prevent default browser Undo only when the editor shortcut should handle it.

## 4. Diagnosis — establish real root cause(s), not guesses

1. Read `AGENTS.md`, latest local roadmap, Phase 4.2 history task and implementation, M3/M3.1 task/report, `CityScene.tsx`, `roadEditorKeyboard.ts`, `roadEditorPointerInput.ts`, `roadEditorHistory.ts`, `roadEditorTransaction.ts`, `roadEditorStore.ts`, and test files.
2. Reproduce source-level left pan and fix it with a supported OrbitControls mapping that **disables** left and right camera actions while preserving middle orbit and wheel zoom. Validate actual OrbitControls behavior: changing LEFT to an unsupported integer or passing undefined is not automatically a safe disable. Inspect installed Three.js/OrbitControls API and button mapping semantics. Possible solution may require `THREE.MOUSE` disabled mapping, control event interception, or a tested safe sentinel—prove the behavior.
3. Trace a successful Build and Delete through history recording: `past` length, `future` length, accepted network, authoritative geometry, diagnostic state and actions. Verify nothing reinitializes region/history unexpectedly; check `initializeRegion` effect dependencies and Strict Mode remount behavior if relevant.
4. Trace physical keyboard event handling end to end with a focused integration-style test, not just a pure `getRoadEditorHistoryShortcut()` unit test. Check registration/lifecycle, event target, `preventDefault`, store action, history restore success/failure diagnostics and scene refresh. Distinguish failures in shortcut dispatch vs empty history vs undo transaction validation vs reinitialization vs missed R3F input.
5. Investigate intermittent first-click loss using actual event order on ground, pavement, markings and highlight layers, including occlusion and `stopPropagation` placement. Verify `onClick` handling when clicking **on asphalt**, when ground plane is underneath, and with slight pointer motion. Tests should prove exactly one intended edit per click and no click lost due to OrbitControls camera gesture. Do not add duplicate click dispatch paths that can build two roads from one event.
6. If runtime reproduction is impossible from this Codex environment, implement focused instrumentation/tests and report the precise unverified gap. No claim of confirmed visual fix until the user checks.

## 5. Implementation requirements

- Make the smallest well-tested correction to mouse/camera bindings; avoid rerouting controls through arbitrary global DOM listeners that bypass React Three Fiber.
- Maintain correct capture/bubbling and pointer events for ground/road/overlays. Do not regress middle-button orbit, right-click cancel, preview update, pointer picking, road selection or Upgrade.
- Undo and Redo must be correctly wired to the actual history store, using existing reversible transactions and stable IDs. Avoid creating a second history stack or special-casing only Build.
- An undo/redo that cannot apply must emit/preserve a meaningful diagnostic without losing the accepted network. History pointer updates and source-to-compiled rebuilds must be atomic.
- Derived M3/M3.1 markings must always reflect restored **accepted** source + geometry, never a rejected candidate; no stale overlay after Undo/Redo.
- Do not modify `SNAP_GRID=1e-5`, physical Clipper2 geometry, M2.1/M2.2 triangulation, M3.1 corridor-aware marking clipping, Region 01 initial widths, selectable Local 2 m/Wide 4 m semantics, or old worktree.
- Avoid UI clutter. If undo and redo are otherwise inaccessible, only add a minimal unobtrusive interface affordance if essential; keyboard shortcuts remain primary and must work.

## 6. Required regression tests

Add tests that would fail before the fix, including:

1. Camera controls: left drag causes **zero** pan/orbit movement; middle drag changes orbit as intended; wheel zoom changes camera distance without rotating; right-click/right-drag does not pan or mutate road graph.
2. Build: first stationary left click starts preview, second finishes exactly one road, repeated Build starts reliably. Test normal click jitter and a true drag separately.
3. Input hit targets: LMB click on bare ground and existing asphalt (as relevant to Build/Upgrade/Edit) is dispatched once, without overlay stealing, including initial interaction after page load.
4. Build accepted → Ctrl+Z removes new road and restores previous geometry/markings → Ctrl+Shift+Z or Ctrl+Y restores; shortcut registration must be exercised at an integration boundary beyond pure parser tests.
5. Edit selection → Delete accepted → Ctrl+Z returns deleted road with exact profile and markings → Redo removes it.
6. Upgrade Local↔Wide accepted → Undo restores old width and markings → Redo restores upgraded width/markings.
7. New accepted edit after Undo clears redo history; rejected duplicate/candidate edit does not create history or corrupt undo pointers.
8. Keyboard focus behavior (scene, panel buttons, dropdowns, text input/textarea/contenteditable if present), browser default prevention where appropriate, Mac `Meta+Z`.
9. Escape and plain right click cancel construction without altering history/accepted network; drag right button cannot accidentally cancel or build.
10. Region 01 initialization does not erase an editing session/history after an ordinary scene rerender; retain Phase 3/M2.1/M2.2/M3.1 regression tests.

Use production handlers/store functions where possible, lightweight React/R3F harness integration where appropriate, and exact before/after state. No tests that mock away the actual failure. If complete camera drag simulation is impractical under jsdom, factor a testable controls configuration plus limited integration and mark real gesture checks as manual.

## 7. Manual browser acceptance — user will perform this

Run on new-worktree app, normally `http://127.0.0.1:5180/`.

- [ ] Hold **left** mouse button and drag on empty ground and on an accepted road: camera does not move; road editor does not mistakenly commit an action.
- [ ] Hold **middle** mouse button and drag: camera orbits; wheel scroll zooms.
- [ ] Build Local: two separate left clicks create exactly one road on first attempt, both on empty terrain and near existing roads.
- [ ] Build road → Ctrl+Z: newly built road, its asphalt and markings disappear. Ctrl+Shift+Z (or Ctrl+Y) restores all.
- [ ] Edit → click a road → Delete → Ctrl+Z restores same road and markings; Redo removes it.
- [ ] Upgrade Local→Wide → Ctrl+Z returns old width/markings; Redo restores wide profile.
- [ ] Start unfinished Build → plain right click cancels preview; right drag has no side effects; Esc also cancels.
- [ ] With scene/panel focus changes, shortcuts behave consistently and do not intercept typing in editable fields.
- [ ] Existing M3.1 acute intersections and Region 01 remain visually correct with no ghost markings.

Do **not** mark manual checks complete from unit tests. If no browser automation is allowed, leave checklist for user.

## 8. Execution rules, verification, and delivery

- Work only in `D:\projects\traffitect-clipper2` on `experiment/clipper2`; old `D:\projects\traffitect` is read-only. Preserve all local modified/untracked work. Never pull, merge, reset, clean, stash, switch branch, commit or push.
- `git fetch origin` and read `git show origin/experiment/clipper2:docs/tasks/clipper2-m3-2-editor-input-undo-reliability.md` without overwriting local source. Local HEAD may lag task-only GitHub commits.
- Do not start M4. No Playwright/full browser E2E.
- Run focused and full Vitest, `npm run typecheck`, `npm run lint`, `npm run build`, targeted Prettier check and `git diff --check`. Report actual test counts and warnings.
- Update local roadmap (and parity audit only if it changes) with proven diagnosis, fixes, regression evidence, known constraints and **unchecked** manual acceptance. Preserve M3.1 details.
- Report fully **in Russian**: source evidence and proven causes, before/after tests, changed files, keyboard and mouse semantics, actual test/quality results, git state, browser checklist and any remaining risks. Print the entire report and copy its **identical** text to Windows clipboard using PowerShell `Set-Clipboard`. Verify full `Get-Clipboard -Raw` equality including Cyrillic and newlines; report pass/failure explicitly.

**Definition of done:** source-verified left-button camera conflict fixed; undo/redo pathways work under realistic keyboard/history tests; first click is reliable or underlying remaining conditions clearly identified; physical geometry and lane marking regressions stay green; browser acceptance remains pending user validation.
