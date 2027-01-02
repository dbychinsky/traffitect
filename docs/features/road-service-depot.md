# Road Service Depot

The depot is the base of the future road service.
It is a separate object on the map, not a part of a road.
It has a one-storey building with a two-bay workshop and an office, a paved lot of
about 42 by 27 metres, five parking spaces, an entrance, and an exit.
The planted bed, barrels, and spare cones are decoration.
A new depot comes with a parked [fleet](#fleet).

## Placing and Removing

1. Open "Service" (key `6`) and point beside a road.
   The front of the depot turns to the nearest road, and the lot moves off the
   pavement and the sidewalk.
2. Rotate it in steps of 15 degrees with `R`, `Shift+R`, or the settings above
   the dock.
   "Face road" clears the rotation.
3. Click to place it, or press "Place depot" on a touch screen.

A mint preview can be placed; a red one shows the reason.
A place is rejected when the lot leaves the build area, overlaps a road,
another depot, or a work zone, when a driveway does not reach a road within about 17 metres, or
when a driveway is too close to an intersection.

"Remove" → "Remove depot" removes the highlighted depot.
Undo and Redo cover depots and roads in one history.
[Map files](./map-files.md) contain the depots.

## Data Model

`src/roadService/` is independent of React, Three.js, and the editor state.

- `RoadServiceDepot` stores an id, the centre of the lot, the rotation, and the
  vehicles.
- `getDepotParkingSpaces` returns five spaces with an id, a centre, and the
  heading of a vehicle that is ready to leave.
- `resolveDepotDriveways` connects both gates with the road in front of them.
  Each driveway names the road segment and the position along it, which is where
  a future route can enter the lane graph.

The road access is calculated from the current roads and is not stored.
It therefore stays correct when a road is split, removed, or restored.

## Fleet

Every new depot has one service car, dump truck, road roller, line-marking truck,
and aerial platform.
They stand in the parking spaces and face the gates.

Each `ServiceVehicle` has an `id` that is unique on the map, a `kind`, the
`depotId` of its owner, a `parkingSpaceId`, and the `state`: `parked` or
`working`.
A working vehicle also stores its `workZone`, and its parking space stays
reserved.
The fleet belongs to the depot: Undo, Redo, removal, and map files treat them
together.

## Work Zones

A work zone shows where the road service works.
The service car moves there instantly, so traffic jams never delay the work.

1. Open "Service" → "Work zone".
   A frame marks the depot that sends its car.
   Choose another one with the arrows or by clicking its lot.
2. Point beside a road or an intersection.
   The zone lies along the nearest road, directly behind the sidewalk.
3. Click, or press "Set up work zone" on a touch screen.
   The car leaves its parking space and stands between ten cones.
   It is busy, so its depot cannot open another zone.
4. Press "Finish work".
   The zone disappears and the car is back in its parking space.
   Click a zone to select its depot.

A place is rejected when no road is near, or when the zone leaves the build area
or overlaps a road, a depot with its driveways, or another zone.
The zone never covers a lane or a sidewalk and does not affect traffic.
Undo, Redo, and map files include it, and it disappears with its depot.

`workZone.ts` changes the state of the vehicles, and `workZonePlacement.ts`
checks the place.
Depots and work zones share `mapPose.ts` and `roadsidePlacement.ts`.

## Work Zone Object Models

`src/scene/roadService/workZone/` contains a traffic cone, a striped barricade, a
portable US road work sign, and a flashing orange beacon.

- `<WorkZoneObjectModel kind="road-work-sign" position={…} headingRadians={…} />`
  renders one object.
  The kinds are `traffic-cone`, `striped-barricade`, `road-work-sign`, and
  `warning-beacon`; `isFlashing={false}` switches the beacon off.
- `getWorkZoneObjectGeometry(kind)` provides the shared geometry for
  `miniatureMaterial` and an `InstancedMesh`.

The front faces positive x, and the origin is on the ground.
A work zone uses only the cones so far.

## Service Vehicle Models

`src/scene/roadService/vehicles/` contains static models of a service car, a dump
truck, a road roller, a line-marking truck, and an aerial platform.
They use the scale of ordinary vehicles and fit one lane.
All except the road roller are built on the bodies of ordinary vehicles.

- `<ServiceVehicleModel kind="dump-truck" position={…} headingRadians={…} />`
  renders one complete vehicle, for example in a preview.
- `getServiceVehicleModel(kind)` provides the vehicle with its
  [levels of detail](../architecture/level-of-detail.md) for `<LodObjects>`.
  Placed depots use it.
  [Visual Style](../game-design/visual-style.md) describes how to build a new one.
  The front faces positive x, and the origin is on the road surface.

## Limitations

- Service vehicles do not drive on roads, and the player cannot buy, sell, or
  replace them.
- Only the service car can work, one zone for each depot.
  A zone has no road works, lane closures, timers, or costs.
- The depot does not change the lane graph or the traffic, and vehicles do not
  use its driveways.
- Road construction rules are unchanged: a new road can cross a placed depot or
  work zone.
- A depot whose road is removed stays on the map without driveways.
- The entrance is on the left when looking from the depot to the road, which
  suits right-hand traffic on the near side.
  One-way roads in the other direction do not swap the gates.
- Crosswalks, signs, and markings near a driveway are not checked.
