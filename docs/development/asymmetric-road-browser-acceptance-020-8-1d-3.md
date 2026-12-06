# Asymmetric Road Browser Acceptance 020.8.1d.6

## Environment

- Branch: `develop/020-traffic-lights`
- Checkpoint starting commit: `53c5b68e1dabd03000f287c7752a8274bfbc273a`
- Application: game editor at `/`
- Browser project: Playwright `chromium-desktop`
- Viewport: 1280 x 720 CSS pixels

The configured development server uses `127.0.0.1:5187`.
The HTML report is generated in `playwright-report/`.

## Execution

The full desktop suite was run after adding the A10 traffic scenarios:

```bash
npm run test:e2e
```

Result: 20 passed, 0 failed, 0 skipped.
The six A10 scenarios construct roads in the actual editor through catalogue
controls and Canvas pointer input.
They inspect detached road and traffic snapshots using development-only
read-only diagnostics.

## Acceptance Matrix

| ID  | Result  | Browser result                                                                                                                                                                                                        |
| --- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A01 | PASS    | Constructed 1+2 and verified profile plus preview and committed pavement screenshots.                                                                                                                                 |
| A02 | PASS    | Reversed orientation, constructed 2+1 and verified the exported profile.                                                                                                                                              |
| A03 | PASS    | Constructed 2+3 and verified the exported profile.                                                                                                                                                                    |
| A04 | PASS    | Reversed orientation, constructed 3+2 and verified the exported profile.                                                                                                                                              |
| A05 | PASS    | Constructed curved three-lane and five-lane roads; verified control points, profiles, and preview/committed screenshots.                                                                                              |
| A06 | PASS    | Continued an asymmetric road; verified shared node, matching profiles, lane connections, and pavement screenshot.                                                                                                     |
| A07 | PASS    | Continued from the opposite endpoint; verified unchanged existing segment and physical lane direction continuity.                                                                                                     |
| A08 | PASS    | Constructed a mixed-profile T-junction; verified three incident road segments and effective lane connections.                                                                                                         |
| A09 | PASS    | Constructed a mixed-profile four-way; verified four incident segments, candidate/effective connections, and no junction trajectory issues or unavailable route keys.                                                  |
| A10 | PASS    | Six scenarios verified spawning, direction and progress, route completion, asymmetric curve and junction traversal, pause/resume/reset, sampled conflict occupancy, and bounded network drain after spawning stopped. |
| A11 | PASS    | Undo removed the constructed road and Redo restored it.                                                                                                                                                               |
| A12 | PASS    | Exported and imported a road network through the UI and verified an exact round trip.                                                                                                                                 |
| A13 | PASS    | Rejected an unsupported profile transition without changing the network and displayed the expected feedback.                                                                                                          |
| A14 | PASS    | Removed an asymmetric section with Undo/Redo; rejected an unsupported transition atomically and displayed feedback.                                                                                                   |
| A15 | NOT RUN | Mobile portrait construction is explicitly deferred.                                                                                                                                                                  |
| A16 | NOT RUN | Mobile landscape construction is explicitly deferred.                                                                                                                                                                 |
| A17 | PASS    | Constructed standard two-lane, four-lane, one-lane, and one-way two-lane roads.                                                                                                                                       |

The HTML report contains representative preview and committed screenshots,
traffic screenshots, detached traffic snapshots, and post-drain snapshots.
Reviewed curved-road, continuation, T-junction, and four-way screenshots show
continuous pavement without visible gaps, wedges, or deformation.
Traffic browser observations are sampled and limited to the captured camera and
viewport.

## Runtime Diagnostics and Limitations

No browser console errors or uncaught page exceptions were observed.
Vite reported the existing warning:
`THREE.Clock: This module has been deprecated. Please use THREE.Timer instead.`

A09 found no unavailable movement configuration keys, unavailable explicit
connection keys, or trajectory issues on the four-way junction.
This result verifies the constructed lane graph, not traffic traversal or
vehicle safety.

A10 sampled browser behavior passed. Existing fixed-step tests separately
verify lane and connection traversal, route completion, pavement containment,
collision avoidance, simultaneous arrivals, and conflict waiting.
Browser sampling does not prove collision safety between samples.
A15-A16 mobile construction remain unaccepted and are outside this checkpoint.
Asymmetric road markings, profile transitions, and auxiliary turn lanes remain
out of scope.

## Historical Browser Notes

An earlier manual browser run reported a temporary A03/A04 profile discrepancy.
The isolated tests verified both expected profiles.
The earlier result came from carrying a reversed orientation between manual
actions, not from a production profile reversal defect.
