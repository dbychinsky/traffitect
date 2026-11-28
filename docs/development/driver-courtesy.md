# Driver Courtesy

## Scope

Driver courtesy adds an occasional voluntary yield at small urban junctions.

It does not change routes, road geometry, lane connectivity, legal priority,
traffic sign rules, collision checks, or receiving-lane capacity.

It does not recover a congested or physically impossible road design.

## Junction eligibility

`JunctionCourtesyController` derives eligibility from the immutable `LaneGraph`.

An eligible node has three or four physical road approaches.

Each approach has at most one incoming lane and one outgoing lane.

This includes two-way two-lane roads and single-lane one-way approaches.

A node with any multiple-lane approach is ineligible.

A node with fewer than three or more than four physical approaches is
ineligible.

Signal-controlled nodes and future junctions marked with unsupported semantics
are ineligible.

The current road model has no motorway, merge, diverge, roundabout, or traffic
signal semantics.

The controller therefore accepts an explicit set of signal-controlled and
unsupported node IDs for future integration and keeps current ordinary urban
nodes eligible based on their actual lane topology.

STOP and YIELD signs do not make a small junction ineligible.

## Decision algorithm

Only the front stopped vehicle on an eligible incoming lane accumulates
continuous courtesy waiting time.

It becomes a receiving candidate after 15 simulated seconds.

The receiving movement must have receiving-lane capacity.

The coordinator then finds a specific conflicting driver that has ordinary
priority over that movement.

The yielding driver must be outside the junction, able to brake, and travelling
at no more than 10 km/h, which is 2.777... existing simulation speed units.

The candidate driver has a deterministic individual courtesy propensity around
the configured average of 20 percent.

One seeded random value is evaluated once for the discrete opportunity.

A rejected opportunity starts the junction cooldown.

The same static traffic situation therefore cannot retry every fixed step.

## Agreement lifecycle

One agreement belongs to one junction and identifies the yielding vehicle, the
receiving vehicle, receiving connection, creation time, expiry time, and state.

The states are:

- `offered`
- `accepted`
- `executing`
- `completed`
- `cancelled`
- `expired`

An offer expires after five simulated seconds when the receiving vehicle has
not entered the junction.

Once the receiving vehicle has entered, the agreement becomes `executing`.

Its expiry cannot resume a conflicting movement while the receiver clears the
junction.

Completion, cancellation, expiration, and rejection start a 15-second
junction cooldown.

Only one active agreement and one receiving vehicle are allowed per junction.

No participant can belong to another active agreement.

## Safety guarantees

Courtesy changes only one priority relation between the agreed drivers.

The yielding driver voluntarily waits.

The receiving driver still obeys mandatory STOP completion.

The receiving driver still yields to every other conflicting or occupied
movement.

Traffic signs, receiving-lane capacity, reservations, conflict zones,
collision planning, vehicle following, and committed-entry protection remain
authoritative.

An agreement does not grant entry permission.

Priority-cycle resolution remains the existing independent deterministic
mechanism.

Courtesy neither replaces it nor grants a cycle winner.

Large and multilane junctions stay on ordinary coordination regardless of
waiting duration.

## Visual signals

An accepted offer starts two headlight flashes on the yielding vehicle.

Each flash lasts 200 ms.

The dark interval is 250 ms.

The flash sequence is simulation data and continues to work without rendering.

After the assisted vehicle has safely completed its junction maneuver, it may
show two hazard-light flashes as gratitude.

Gratitude is visual only.

It waits until no directional indicator is active.

## Diagnostics

`JunctionSimulationMetrics` and `TrafficSimulationDiagnostics.courtesy`
provide:

- eligible junction count
- opportunities
- accepted offers
- rejected offers
- completed agreements
- expired or cancelled agreements
- active agreements

The counters are maintained by the junction-local controller.

They do not scan the road network every fixed step.

## Verification

The focused regression coverage includes:

- eligible two-lane T and compact four-way junctions
- an eligible one-way approach
- ineligible multilane, large, signal-controlled, and unsupported contexts
- the 15-second threshold
- deterministic acceptance and rejection
- high-speed refusal
- blocked receiving-lane refusal
- agreement expiration, completion, cooldown, reset, and no duplicate active
  agreement
- secondary-road admission
- mandatory STOP preservation
- occupied conflicting movement preservation
- headlight and gratitude signal lifecycles
- unchanged multilane junction behavior

The complete suite, static checks, formatting check, and production build are
run before manual acceptance.

## Performance and gameplay comparison

The deterministic comparison uses 400 fixed steps of 0.1 seconds with the same
vehicle IDs, routes, and courtesy seed.

The small eligible T-junction runs a stopped priority vehicle and a waiting
secondary-road vehicle.

The wide T-junction has a four-lane main approach and is therefore ineligible.

The values below are one local Vitest sample in the focused comparison test.

| Scenario          | Completed side routes | Average and maximum waiting | Admissions | Courtesy opportunities | Elapsed simulation time |
| ----------------- | --------------------: | --------------------------: | ---------: | ---------------------: | ----------------------: |
| Small T, disabled |                     0 |                      40.0 s |          0 |                      0 |               14.829 ms |
| Small T, enabled  |                     1 |                      14.9 s |          1 |                      1 |               11.857 ms |
| Wide T, disabled  |                     1 |                       0.0 s |          0 |                      0 |                4.359 ms |
| Wide T, enabled   |                     1 |                       0.0 s |          0 |                      0 |                5.768 ms |

The small scenario shows one bounded cooperation event rather than a general
congestion recovery mechanism.

The wide scenario records zero opportunities in both cases.

The timing samples vary with JavaScript execution and do not demonstrate a
performance improvement.

Courtesy is evaluated only for front vehicles already collected by the
junction coordinator.

It adds no full-network scan to the fixed-step loop.

## Known limitations

Current road semantics do not distinguish motorways, merges, diverges,
roundabouts, or active signal controllers.

Future systems must add their node IDs to the unsupported courtesy context.

Courtesy currently applies only to junction movement admission.

Lane-change courtesy and manual player commands are out of scope.

## Manual acceptance checklist

- Build an eligible small T-junction with a one-way side road.
- Hold a side-road vehicle at the junction for at least 15 simulated seconds.
- Confirm that a low-speed priority vehicle occasionally flashes twice and
  waits.
- Confirm that the receiving vehicle still waits for any occupied conflicting
  movement.
- Add a STOP sign and confirm the receiving vehicle stops before entering.
- Confirm that the receiver can show two hazard flashes only after turning.
- Repeat on a four-lane approach and confirm no courtesy signal or admission.
- Block the receiving lane and confirm no vehicle enters because of courtesy.
- Reset traffic and confirm that active agreements and metrics clear.
