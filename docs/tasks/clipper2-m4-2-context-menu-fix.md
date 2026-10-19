# Traffitect — M4.2: Fix Canvas Context Menu Exception After RMB Cancel

**Status:** Focused browser regression task; pending implementation and user acceptance
**Worktree:** `D:\projects\traffitect-clipper2`
**Branch:** `experiment/clipper2`
**Legacy worktree:** `D:\projects\traffitect` — strictly read-only
**Scope:** Fix context-menu exception and verify right-click construction cancellation; do not begin M5.

## 1. Exact observed bug

During manual M4.1 acceptance, user builds a cubic road in **Build → Curve**, then cancels construction using a single right mouse click (RMB).

**The construction preview disappears and a subsequent curve can be built normally**, but DevTools logs:

```text
Uncaught TypeError: event.preventDefault is not a function
    at preventContextMenu (roadEditorPointerInput.ts:59:11)
```

The exception was visible in the screenshot of the new browser editor, alongside an unrelated warning:

```text
THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.
```

The THREE.Clock message is **not this task's failure** and need not be fixed here.

User-verified M4.1 facts: simple and S-curves can be built, endpoint magnetic snapping visually connects roads, snapping OFF does not attract endpoints, one tested RMB cancels the preview, and another curve can be built immediately afterward. Do not break these proven behaviors. Exact shared node ID and all additional RMB scenarios were not independently browser-verified.

## 2. Current source evidence (verify latest local code)

The published branch `src/scene/roadEditorPointerInput.ts` has:

```ts
/** Prevents the browser menu from replacing game-scene pointer behavior. */
export function preventContextMenu(event: {
    readonly preventDefault: () => void;
}): void {
    event.preventDefault();
}
```

The published `src/scene/CityScene.tsx` attaches `onContextMenu={preventContextMenu}` at the R3F Canvas boundary and has a separate ground context menu handler that already calls `event.nativeEvent.preventDefault()`. This suggests a mismatch between the actual event object supplied by React Three Fiber and a native browser `MouseEvent`, but the **current local M4.1 code may differ**, so confirm the actual call path and event types rather than modifying code blindly.

Never silence the exception with an empty catch or optional method access that silently leaves the browser menu unsuppressed. The fix must actually prevent the native menu.

## 3. Exact intended behavior

- Plain RMB click in the **Canvas** cancels an unfinished Build → Straight after the first point; Build → Curve after the first/start point and after the second/bend point. Exactly **one** cancel action per click.
- The preview disappears immediately, and a new straight/curve can be created without a second click, stale control points or phantom source/history updates.
- RMB click over empty ground, existing accepted asphalt, nonraycastable markings, preview and selection/highlight must behave consistently; don't rely on hitting a specific ground mesh or R3F bubbling quirks.
- No `TypeError`, no browser context menu; right click outside the gameplay Canvas (e.g. browser UI) is not intercepted by a global `preventDefault`.
- RMB drag is **not** a click and must not accidentally cancel construction; preserve actual existing camera right-button drag/pan policy if one is configured.
- RMB must not create, delete, select or Upgrade a road, nor affect accepted network, compiled geometry, derived markings, selected segment or Undo/Redo history.
- Escape cancellation remains functional. LMB Build/Select/Upgrade, magnetic snapping ON/OFF, focus/WASD, middle-button orbit, wheel zoom, Ctrl+Z/Y (Latin and Russian keyboard) and curve geometry stay unaffected.
- If RMB pressed inside Canvas and released outside, pointer state must reset cleanly; next RMB click must work. Avoid duplicate cancellation from pointer-up plus contextmenu, and handle pointercancel, blur/unmount if relevant.

## 4. Implementation steps

1. Read `AGENTS.md`, the **latest local** M4.1 source, M4/M4.1 tasks and roadmap, `src/scene/roadEditorPointerInput.ts`, `src/scene/CityScene.tsx`, pointer tests and R3F Canvas handlers.
2. Reproduce the error using the actual event boundary: React Three Fiber event vs `nativeEvent`, a DOM `MouseEvent`, and any callback `onContextMenu` receives. Test the currently failing path **before changing production code**.
3. Change the smallest appropriate native context menu suppression boundary. A robust fix can separate native DOM event suppression from R3F pointer interaction; ensure the event passed to suppression has an actual callable `preventDefault()` and that prevention is effective. If using an R3F wrapper, explicitly access and validate `nativeEvent`. Choose a typed API that prevents the mismatch at compile time.
4. Keep cancellation event processing coherent: one stationary RMB click, exactly one store cancellation, no duplicate dispatch from `onPointerUp` and `onContextMenu`. Do not prevent default globally for every mouse event or inject permanent window-wide contextmenu hacks.
5. Ensure browser menu is suppressed throughout the interactive canvas but not necessarily in panels/text inputs outside Canvas. Preserve accessibility and existing mouse gestures.
6. Inspect existing logic before deciding whether any related pointer reset tests or cleanup are needed. Avoid revising camera bindings without evidence.

