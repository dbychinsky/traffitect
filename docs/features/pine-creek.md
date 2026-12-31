# Pine Creek

Pine Creek is a town beside a highway.
Its layout follows a hand-drawn plan.
Select "Load Pine Creek" in the game mode menu.
Restarting, returning to Sandbox, and the traffic demand work as described in
[Scenarios](./scenarios.md).
The map has no goals and is played freely.

![Pine Creek](./screenshots/pine-creek.jpg)

The complete map is one [map file](./map-files.md):
[`pine-creek.json`](../../src/gameplay/scenarios/pine-creek.json).

## Roads

- The [highway](./highways-and-speed-limits.md) in the west consists of two
  carriageways with two lanes each.
  The western road runs south, and the eastern road runs north.
  Both reach the border of the build area.
- Main Street leads from the highway through the town centre to the east.
- Central Avenue crosses the whole town from north to south.
- All streets have one lane in each direction.
- The speed limits are 45 mph on the highway, 35 mph on Main Street, 30 mph on
  Central Avenue, and 25 mph on all other streets.
  The highway is below its default of 55 mph because Main Street crosses it at
  grade.
- Dead ends with homes finish in a [turning circle](#turning-circles).
- Two short access roads leave Main Street. One leads to the parking of the city
  hall; the other one, beside the shopping center, is not used by visitors.
  The parkings of the shopping center and of the supermarket have their entrances
  on Central Avenue.
- Main Street between the highway and Maple Street, and Central Avenue between
  Park Street and Oak Street, have free land for a later widening to two lanes in
  each direction.
  Only driveways, forecourts, and paths stand on it.

The main crossing of Main Street and Central Avenue has traffic lights.
At every other junction, one street has priority and the others have STOP signs.

### Turning circles

A turning circle is one paved area without an island, lane markings, or signs.
In the road network it is a ring of short one-way segments with
`isTurningCircle`, so vehicles use it like every other road and drive around it
counterclockwise.
When a player removes a part of the ring, the rest is an ordinary curved road.
There is no tool to build a turning circle yet.

## Buildings

| Place                    | Buildings                                                           |
| ------------------------ | ------------------------------------------------------------------- |
| Main crossing            | City hall, two-storey shopping center, fire station, medical center |
| Main Street, Park Street | 19 shops, the police station, and the water tower                   |
| North of the city hall   | Park                                                                |
| South of the centre      | School with a sports field, and a supermarket with parking          |
| All other streets        | 150 homes                                                           |

Every home has a driveway for one or two cars and a garden path.
Shops have a forecourt with three parking spaces.
The other buildings have a path or a paved exit to their street.
The medical center shares one parking: 13 spaces for visitors, four of
them marked for people with disabilities, and two red spaces for ambulances.
The area in front of its entrance has yellow stripes, and nobody parks there.
A lane leads from the parking under the canopy of the building and back to Main
Street.
The two ambulances and the four patrol cars drive to calls, see
[Emergency Vehicles](emergency-vehicles.md).
Beside the low wing, patients have a small paved park with benches and flower
beds.
Birches, maples in autumn colours, other deciduous trees, and pines grow around
the two parks.
[Generated greenery](./adaptive-landscaping.md) fills the blocks and lines the
streets.
Garden paths, forecourts, and park paths are the same concrete as the footpaths.
The buildings are static [scenery](./map-files.md#scenery).

## Traffic

Cars belong to the town and do not appear at the ends of its streets:

- Every space of a driveway owns one car.
  The car is parked there at the start and always returns to it.
- Residents drive to the shops and the parking lots, or leave on the highway.
  They return after a visit of 25 to 90 seconds.
- Visitors enter the map only on the highway, park at a shop, and leave again.
- The highway also carries through traffic in both directions.
  About 40% of these vehicles are trucks and buses.

[Town traffic](./scenarios.md#town-traffic) describes the rules.

## Limitations

- At most 197 vehicles drive at the same time, one for each car of the homes.
- The streets become crowded.
  In simulated runs of five to twelve minutes at normal and high intensity, 100 to
  170 vehicles were driving and the flow fell to about 30% to 40%, without a
  deadlock.
  Wider roads and more traffic lights are left to the player.
- A driver who cannot reach the near side of the road without a long detour
  crosses the opposite lane.
- The fire station, the school, and the park have no trips.
- Buses and trucks drive only on the highway.
- The highway junctions are at grade, with STOP signs on Main Street.
- Detailed models of the public buildings and shops do not exist yet.
