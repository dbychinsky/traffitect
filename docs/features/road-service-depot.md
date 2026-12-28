# Road Service Depot

The depot is the base of the future road service.
It is a separate object on the map, not a part of a road.
It has a one-storey building, a paved lot of about 42 by 27 metres, five parking
spaces, an entrance, and an exit.
A new depot comes with a parked [fleet](#fleet).

## Placing and Removing

1. Open "Service" (key `6`) and point beside a road.
   The front of the depot turns to the nearest road, and the lot moves off the
   pavement and the sidewalk.
2. Rotate it in steps of 15 degrees with `R`, `Shift+R`, or the settings above
   the dock.
   "Face road" clears the rotation.
3. Click to place it, or press "Place depot" on a touch screen.

A green preview can be placed; a red one shows the reason.
A place is rejected when the lot leaves the build area, overlaps a road or
another depot, when a driveway does not reach a road within about 17 metres, or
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
`depotId` of its owner, a `parkingSpaceId`, and the `state`, which is always
`parked`.
The fleet belongs to the depot: Undo, Redo, removal, and map files treat them
together.

## Service Vehicle Models

`src/scene/roadService/vehicles/` contains static models of a service car, a dump
truck, a road roller, a line-marking truck, and an aerial platform.
They use the scale of ordinary vehicles and fit one lane.

- `<ServiceVehicleModel kind="dump-truck" position={…} headingRadians={…} />`
  renders one vehicle.
- `getServiceVehicleGeometry(kind)` and `serviceVehicleMaterial` provide the
  shared resources for an `InstancedMesh`.

Each model is one draw call with vertex colours.
The front faces positive x, and the origin is on the road surface.

## Limitations

- Service vehicles do not move, and the player cannot buy, sell, or replace them.
  There are no tasks, camps, costs, or upgrades.
- The depot does not change the lane graph or the traffic, and vehicles do not
  use its driveways.
- Road construction rules are unchanged: a new road can cross a placed depot.
- A depot whose road is removed stays on the map without driveways.
- The entrance is on the left when looking from the depot to the road, which
  suits right-hand traffic on the near side.
  One-way roads in the other direction do not swap the gates.
- Crosswalks, signs, and markings near a driveway are not checked.
