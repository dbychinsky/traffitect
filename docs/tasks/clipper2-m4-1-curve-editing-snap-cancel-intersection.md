# Traffitect — M4.1: Endpoint Snapping, Reliable Cancel, Focus, and Cubic Crossing Diagnosis

**Status:** User-reported M4 follow-up; implementation pending
**Current worktree:** `D:\projects\traffitect-clipper2`
**Branch:** `experiment/clipper2`
**Legacy worktree:** `D:\projects\traffitect` (read-only)
**Priority:** Complete and manually accept M4 before starting M5 routing.

## 1. Scope and source evidence

After M4 the user manually built a smooth quarter-turn curve and a two-curve S shape; initial rendered pavement and markings looked correct. Four issues/requested enhancements surfaced:

1. **Magnetic endpoint snapping** while drawing Straight or Curve: a visible **on/off toggle in the existing Build panel**, **ON by default**, persistence across Straight↔Curve and profile selection. Snap **only to existing road endpoint nodes** for M4.1, never automatically split mid-segment. Use and reuse the actual existing `nodeId`, not only an approximately equal floating-point coordinate.
2. **Focus/WASD**: when choosing `Curve` in the `Road shape` select, WASD stops moving the camera until focus shifts from the select. Restore convenient camera navigation after choosing the shape, without breaking normal keyboard select interactions, text entry, arrow-key accessibility or programmatic focus transitions.
3. **Right-click cancellation**: the user reports that a plain RMB click sometimes does not cancel a partial Curve build on the first attempt. One ordinary right click anywhere **inside the canvas**, including over road, preview and ground, should cancel immediately in all build stages (after first start and after bend point). No ghost preview, nodes, mutation/history, browser context menu or double processing. RMB drag should not be mistaken for a cancel click; keep existing camera right-drag policy as actually implemented. Escape same cancel semantics.
4. **Rejected cubic intersection**: the supplied exact 12-node/9-segment candidate was rejected with two `AMBIGUOUS_INTERSECTION` diagnostics against `segment-3` and `segment-5`, both saying **"Two different source endpoints occupy the same crossing point."** The accepted state still contained 8 segments, canonical geometry valid. Determine whether the rejection is correct (source endpoints/topology actually conflict) or a false positive caused by curve/straight intersection refinement, source endpoint aliases, rounding or junction coalescing. Do **not** blindly suppress diagnostics or relax numerical checks. The UI currently only says "Road could not be built"; show a concise informative typed reason in the panel, and preserve full dev diagnostics.

The screenshot and user snapshot indicate tool `road`, source `local`, accepted 8 segments, accepted compiler area `87.94632368275002`, 859 triangles, 4 junctions, preview active. Last failed `segment-9` was a **cubic**, not the subsequently requested straight road: do not conflate preview shape or claim a validated pointer-click sequence. The snapshot's rejected candidate is exact; preserve every float and stable ID.

### Exact rejected source candidate (must be checked into a regression fixture)

