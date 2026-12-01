# Branch 020 Final Acceptance

## Status

Branch 020 is not accepted.
The signal configuration and placement defects in
[`traffic-signal-defects-020-6.md`](./traffic-signal-defects-020-6.md) remain
partially unresolved.
Browser acceptance, physical-device review, and representative performance
measurements remain outstanding.
The broader contextual editing work is deferred and is not included here.

## Signal timing

An existing running simulation advances signal clocks with no active vehicles.
The clock freezes when paused and resumes from its previous state.
The scene creates a simulation only when traffic starts or vehicles are spawned.
Signals therefore do not cycle before a simulation exists.
This remains a lifecycle limitation requiring further acceptance work.

## Automatic phases

The symmetric two-lane crossing uses six protected phases and a 132-second
cycle, as recorded in [the signal audit](./traffic-signal-audit.md).
Opposing straight movements share green.
The recorded opposing left trajectories have overlapping sampled vehicle
bodies, so their conflict must not be removed without further evidence.
The complete conflict graph and phase optimality are not certified.

## Browser and regression acceptance

A dedicated development server was started on port 19357 with strict port
selection.
The cached Playwright installation imported a two-lane crossing through the
JSON interface and started automatic traffic.
After ten seconds the traffic panel showed four active vehicles.
A screenshot is available in the session temporary directory as
`traffic-0205-browser.png`.
This does not verify signal operation or complete the requested browser
scenarios.
Three-cycle observation, throughput, collisions, queues, all controller
lifecycle actions, and mobile interaction remain unverified.
Physical-device and representative performance acceptance remain outstanding.

## Scope and limitations

The internal manual phase editor remains hidden.
The game uses protected-only fixed-time signals and does not claim regulatory
compliance.
The deferred generalized contextual editing work is not completed by this
milestone.
