# Pine Creek

Pine Creek is a small American town and the planned map of the first career
scenario.
Select "Load Pine Creek" in the game mode menu.
Restarting, returning to Sandbox, traffic demand, and goals work as in
[North Village](./north-village.md), which stays a separate map.

![Pine Creek](./screenshots/pine-creek.jpg)

The complete map is one [map file](./map-files.md):
[`pine-creek.json`](../../src/gameplay/scenarios/pine-creek.json).

## Layout

| Area                 | Contents                                                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------------------------- |
| Pine Hill            | The largest residential area, in the north-west, on Oak, Birch, Maple, and Elm streets                      |
| Hillside             | Homes in the north-east                                                                                     |
| Creekside            | Homes in the south-west, above the creek                                                                    |
| Town centre          | Shops, a supermarket, a diner, a fuel station, the town hall, a church, and a park around the main crossing |
| Mill Road industry   | Warehouses, a factory, tanks, and storage yards in the south-east                                           |
| Road service depot   | One depot with the starting fleet on the industrial road                                                    |
| Fields, woods, creek | Surroundings, partly outside the build area                                                                 |

Main Street runs from west to east and Pine Avenue from north to south.
Both continue as external connections: Route 9 west and east, Lake Road in the
north, and Valley Road in the south.
All other streets are side streets with a STOP sign where they join them.
Every road has two lanes.

## The main crossing

Main Street and Pine Avenue meet at the node `center`.
The crossing has a STOP sign on all four approaches and no traffic lights.
Almost every trip has to use it, because no other road connects the northern and
western homes with the shops and the industry.

Measured in the simulation with the default demand over five minutes for low and
high intensity and eight minutes for normal intensity.
The trips are those of the last minute.
The queue share is the part of the time after the first minute in which one
approach had at least four waiting vehicles.

| Traffic intensity          | Queue share | Longest queue | Trips through the crossing |
| -------------------------- | ----------- | ------------- | -------------------------- |
| Low                        | 0%          | 1             | 12 per minute              |
| Normal, three demand seeds | 52–87%      | 8–12          | 24–33 per minute           |
| High                       | 100%        | 12            | 28 per minute              |

Normal intensity requests 30 trips per minute, which is about the capacity of
the crossing.
In the default sequence of trips, the queue builds up in the first three minutes
and then stays.
Traffic never stopped permanently in these runs.

Removing the four STOP signs alone is not a solution: at normal intensity, the
queue share fell to 26%, and the flow stayed below the scenario goal.

### Land for a reconstruction

The land up to 3.2 units from the centre line is free for 12 units along every
approach.
A road half with a sidewalk is 0.95 wide.
An additional lane of 0.625 therefore fits on both sides together with a moved
sidewalk, and no building has to be moved.
Only paved driveways cross this land.
A test protects it, because the map file itself does not mark it.

Turn lanes of a limited length and movable sidewalks are not implemented.

## Demand

| Origin       | Destination        | Role               | Default weight |
| ------------ | ------------------ | ------------------ | -------------: |
| Pine Hill    | Mill Road industry | Primary commute    |             20 |
| Creekside    | Town centre        | Primary commute    |             14 |
| Hillside     | Mill Road industry | Primary commute    |             18 |
| Route 9 west | Mill Road industry | Primary commute    |              8 |
| Pine Hill    | Town centre        | Primary commute    |              5 |
| Valley Road  | Town centre        | Primary commute    |              8 |
| Town centre  | Pine Hill          | Limited reverse    |              6 |
| Industry     | Pine Hill          | Limited reverse    |              8 |
| Town centre  | Creekside          | Limited reverse    |              9 |
| Route 9 east | Route 9 west       | Limited background |              8 |
| Route 9 west | Route 9 east       | Limited background |              4 |
| Lake Road    | Valley Road        | Limited background |              4 |
| Valley Road  | Lake Road          | Limited background |              4 |

Trips start and end at the ends of the streets, as on every scenario map.
They have no connection to single buildings.

## Buildings and surroundings

Buildings, yards, trees, and the creek are static
[scenery](./map-files.md#scenery) of the map.
They have no effect on traffic, and roads and depots can be built through them.
`SCENERY_KINDS` marks buildings and stores the bounds of every kind, and
`getSceneryPolygon` returns the bounds on the map, so that a later construction
rule can take them into account.

`SceneryObjects` renders them as instanced meshes with
[levels of detail](../architecture/level-of-detail.md).
See [Visual Style](../game-design/visual-style.md).

## Limitations

- The player cannot place, select, move, or remove scenery.
- Economy, population, pedestrians, municipal orders, and road widening are not
  implemented.
- The town was not reviewed on a physical phone.
