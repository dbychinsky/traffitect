# Traffitect — M3.3: Fix Browser Undo/Redo and Add Arrow/WASD Camera Panning

**Status:** User-requested follow-up after M3.2; implementation and manual acceptance pending
**Repository / branch:** `dbychinsky/traffitect` / `experiment/clipper2`
**Current worktree:** `D:\projects\traffitect-clipper2`
**Legacy worktree:** `D:\projects\traffitect` (STRICTLY READ-ONLY)
**Priority:** M3 editor usability and remaining Undo regression; do NOT start M4 curves.

## 1. Real user feedback: what now works and what does not

After M3.2 the user explicitly confirmed that **left clicks now work**. Do not risk this accepted input behavior by rewriting the pointer subsystem. But **Ctrl+Z still does not undo anything in the real browser**; it failed after new road construction and after deleting a road, including a prior test after clicking bare ground to clear focus. This is unresolved despite M3.2 test suite reporting successful key handler tests.

The user requests the ability to **move the map sideways and around using keyboard arrows or WASD** (their message said "стрелками или asds"; implement conventional **Arrow keys + WASD** aliases). This should translate camera framing, NOT rotate, edit, widen, create or delete roads. Preserve existing orbit/zoom behavior.

## 2. Published source findings — verify against latest LOCAL implementation

The remote `src/scene/CityScene.tsx` after M3.2 registers `registerRoadEditorKeyboardShortcuts(window, {handleEscape, redo, undo})` within the `SceneContent` component effect, and derives actions from Zustand. `src/editor/roadEditorKeyboard.ts` parses Ctrl/Meta+Z, Ctrl+Shift+Z, Ctrl+Y, then dispatches actions on a **window keydown** event; it deliberately rejects `event.defaultPrevented`, `event.repeat`, `event.isComposing`, `event.altKey`, and editable HTML targets. The current history store exports `undo`, `redo`, `past`, `future`, and `lastHistoryFailure`. The camera mouse mapping uses `LEFT: null`, `MIDDLE: THREE.MOUSE.ROTATE`, `RIGHT: THREE.MOUSE.PAN`. Do **not** claim these existing handlers prove browser Undo works: the user's actual browser check contradicts that.

M3.1 markings use corridor-aware clipping. They, Region 01 widths and Clipper2 geometry were reviewed successfully; keep them intact.

## 3. Prove why Ctrl+Z does nothing in the actual page

Inspect `AGENTS.md`, Phase 4.2 Undo task and history/store implementation, M3.2 task/report, current keyboard registration, `CityScene.tsx`, `RoadToolPanel.tsx`, Canvas mount/unmount behavior and test harness.

Instrument a DEV-ONLY, non-destructive trace using existing `window.__TRAFFITECT_TEST__.getSnapshot()` (extend carefully if necessary) to distinguish these states:

1. After a **valid accepted** Build operation, does `history.canUndo` / `past.length` become positive? Did `commitConstruction` actually succeed and change the network? Avoid confusing a mere preview or rejected edit with an accepted history transaction.
2. On a **real trusted Ctrl+Z keydown** while the scene/panel has focus, was the event received at document/window? If not, inspect native browser focus, Canvas keyboard shortcuts, `event.defaultPrevented` from upstream listeners, early handlers, and mount/cleanup.
3. If event was received, what did `getRoadEditorHistoryShortcut` return? Check `event.key`, `event.code`, `ctrlKey`, `metaKey`, `shiftKey`, `repeat`, target and active element **without logging user text/keystrokes generally**.
4. If `undo()` was called, did history restoration succeed? Trace `past`/`future` pointer changes, `lastHistoryFailure`, compiler diagnostics and source graph before/after. Check for repeated region initialization that unexpectedly clears history.
5. Is a browser or React event listener resetting the changed editor state immediately afterward?
6. Check whether `event.defaultPrevented` is set by another participant; don't blindly intercept ALL Ctrl+Z or global browser shortcuts.
7. Distinguish a real keyboard handling failure from browser focus outside the document. Provide a focused visible/editor action probe only if needed; avoid a permanently noisy debug UI.

