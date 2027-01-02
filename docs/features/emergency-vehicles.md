# Emergency Vehicles

The two ambulances of a medical center and the four patrol cars of a police
station drive to calls and return to their spaces.
Each service gets its own calls from the same rules.
Two patrol cars also drive around the town all the time.
The three trucks of the fire station have beacons, but they stay parked.

## Status

Implemented:

- Calls from random addresses.
  Every building with a street has one, except medical centers, technical
  structures, and the base of the vehicle.
  The first call arrives after 6 seconds for ambulances and after 14 seconds for
  the police, and the next ones after pauses of 10 to 25 seconds.
  Each call takes one vehicle, so the number of vehicles that are out depends on
  how long a call lasts.
  Calls arrive only while automatic traffic is running.
- Police [patrols](#patrols).
- Flashing beacons on the way to the call and at the scene, and ordinary driving
  without beacons on the way back.
- After about 20% of the calls, the ambulance brings a patient: it returns with
  beacons and priority and unloads the patient at the doors under the canopy.
- Other drivers make room, and the ambulance can use the oncoming lane.
- Turn signals, also on the way off the road and onto it, brake lights, and the
  headlight flash, as for other vehicles.

Not implemented:

- Siren sound.
- Calls and routes for the [fire trucks](#fire-station).
- Speed checks and pursuits.
- Accidents, visible patients, and trips to a filling station.
  The vehicle only stands at the address for 7 seconds.

## Police station

- Two black SUVs and two black sedans with white doors stand beside the
  building.
  They have a push bumper and a light bar with a red and a blue side.
- The L-shaped building encloses the parking.
  It shows the name of the town, `TOWN_NAME` in `src/scenery/townName.ts`, and a
  small police emblem on the band above the entrance.
  Visitors use the main entrance at the street or the side entrance at the
  parking.
- The parking has 4 spaces for patrol cars, 2 for people with disabilities, 7 for
  other visitors, and one red space where an ambulance stops.
- Patrol cars leave by the same entrance as visitors.

## Fire station

- The station of New Town has three trucks of two types.
  Two fire engines stand in the bays, and a ladder truck stands in the marked
  space on the yard, beside the way to the gates.
  All of them look to the street.
- The fire engine has a pump panel, roller shutters, a hose bed, and a water
  cannon.
  The ladder truck has a ladder in two sections with a platform at its tip.
- Both have red beacons on the cab and at the rear corners, and white lights.
  The [asset gallery](./asset-gallery.md) shows them flashing.
  In the game they are off, because beacons flash only on a call.
- The trucks get no calls, have no routes, and never leave their spaces.

The rules below are the same for ambulances and patrol cars.
At the fire station, both services can use the red emergency space.
It is the second space from the station, and a vehicle backs out of it on a
shorter way than in other lots, so it stays clear of the porch.
Their approach and departure use waypoints beyond the entrance islands.
These waypoints are specific to the station layout, not general obstacle avoidance.

## A call

1. The ambulance leaves its space when its way over the site is free.
2. It drives to the call with beacons.
3. It stands at the right edge of the road, on the side of the street of the
   building.
   When no road leads to that side directly, it passes the building, turns around
   before it, and drives back to it.
   A call for which this is impossible is not accepted.
4. It returns by the cheapest route.
   When the street has no way back, it turns around on the road in three moves.
5. It parks in its own space.
   With a patient, it first stands at the doors for 8 seconds, backs into the
   aisle, and drives to its space from there.

The calls come from a seeded random sequence, so the same traffic gives the same
result.

## Patrols

- Two patrol cars drive around the town all the time, without beacons and
  priority.
  The first one leaves after 3 seconds, and the second one 12 seconds later.
  They leave only while automatic traffic is running.
- A patrol car drives from one dead end of a street to another and turns around
  there in three moves.
  It does not use the highway to get to a point, unless that way is cheaper.
- A dead end with a parking entrance beside it is left out, so the turn does not
  block the entrance.
  A map with fewer than two other dead ends has no patrols.
- A patrol car makes room for an ambulance like every other driver.
- It takes no calls. The other two patrol cars serve the calls.
- When the roads are edited so that no way leads on, the car is back in its space
  and starts again.

## Rules for driving with beacons

- Drivers within 7 units ahead, in both directions, move to the right edge and
  slow down.
  They return to their lane after the ambulance has passed.
- A standing car moves aside slowly when the ambulance has been blocked for more
  than a second.
- When the lane stays blocked, the ambulance passes beside it, partly or fully in
  the oncoming lane.
  It chooses the smallest offset that is free of other vehicles.
- When it meets an oncoming vehicle there and neither can steer around the other,
  it moves slowly sideways back into its own lane as soon as the lane is free.
- It passes a red light or a STOP sign with reduced speed.
  A junction in front of it is kept free of other vehicles.
- It also watches the vehicles that turn off the road or onto it, and stops for
  one that crosses its lane.
- When it still cannot move for 6 seconds, the other vehicles may drive for a
  moment, so that the queue can dissolve.

## Joining and leaving the road

- With beacons, the ambulance does not wait for a gap at its exit.
  About 4 seconds before it arrives there, the drivers on the lanes in its way
  stop in front of the exit.
  Drivers who can no longer stop go on first.
- It then turns onto the road without a stop.
- When vehicles queue across the exit, the ambulance stops holding traffic back
  for 8 of every 20 seconds, so that the queue can dissolve.
- When it turns off the road across the oncoming lane, the oncoming drivers stop
  as well.
- Without a patient, the ambulance drives back like every other driver and gives
  way.

## Rules at the scene

- The ambulance drives to the main entrance.
  At a police station and at a fire station site, it stands in the red space, so
  it blocks no traffic.
  A small fire station has the stop on the wide apron before its gates.
- At any other building, it stands on the street in front of the door, at the
  right edge of its lane.
  It stops up to 1.5 units beside the door when another entrance is in the way.
  Drivers behind it slow down, signal left, and drive past it.
  Oncoming drivers keep to the right, so both directions can pass at once.
- A driver waits behind the scene only while the way past it is not free, or
  while the ambulance wants to leave.
- Before the ambulance turns around, the drivers who can still stop wait outside
  the area of the turn, and the closer ones leave it.
  The turn starts when the area is free.
- When a vehicle still blocks the turn, the ambulance backs to its place at the
  edge and starts again later.

## Sharing a site

These rules apply to every vehicle that parks: ambulances, visitors, customers,
and residents.

- Parking lots have one lane into the site and one out of it.
- Before a vehicle starts to move beside the road, its whole path is compared in
  time with all other vehicles beside the road and with the traffic that it
  crosses.
- When the way is not free, an arriving vehicle stops on the road before the
  entrance, a leaving one waits at the stop line, and a parked one stays in its
  space.
- A parked vehicle lets the waiting ones go first.

## Structure

- `src/scenery/addresses.ts` finds the addresses of a map.
- `src/traffic/parking/siteTraffic.ts` compares the paths beside the road.
- `src/traffic/emergency/emergencyDispatch.ts` creates the calls of each service
  and moves the vehicles on their sites.
- `src/traffic/emergency/emergencyTraffic.ts` holds the driving rules and runs
  inside the fixed step of `VehicleSimulation`.
- `src/traffic/emergency/emergencyDrive.ts` holds the state of one call.
- `src/traffic/emergency/patrolPoints.ts` finds the places at which a patrol turns
  around.
- `src/traffic/parking/siteSignals.ts` sets the turn signals beside the road.
- `src/traffic/emergency/lateralPosition.ts` moves a vehicle beside the centre of
  its lane.
- `src/scenery/emergencyVehicles.ts` finds the vehicles, their spaces, and the
  exit of each site.
- `src/scenery/policeStationLayout.ts` holds the spaces of the police station.
- `src/scenery/fireStationLayout.ts` holds the layout of the fire station
  site.
- `src/scene/vehicles/models/policeCarModel.ts` draws the patrol cars.
- `src/scene/vehicles/models/fireTruckModel.ts` draws the fire trucks.
  `firePumperEquipment.ts` and `fireLadderEquipment.ts` beside it add the parts
  that differ.

## Limitations

- A base does not serve an address closer than 6 units by road.
- On a road with a single lane, drivers cannot pass a standing ambulance and wait
  behind it.
- In dense queues in both directions, the ambulance can wait for some seconds.