```json
{
  "nodes": {
    "node-1": {
      "id": "node-1",
      "position": {
        "x": -11,
        "z": -6
      }
    },
    "node-2": {
      "id": "node-2",
      "position": {
        "x": 0,
        "z": -6
      }
    },
    "node-3": {
      "id": "node-3",
      "position": {
        "x": 11,
        "z": -6
      }
    },
    "node-4": {
      "id": "node-4",
      "position": {
        "x": 0,
        "z": 3
      }
    },
    "node-5": {
      "id": "node-5",
      "position": {
        "x": -9,
        "z": 3
      }
    },
    "node-6": {
      "id": "node-6",
      "position": {
        "x": 9,
        "z": 3
      }
    },
    "node-7": {
      "id": "node-7",
      "position": {
        "x": 0,
        "z": 12
      }
    },
    "node-8": {
      "id": "node-8",
      "position": {
        "x": -7.269389598940272,
        "z": 6.052664775029516
      }
    },
    "node-9": {
      "id": "node-9",
      "position": {
        "x": -2.9319929689445026,
        "z": 9.61528182312863
      }
    },
    "node-10": {
      "id": "node-10",
      "position": {
        "x": 0.8371047076262808,
        "z": 11.828599209204352
      }
    },
    "node-11": {
      "id": "node-11",
      "position": {
        "x": 2.9817361304287973,
        "z": 5.293650772634063
      }
    },
    "node-12": {
      "id": "node-12",
      "position": {
        "x": -3.0835546246016095,
        "z": -0.1525457878219454
      }
    }
  },
  "segments": {
    "segment-1": {
      "id": "segment-1",
      "startNodeId": "node-1",
      "endNodeId": "node-2",
      "profileId": "region-01:legacy:highway"
    },
    "segment-2": {
      "id": "segment-2",
      "startNodeId": "node-2",
      "endNodeId": "node-3",
      "profileId": "region-01:legacy:highway"
    },
    "segment-3": {
      "id": "segment-3",
      "startNodeId": "node-2",
      "endNodeId": "node-4",
      "profileId": "region-01:legacy:local"
    },
    "segment-4": {
      "id": "segment-4",
      "startNodeId": "node-5",
      "endNodeId": "node-4",
      "profileId": "region-01:legacy:local"
    },
    "segment-5": {
      "id": "segment-5",
      "startNodeId": "node-4",
      "endNodeId": "node-6",
      "profileId": "region-01:legacy:local"
    },
    "segment-6": {
      "id": "segment-6",
      "startNodeId": "node-4",
      "endNodeId": "node-7",
      "profileId": "region-01:legacy:local"
    },
    "segment-7": {
      "id": "segment-7",
      "startNodeId": "node-8",
      "endNodeId": "node-9",
      "profileId": "local",
      "geometry": {
        "kind": "cubic-bezier",
        "startControl": {
          "x": -4.198833921597977,
          "z": 6.121243062399931
        },
        "endControl": {
          "x": -2.7530350449327203,
          "z": 7.308782078432969
        }
      }
    },
    "segment-8": {
      "id": "segment-8",
      "startNodeId": "node-9",
      "endNodeId": "node-10",
      "profileId": "local",
      "geometry": {
        "kind": "cubic-bezier",
        "startControl": {
          "x": -2.9832018726931184,
          "z": 10.484751621514077
        },
        "endControl": {
          "x": -1.726835980502857,
          "z": 11.222524083539318
        }
      }
    },
    "segment-9": {
      "id": "segment-9",
      "startNodeId": "node-11",
      "endNodeId": "node-12",
      "profileId": "local",
      "geometry": {
        "kind": "cubic-bezier",
        "startControl": {
          "x": 2.9910018660206386,
          "z": 1.4977939009946981
        },
        "endControl": {
          "x": 0.9692382810105031,
          "z": -0.31760495249063825
        }
      }
    }
  },
  "profiles": {
    "local": {
      "id": "local",
      "width": 2
    },
    "wide": {
      "id": "wide",
      "width": 4
    },
    "region-01:legacy:local": {
      "id": "region-01:legacy:local",
      "width": 1.2
    },
    "region-01:legacy:wide": {
      "id": "region-01:legacy:wide",
      "width": 2.4
    },
    "region-01:legacy:highway": {
      "id": "region-01:legacy:highway",
      "width": 1.2
    }
  },
  "identity": {
    "networkId": "region-01"
  }
}
```

The relevant exact diagnostics:

```json
[
  {
    "code": "AMBIGUOUS_INTERSECTION",
    "severity": "error",
    "message": "Two different source endpoints occupy the same crossing point.",
    "subject": {
      "segmentIds": [
        "segment-3",
        "segment-9"
      ]
    }
  },
  {
    "code": "AMBIGUOUS_INTERSECTION",
    "severity": "error",
    "message": "Two different source endpoints occupy the same crossing point.",
    "subject": {
      "segmentIds": [
        "segment-5",
        "segment-9"
      ]
    }
  }
]
```

Accepted network = above candidate **without** `segment-9`, `node-11`, `node-12`; verify it compiles and stays identical after rejection. Snapshot `constructionStart.position = (2.9817361304287973, 5.293650772634063)`; `previewEnd = (1.5838500164154645, 12.804067826561463)` are current pointer-stage fields, not necessarily the endpoints of the rejected attempt.

## 2. Read before implementing

Read `AGENTS.md`, local M4 curve contract `docs/experiments/clipper2-m4-curve-contract.md`, roadmap, parity audit, M4 task, relevant M3.1/M3.2/M3.3 input tests, current:
- `src/geometry/roadCenterlineGeometry.ts`, `cubicBezier.ts`, `roadGeometryCompiler.ts`, `roadGeometryTypes.ts`, `clipper2Adapter.ts`;
- `src/state/roadEditorStore.ts`, `roadEditorDebug.ts`, `src/editor/roadEditorTransaction.ts`, `roadSelection.ts`, history;
- `src/scene/CityScene.tsx`, `roadEditorPointerInput.ts`, curve preview layer, `RoadLaneMarkings.tsx`;
- `src/components/RoadToolPanel/RoadToolPanel.tsx` and module CSS.

M4 implementation may be **uncommitted local code** while GitHub contains only the task docs and older source. Treat current local code as authoritative. Do not overwrite local files by pulling the remote branch.

## 3. Endpoint magnetic snapping contract