Before production changes, write at least one regression reproducing the actual failure path. Test **real action dispatch to the actual store plus history mutation**, not a fake `undo` mock or parser test alone. If the user's exact browser failure cannot be reproduced headlessly, state this gap explicitly and offer specific one-step browser diagnostics, not an invented cause.

## 4. Arrow/WASD camera navigation: expected behavior

- ArrowLeft / `A`: pan view left; ArrowRight / `D`: pan right; ArrowUp / `W`: pan forward/up across the ground; ArrowDown / `S`: pan backward/down across the ground. Use a **camera-relative X/Z ground-plane basis**: movement is relative to what the viewer sees on screen, not always fixed world X/Z.
- Camera position and `OrbitControls.target` **translate together**, preserving orbit distance and viewing direction; do not change polar/azimuth angles, zoom, FOV, or the source Region 01 network. After panning, MMB orbit should pivot around the new target; scrolling should zoom as before.
- Prefer **smooth held-key movement** through R3F `useFrame(delta)`, frame-rate independent and bounded delta, not accumulating pixel jumps on browser key-repeat. Diagonal key combinations normalized to avoid faster motion. Work even when no road is selected. A lightweight, configurable constant is fine; tune for the authored region size and camera distance (optionally scale speed to distance within conservative limits).
- Restrict to meaningful editor/scene focus; while a text input, textarea, select, contenteditable or active dialog is focused, preserve native typing, caret/select keyboard behavior. Keyboard navigation must NOT respond when Ctrl, Meta or Alt is held, and specifically must not interfere with Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z, browser shortcuts, or Escape.
- Respect holding both arrow and WASD aliases, avoid double-speed if duplicate direction keys are held. Clear pressed-key state on keyup, `window.blur`, `visibilitychange`, component unmount and when entering editable focus, so movement cannot become stuck after switching windows.
- For arrow keys that are being used to move the game camera, prevent browser page scroll; leave default behavior intact in editable controls or outside game scope. A simple canvas-focused control policy or an explicit scene-active state is acceptable; document it and ensure the user does not need a mysterious extra activation key.
- Do not pan out of practical region bounds or produce floating-point/NaN drift. Use soft or hard sensible camera-target bounds based on Region 01 bounds, if current app already constrains camera; otherwise document an intentional limited travel policy. Do not snap back merely because React rerenders.
- Preserve zoom, unrestricted azimuth orbit via MMB, mouse left click for Build/Upgrade/Edit, right-click cancel unfinished Build and existing RMB pan semantics if already supported. Do not reintroduce camera motion from LMB.

## 5. Implementation shape and compatibility

- Prefer a pure, testable keyboard command classifier/input state + a small camera navigation hook/component in the scene. Don't put frame-by-frame camera coordinates in Zustand editor history or cause full road/marking rerenders every frame.
- Coordinate OrbitControls refs/API and R3F `useFrame`; one authoritative camera/target pair. Avoid external pan logic fighting OrbitControls damping or its internal spherical state (ensure correct update method/ordering).
- Keep the existing streamlined Build / Upgrade / Edit panel, Local 2 m default, legacy namespace widths, current M3/M3.1 lane markings and render geometry.
- **Do not change** `compileRoadGeometry`, `SNAP_GRID = 1e-5`, M2.1/M2.2, canonical pavement coverage, road profiles, or legacy B1–B5. No routing, curves, traffic, new UI panel design, or unrequested feature work.

## 6. Tests that matter

Write focused red-before-green coverage as practicable:

