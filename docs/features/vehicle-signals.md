# Vehicle Signals

Vehicles show their lights and signals: turn signals, brake lights, and head and
tail lights.
This document describes the signal core and the current signals.

## Status

Implemented:

- Turn signals for left and right turns, also for vehicles that turn off the
  road to a site or join it from one.
- Brake lights.
- Headlight flash of a vehicle that lets a long-waiting vehicle go first.
- Red and white beacons of an ambulance and red and blue beacons of a patrol car
  with a call, see
  [Emergency Vehicles](emergency-vehicles.md).
- Head and tail light state.
  Both are on for every active vehicle.

Not implemented:

- Hazard lights in traffic.
  The state and the rendering exist, but no rule switches them on.
- Day and night lighting.
  Headlights do not change with the time of day.
- Reverse lights, horns, sirens, and sound.
- Signals for autonomous lane changes.
  Lane-change indicators are currently used only by the isolated experimental
  lane-change simulation.

## Structure

The signals follow the separation between simulation and rendering.

- `src/traffic/vehicles/signals/vehicleSignals.ts` holds the signal state of a
  vehicle (`VehicleSignalState`) and the flash timing.
  It has no React or Three.js dependency.
- `src/traffic/vehicles/signals/turnSignalPlanner.ts` decides when a turn signal
  runs.
- `VehicleSimulation.getVehicleSignals()` returns the signals of every active
  vehicle by vehicle ID.
  It reads the route, the position, and the speed.
  The renderer reads this state each frame and does not decide anything.
- `src/scene/vehicles/models/vehicleSignalLamps.ts` creates the lamp meshes of a
  vehicle model and switches them.
  It reads the state and the time.

A new signal adds a field to `VehicleSignalState`, a rule in the simulation, and
a lamp in the model.
The renderer and the simulation stay separate.

## Turn signals

The signal belongs to the next left or right movement of the vehicle route.

1. It starts ahead of the turn, when the distance to the junction is at most 2.5
   s of free driving at the current speed, and at least 2.5 units.
2. It keeps running on the connection through the junction.
3. It keeps running after the connection, while the tail of the vehicle is still
   inside the junction exit area.
   Then it stops.

A straight movement never signals.
The signal side is the side of the turn.

### Entering and leaving a site

Parking lots, driveways, and other sites are not part of the lane graph, so
`src/traffic/parking/siteSignals.ts` sets these signals.

- A vehicle that turns off the road signals the side of the place from 3 units
  before the turn until it is 1.8 units away from the lane.
- A vehicle that leaves signals toward the direction in which it joins the road,
  while it waits at the exit of a lot and until it is in its lane.
- A patrol car that pulls out of its post signals left.

`TownTraffic` and `EmergencyDispatch` add the side to the displayed vehicle, and
the renderer shows it instead of the route signal.

## Experimental lane-change signals

An explicit lane-change request activates the indicator for 0.5 simulated
seconds before lateral movement begins.
The vehicle continues along its current route during this lead time.
The requested direction takes precedence over a route turn signal until the
maneuver is canceled or completed.
Canceling during the lead time restores the route-derived signal.

All vehicles flash in step, at 1.5 Hz.
The lamps are lit during the first half of each period.
Both front and both rear lamps of the signaled side flash together.

## Brake lights

The brake lights are on when the vehicle stands still, or when its speed drops
between two simulation steps.

## Headlight flash

A vehicle with priority that gives way to a long-waiting vehicle flashes its
headlights for 1.2 s, as soon as it starts to give way.
See "Courtesy for a long-waiting vehicle" in
[Junction Right of Way](junction-right-of-way.md).
The junction coordinator reports the vehicles that give way.
The simulation keeps the remaining flash time of each vehicle.

Two bright lamps over the headlights blink at 3 Hz, faster than a turn signal.
They are lit during the first half of each period.

## Beacons

The red lights on the two sides alternate with double flashes, and the white
light in the middle has its own rhythm.
A soft glow keeps them visible from above and at every detail level.

## Limitations

- A detour changes the route, so the turn signal follows the new route from that
  moment on.
- The flash time comes from the render clock.
  It is not part of the deterministic simulation state, so replays do not depend
  on it.
- The simulation builds the signal map each frame for all active vehicles.
  This was not measured at the target of 500 vehicles.
