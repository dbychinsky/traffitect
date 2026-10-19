# Traffitect — M2.2: Region 01 Road Construction Triangulation Regression

**Status:** Exact browser-reported regression; implementation pending
**Worktree:** `D:\projects\traffitect-clipper2`
**Branch:** `experiment/clipper2`
**Legacy reference:** `D:\projects\traffitect` — read-only
**Blocks:** M3 profile/material/marking migration

## 0. User-visible failure

While drawing another straight road across/near existing Region 01 roads, the editor displayed `TRIANGULATION_FAILED` and rejected construction. The user supplied the full `lastRejectedCandidate` below. The screenshot shows an active pale-turquoise road preview over the existing network; this is not proof that the intersection angle itself is invalid.

Screenshot diagnostic (transcribed from the user image): `Triangulation area mismatch: expected 2980322272987, got 2993447557575.`
These are **doubled lattice areas**. Difference is `13125284588` doubled lattice units, or `0.6562642294` world area at `SNAP_GRID=1e-5`. Confirm these exact values against the regression before changing production code; if a different diagnostic is reproduced, report it explicitly.

Candidate has **11 source nodes and 8 source segments**, with newly authored `segment-7` (node-8→node-9) and `segment-8` (node-10→node-11). The previously accepted state and exact pointer sequence are **not** provided; do not invent a claim that a particular segment addition or specific angle triggered the error.

## 1. Exact candidate — reproduce without rounding