1. Accepted Build → past history positive → actual registered window-keydown Ctrl+Z → source segment removed, geometry + derived markings reflect restored state → Ctrl+Y / Ctrl+Shift+Z restores it. Verify event.defaultPrevented only where appropriate.
2. Select/Delete → Ctrl+Z restores deleted segment; Upgrade Local→Wide → Ctrl+Z restores width and derived markings; Redo reapplies.
3. Browser shortcut event filtering, including focused SELECT and editable targets, Ctrl/Meta/Shift combinations, already-defaultPrevented, repeat keydown, unmount/re-register, and no duplicate listeners on rerender.
4. Arrow keys and WASD map to expected **camera-relative** left/right/forward/back vectors, preserving height/orbit distance and consistent movement after rotating camera azimuth.
5. Holding `W+D` moves diagonally at normalized speed; alias collisions (ArrowUp + W) don't double speed. Equal travel at 30 vs 60 FPS to numerical tolerance. Movement stops immediately on release/blur/hidden/unmount.
6. Arrow keys do not scroll document when scene navigation is active; inputs/selects are unaffected. Ctrl+Z/Redo and shortcuts never trigger camera pan.
7. Camera translation moves both position and orbit target; MMB orbit and wheel zoom still work, LMB gesture cannot pan or accidentally double-commit Build.
8. Region 01 remount/re-render does not unexpectedly reset history, camera target or key listeners. A rejected edit does not enter history.
9. Existing M2.1/M2.2 triangulation exact regressions and M3.1 narrow/diagonal junction markings remain green.

Use production UI/store/key listeners, not only unit-stubbed event callbacks. If three.js live gestures cannot be tested in jsdom, implement pure math and integration checks, clearly reserving a manual browser step.

## 7. User-run manual browser checklist

In `http://127.0.0.1:5180/`:

- [ ] Build short Local road and verify editor accepted it → press Ctrl+Z → road/markings disappear → Ctrl+Y → exact road/markings return.
- [ ] Delete via Edit → Ctrl+Z restores; Upgrade Local→Wide → Ctrl+Z restores former width; Ctrl+Shift+Z reapplies.
- [ ] Hold Left and Right arrow or A/D: map smoothly pans horizontally; Up/Down or W/S pan along ground relative to camera facing; diagonal W+D stays smooth.
- [ ] Orbit 90° with middle drag, then press W/A/S/D — panning directions still follow the screen/view.
- [ ] Release all keys, switch to another tab, return; camera must not keep drifting. Hold Ctrl+Z — camera does not move.
- [ ] Wheel zoom and MMB orbit work; ordinary LMB click immediately works and LMB drag does not pan; RMB cancellation works.
- [ ] Build/Upgrade/Delete still update Clipper2 asphalt and road markings, including M3.1 angled intersections.
- [ ] If Ctrl+Z still fails, inspect a concise DEV snapshot for history depths, history failure and key event receipt (without exposing private user keystrokes).

User acceptance cannot be claimed from unit tests; leave checklist unchecked until actual browser confirmation.

## 8. Process, verification and reporting

- `git fetch origin` then read `git show origin/experiment/clipper2:docs/tasks/clipper2-m3-3-undo-and-keyboard-camera-pan.md`. Remote docs may be ahead of local HEAD; **never** pull, merge, reset, clean, stash, switch branch or overwrite local tracked/untracked changes.
- Work only in `D:\projects\traffitect-clipper2`; legacy `D:\projects\traffitect` remains read-only.
- Run focused and full Vitest, `npm run typecheck`, `npm run lint`, `npm run build`, targeted Prettier check and `git diff --check`. Do not run Playwright/full browser E2E. Do not commit/push implementation code.
- Update local roadmap and M3.2/M3.3 status with actual findings and manual acceptance outstanding. Do not mark M3 or M3.2 automatically accepted just because earlier tests passed.
- Deliver an **entire, detailed report in Russian**: actual Undo root cause or explicit unverified status, before/after evidence, new keyboard control behavior, affected files, full test counts, browser instructions and remaining limitations, git working-tree state. Print it in full.
- Copy the **identical complete Russian report** via PowerShell `Set-Clipboard`, verify equality of the complete `Get-Clipboard -Raw` output including Cyrillic, and report success or exact failure.

**Completion criterion:** held arrows/WASD reliably move view relative to camera without changing roads, browser Undo/Redo is genuinely traced and fixed (or reproducible diagnostic and unresolved gap transparently delivered), mouse interactions stay intact and all geometry/marking guards pass.