- Add a compact labeled switch/checkbox **"Magnetic snapping"** / "Snap to road endpoints" in Build panel, controlled by editor store, default **enabled**. Its state survives tool mode and Straight/Curve switches in-session. UI shows on/off state; no large new toolbar.
- Compute candidate endpoint snaps from accepted source `RoadNetwork.nodes` **that are endpoints of accepted segments**. Do not snap to stale/unreferenced/rejected nodes or unrelated scene geometry. Prioritize nearest in screen space with a modest **pixel-based radius** independent of world zoom, e.g. 12–16 CSS pixels; measure actual project conventions and report selected threshold. Stable deterministic tie-break by node ID. Render lightweight obvious hover/snapped indication without raycast interception.
- Apply snap consistently at both **start and finish** clicks for Straight and Curve. **Bend/control click remains unsnapped** unless intentionally designed/documented; do not distort shape by unexpected control-point snapping.
- The preview must show the same snapped point(s) and shape that will be committed. Clicking exactly onto an existing endpoint must **reuse that node ID** in candidate/source graph (not fabricate an overlapping node), preserving future M5 connectivity. Avoid ID collisions and accidental self-loops, duplicate segments or invalid curves; run same atomic compiler checks and typed failures.
- Toggle OFF: no magnet indicator, no reuse by *proximity*. Exact-coincident coordinates require an explicit, consistent policy so the compiler never silently creates ambiguous stacked endpoints. `Alt` temporary inversion of snapping is optional only if simple and tested; **user requested the toggle** as primary control.
- Snapping is not automatic tangent-alignment, smooth S-join constraint, midpoint snapping, graph auto-splitting, or mesh seam coverup. Describe these as **out of scope**.
- Selection/Upgrade/Delete/Undo/Redo work with reused endpoint node IDs; deleting one road must not delete nodes still used by other roads. Verify region initial nodes and source identities.

## 4. Restore keyboard camera input after select changes

- When user chooses Straight/Curve (or profile) via mouse, WASD should work immediately without requiring a mystery click on the canvas. Use a deliberate and accessible focus policy: e.g. hand focus to a focusable Canvas/editor surface **only for mouse-driven select change**, or allow camera WASD when a select has focus except while it is actively open, if supported robustly. Inspect current M3.3 editable target filtering and browser/platform behavior.
- Keyboard-only users must still be able to navigate the select with arrow keys and focus normally. Do not auto-blur a select on every `onChange` indiscriminately if it breaks keyboard selection. When a text input/contenteditable is active, never navigate camera.
- Prevent native page scrolling only for captured camera arrow keys. Do not override Ctrl+Z/Y, Escape, MMB orbit, wheel zoom or mouse LMB click.
- Test focus lifecycle on `Road shape` and `Road type`, including keyboard changes, pointer changes and after cancel/build.

## 5. Reliable right-click cancellation

- Fix pointer ownership and cancellation **for all three-click curve construction stages** as well as straight two-click; use the same store cancel action. Diagnose whether React Three Fiber events are lost because ground `onContextMenu`, `onPointerUp` and overlay hits compete, or because OrbitControls RMB PAN moves and makes the click count as drag.
- Ensure a plain right click on canvas ground, accepted asphalt, overlay, hover highlight or preview cancels **once on first click**. A right click outside canvas should not mutate editor. Prevent context menu over canvas. Do not double-fire cancel due to both pointerup and contextmenu.
- Use small tested drag threshold and proper pointer state resetting on pointer cancel, release outside canvas, pointerleave where needed, window blur and unmount. Do not change existing LMB click reliability or MMB orbit.
- Cancellation discards only uncommitted start/bend/end preview state, not accepted graph, compiled geometry, selection/history, camera or persisted snap setting.

## 6. Diagnose exact intersection candidate; no blind "fix"

- Add immutable fixture for **entire exact rejected 12-node/9-segment network**. Create before-change compiler regression with real `compileRoadGeometry` path; preserve current expected behavior and typed errors.
- Analyze straight `segment-3` (`node-2 (0,-6)` → `node-4 (0,3)`) and `segment-5` (`node-4 (0,3)` → `node-6 (9,3)`) against cubic `segment-9`, including analytical curve evaluation near start/end, refined intersection parameters, snapped integer lattice positions, endpoint alias IDs and topology junction merging.
- Determine if the actual crossing is exactly at preexisting `node-4 (0,3)`, within acceptable lattice equivalence of it, or distinct events improperly coalesced. Report exact `t`, coordinates/differences and involved source IDs; do not infer from screenshots alone.
- If valid geometry is falsely rejected, fix only the proven topology/endpoint-equivalence fault, preserving stable shared IDs and correct split pieces. If genuinely unsupported, **keep typed atomic rejection**, document explicit policy, and ensure UI displays useful reason ("ambiguous endpoint at junction..." and implicated segments) rather than generic text. Prefer precise diagnostic message, not raw giant debug dumps.
- For a supported valid new curve, verify deterministic junction count, piece IDs, exact `REQUIRED`, `PRODUCED`, `PARTITIONED` area and symmetric spatial difference; no extra gaps, holes, spikes or overlapping asphalt. Do not weaken tolerance `SNAP_GRID=1e-5`, positive-area guard, triangulation checks, or topology validation to make one example pass.
- Verify exact accepted 8-road network remains unchanged on rejection, including undo pointers, source-to-compiled and markings; preview/error UI stays coherent. If new snapping makes an explicit connection possible, test it separately and **do not conflate snapping with solving the geometric regression**.
- Existing M2.1/2.2 and M3.1 marking regressions and M4 straight-curve/curve-curve cases stay green.