Save the JSON below as a tracked regression fixture in the current worktree. Preserve every source floating-point coordinate, source ID, profile width and segment direction verbatim. Do not reconstruct these coordinates manually, truncate decimals or round before feeding the real compiler.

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
        "x": -5.523736724165067,
        "z": 8.127356937702908
      }
    },
    "node-9": {
      "id": "node-9",
      "position": {
        "x": -6.057919627450717,
        "z": -10.755842591535044
      }
    },
    "node-10": {
      "id": "node-10",
      "position": {
        "x": -9.104433062035758,
        "z": -9.292332804506604
      }
    },
    "node-11": {
      "id": "node-11",
      "position": {
        "x": 9.603529261909893,
        "z": -5.236627929605431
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
      "profileId": "local"
    },
    "segment-4": {
      "id": "segment-4",
      "startNodeId": "node-5",
      "endNodeId": "node-4",
      "profileId": "local"
    },
    "segment-5": {
      "id": "segment-5",
      "startNodeId": "node-4",
      "endNodeId": "node-6",
      "profileId": "local"
    },
    "segment-6": {
      "id": "segment-6",
      "startNodeId": "node-4",
      "endNodeId": "node-7",
      "profileId": "local"
    },
    "segment-7": {
      "id": "segment-7",
      "startNodeId": "node-8",
      "endNodeId": "node-9",
      "profileId": "local"
    },
    "segment-8": {
      "id": "segment-8",
      "startNodeId": "node-10",
      "endNodeId": "node-11",
      "profileId": "local"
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

## 2. Diagnosis before making a fix

1. Read `AGENTS.md`, locally updated roadmap, M2.1 regression/fix, current `roadGeometryCompiler.ts`, `roadGeometryTriangulation.ts`, `clipper2Adapter.ts`, and their tests. **Local M1/M2/M2.1 and prior editor code may still be uncommitted; do not overwrite with a stale GitHub copy.**
2. Add a targeted `compileRoadGeometry` test using the exact entire candidate. Run it **before** changing compiler code. Record compiler diagnostic or accepted result, source revision and frame.
3. Determine the effective source corridor polygons, lattice frame, Boolean union rings (outer/hole), connected components and their exact doubled areas; report component by component.
4. Inspect the current triangulation path (constrained Clipper2 and M2.1 deterministic integer ear clipping fallback). For every component, compute exact triangle sums, union of triangles and geometric differences in **both directions** between physical surface and triangles. Identify offending triangle IDs/vertices or invalid ring/boundary structures.
5. Determine whether the candidate geometry is supported and valid. Distinguish failures of source corridor construction, Boolean union, triangulation, lattice conversion, junction splitting and error reporting.
6. Reduce the fixture to a minimal failing subset if useful, but **retain the exact original candidate** as a permanent regression. If the original now compiles successfully, investigate revision/browser stale-server differences instead of introducing speculative fixes.
7. Study angle and proximity only from actual segment vectors, intersections and outlines; do not claim `acute angle` caused the bug simply because the preview looked diagonal. Add a small bounded set of angle tests (e.g. 15°, 10°, 5°) as robustness checks, not arbitrary rejection rules.

## 3. Requirements for any fix

- Fix the proven fault at the narrowest valid geometry boundary, prioritizing exact physical surface and triangulation correctness.
- Maintain `SNAP_GRID=1e-5`, safe integers, canonical output ordering, source IDs, positive area preservation, holes and disconnected-region invariants.
- No silent fallback to legacy B1–B5, no area filtering, tolerance expansion, ignoring nonmatching triangles, fabricated area correction, multiple overlapping accepted asphalt meshes or render z-offset coverups.
- A polygon/triangle triangulation implementation that reports success must **also** pass exact area and independent spatial difference tests; if unsupported, fail closed with a precise typed diagnostic and affected component/source IDs.
- Preserve atomic editor behavior on construction failure: accepted `network`, `compiledGeometry`, selection/history and rendered asphalt must remain unchanged; last rejected candidate/error must remain available after pointer movement.
- Do not break the fixed M2.1 segment-3 upgrade scenario or closed-loop holes and grid scenarios.
- No new tools, road markings, traffic, routing or UX redesign in this task.

## 4. Targeted regression tests

- Exact original 11-node / 8-segment user candidate on the same `compileRoadGeometry` path.
- If appropriate, a sequence test that starts from the 6-region-road baseline, adds `segment-7`, then attempts `segment-8`. If no such sequence can be inferred, label it as constructed test input, **not** captured user pointer history.
- Exact `REQUIRED`, `PRODUCED` and `PARTITIONED` coverage, their geometric differences, canonical doubled areas, and nondegenerate triangle winding.
- Source record insertion order/direction invariance, including a nonzero lattice frame, with no artificial coordinate changes.
- 15°/10°/5° representative crossing tests, supported valid ones producing correct union/triangulation.
- Repeat M2.1 7-node/6-segment wide-upgrade fixture, Phase 3 grid/loop/close intersections and thin triangle `POSITIVE_AREA_LOST` regression.
- State/store test that rejection leaves accepted geometry and history intact, including persistent diagnostics.
- If a geometry is legitimately unsupported, provide a named geometric reason and documented boundary; do not require `valid` status by weakening checks.

## 5. Manual browser acceptance

Use the actual new worktree app, usually `http://127.0.0.1:5180/`. Do not confuse with the old legacy server on port 5173.

- [ ] Start Region 01 and reproduce the `segment-7` and `segment-8` source road configuration with comparable endpoints.
- [ ] The final road succeeds and the accepted asphalt is continuous without spikes, holes or double surfaces, **if the source arrangement is valid**.
- [ ] Construct several diagonal/nearby crossings at varying angles and verify predictable behavior.
- [ ] Verify M2.1 `segment-3` wide Upgrade still succeeds.
- [ ] Verify invalid constructions are atomically rejected with clearly persistent diagnostics.
- [ ] Check `window.__TRAFFITECT_TEST__.getSnapshot()` and capture a screenshot if behavior differs.

Don't mark M2.2 fully accepted from unit tests alone.

## 6. Safety, verification and report

Work only in `D:\projects\traffitect-clipper2`. The legacy worktree is read-only. `git fetch origin` may be used to read this task at `origin/experiment/clipper2:docs/tasks/clipper2-m2-2-crossing-triangulation-regression.md`. Do not pull, merge, reset, clean, stash, change branches, commit or push. Do not start M3. No Playwright/full E2E.

Run targeted Vitest plus related geometry/editor regressions, `npm run typecheck`, `npm run lint`, `npm run build`, Prettier on changed files and `git diff --check`. Update the latest local roadmap with proven results, preserving accepted M2.1, deferred history, and other earlier notes.

Report in Russian: exact reproduction, proven root cause, actual geometry/triangle evidence, fixes, before/after measurements, tests, affected files, acceptance status, remaining limitations and next steps. Print the **complete** Russian report and copy the identical report using PowerShell `Set-Clipboard`. Verify full `Get-Clipboard -Raw` round-trip including Cyrillic, and state copy success or exact failure.