## 5. Automated regression requirements

Add production-handler-oriented tests (not just testing a mock with a fabricated `preventDefault`):

1. Red-before-green reproduction of the event mismatch: a real-looking R3F contextmenu event with nativeEvent containing `preventDefault` but R3F wrapper lacking it; existing path throws, new one does not and calls actual native prevention once.
2. Native DOM `contextmenu` dispatch on Canvas, verifying `defaultPrevented` and ensuring the right event target/binding is used. No suppression on unrelated panel.
3. RMB cancel immediately after first Straight start, first Curve point and second Curve bend point. Single click triggers one cancellation and leaves accepted graph, compiled asphalt, markings and history unchanged.
4. RMB over road/ground/preview, RMB drag, pointercancel, loss of focus and press/release outside: no stale input state, double-cancel or missed next click.
5. No accidental modification from RMB in Edit and Upgrade; Escape remains correct.
6. Existing M4.1 snap toggle/shared endpoint tests, M3.3 WASD/keyboard undo tests, M3.1 marking clipping and M2.1/M2.2 geometry compiler regressions remain green.
7. If a browser event shape cannot be realistically simulated in Vitest/jsdom, test at native DOM + pure handler boundaries and **explicitly reserve real browser gestures for manual acceptance**. Do not claim to have run E2E.

Use the smallest focused patch. Do NOT modify Clipper2, `SNAP_GRID=1e-5`, cubic source geometry, union/triangulation, original Region 01, road profiles, or unrelated presentation. The fix must not mask errors elsewhere.

## 6. Manual acceptance for user

On `http://127.0.0.1:5180/`:

- [ ] Open DevTools Console and clear old errors.
- [ ] Build → Curve; first LMB sets start; single RMB cancels immediately, with **no** `preventDefault` exception.
- [ ] Build → Curve; LMB start then bend; single RMB cancels, again with **no** exception.
- [ ] Build → Straight; start then RMB cancels once.
- [ ] RMB on bare ground and on an existing road; no browser context menu and no road/history changes.
- [ ] RMB drag does not cancel a construction unintentionally; middle orbit and wheel zoom still work.
- [ ] After cancel, finish a new curve successfully, then Undo/Redo it; no ghost preview.
- [ ] Verify magnetic snapping toggle remains ON by default and OFF remains unsnapped; WASD after shape selection works.

Don't mark checked until the user confirms actual browser behavior. Any unrelated THREE.Clock deprecation warning is out of scope.

## 7. Work process, tests, docs, full report

- Work only in `D:\projects\traffitect-clipper2`, branch `experiment/clipper2`; old worktree `D:\projects\traffitect` remains strictly read-only. Preserve all local tracked/untracked M4/M4.1 changes. GitHub branch may be behind local code.
- `git fetch origin`; read **only this task** using `git show origin/experiment/clipper2:docs/tasks/clipper2-m4-2-context-menu-fix.md`. Never pull, merge, reset, clean, stash, change branches, commit or push.
- Run targeted and full Vitest, `npm run typecheck`, `npm run lint`, `npm run build`, targeted Prettier check, `git diff --check`. No Playwright/full browser E2E.
- Update local roadmap with the observed exception and precise remedy, correct test results and manual checks pending. Update parity audit only if genuinely relevant, without erasing older notes.
- Give **full Russian final report** with exact root cause, changed files, test evidence, mouse behavior, risks, user manual checklist, and git state. Print the entire report, copy exactly the same text to Windows clipboard with PowerShell `Set-Clipboard`, and compare the full `Get-Clipboard -Raw` output including Cyrillic and newlines. Explicitly indicate success/failure.

**Completion criterion:** right-click cancellation remains immediate, native context menu is suppressed correctly, no JavaScript exception remains at the event boundary, all previous M4/M4.1 and geometry input behavior survives, and user browser checks are pending.