## 7. Automated tests

Include focused tests proving behavior rather than simple screenshots:
1. Snap ON default and visible toggle, persistence on shape/profile/mode changes, toggle OFF behavior, pixel-radius under zoom/orbit, deterministic nearest and stable-ID tie-break; no snap to unreferenced nodes.
2. New Straight and Curve start/end reuse existing accepted node IDs, and bend control doesn't snap; exact snapped preview equals committed endpoints; no double nodes or road graph holes. Connected roads remain safely removable individually and fully undoable.
3. User input simulated through actual store and R3F-friendly boundary: left editor clicks still reliable, right click once cancels start and bend stage over ground/road/preview (with suitable event handling), right drag doesn't cancel, Escape works, no context menu.
4. WASD after **mouse** selection of Curve and profile; keyboard-only select arrows stay native; input focus exclusion remains; Ctrl+Z/Y on Russian keyboard intact.
5. Before/after typed compiler evidence on exact 12/9 fixture, with analytic curve-vs-road intersection coordinates and atomic state preservation; if fixed, independent exact area/difference proofs.
6. Region01, M2.1/M2.2, acute 5/10/15°, M3/M3.1 lane marking trimming, M3.3 camera/Undo regression and M4 original curved road scenarios.

No speculative snapshots that bless invalid topology. Do not change the compiler if the source graph is legitimately unsupported.

## 8. Browser manual acceptance (user performs)

Run current new app (normally `http://127.0.0.1:5180/`):

- [ ] Build panel shows **Magnetic snapping ON** by default; it can be toggled off/on; state persists switching Straight↔Curve.
- [ ] On screen, endpoints glow/snap only when enabled. Start from the end of a road and end at another existing endpoint: road actually connects; no extra node and no visible seam.
- [ ] Snap OFF allows arbitrary start/end points; no unwanted cursor jumps.
- [ ] After selecting Curve or road profile with the mouse, WASD immediately pans camera; keyboard-only select navigation still works.
- [ ] RMB cancels once after first click and after bend/control click, on road and bare ground; no browser context menu, no history or accepted network change. Esc cancels too.
- [ ] Try source-grounded reconstruction of exact 12/9 rejected curve with profile Local 2 m. Valid case succeeds, or exact typed unsupported topology clearly explained in UI with unchanged accepted roads.
- [ ] Ordinary straight/curve building, point snapping, markings, Edit/Upgrade and Undo/Redo remain stable, along with MMB orbit, wheel zoom, WASD/arrow pan and Russian-layout shortcuts.

Leave checklist **unchecked** until user visual/browser validation.

## 9. Verification, safety and full final report

- Work only in `D:\projects\traffitect-clipper2`, branch `experiment/clipper2`; legacy `D:\projects\traffitect` is read-only. Preserve **all** local changes and untracked files, especially M4 code that may not be pushed. Do `git fetch origin`, then `git show origin/experiment/clipper2:docs/tasks/clipper2-m4-1-curve-editing-snap-cancel-intersection.md`, without pull, merge, reset, clean, stash, branch switch, commit or push.
- Read `AGENTS.md`, run targeted and complete Vitest, typecheck, lint, build, Prettier on touched files, `git diff --check`. No Playwright/full browser E2E.
- Update **local** roadmap and parity audit if contract changes. Record exact analysis, supported/unsupported cases, tests, manual pending, and any UI/graph caveats.
- Print a **complete detailed report in Russian** with proven intersection cause, numbers, changes, tests, UX choices and known limitations. Copy **identical full report** via PowerShell `Set-Clipboard`, verify `Get-Clipboard -Raw` full equality including Cyrillic/newlines, and explicitly report result.

**Done:** snapping is visibly controllable and reuses actual endpoint IDs, camera navigation after select is natural, right click reliably cancels any pending build, diagnostic is informative, and the exact curve candidate is correctly accepted or rejected for a proven reason without weakening Clipper2.
