# Traffic Analytics

The simulation collects traffic statistics in Sandbox and in scenarios such as
North Village.
The [Traffic statistics window](#user-interface) shows the network statistics,
and the [traffic flow overlay](#traffic-flow-overlay) shows the efficiency of each
road direction and intersection on the map.
In the overlay, the player can select a road or intersection to see
[its own statistics](#road-and-intersection-statistics).
Code reads all statistics through `VehicleSimulation.getTrafficStatistics()` and
`VehicleSimulation.getTrafficHistory()`.
Collection only observes vehicles and never influences them.

## Scopes

- **Network**: every vehicle that has spawned and has not arrived or been
  removed.
- **Road, direction, and lane**: vehicles on the lane, from entering it until they enter a
  junction connection.
  During a lane change the vehicle belongs to the source lane until the maneuver
  completes.
  A lane change within one direction is not a new entry to the direction or the
  road, so their average delay cannot be derived from the lanes.
- **Intersection**: a node that joins three or more roads.
  It includes vehicles on its connections and vehicles that will cross it and are
  within 3.5 units of its entry, the distance at which drivers start to
  coordinate.
  Vehicles on the approach also belong to their lane and road, so roads and
  intersections must not be added together.
  A longer queue counts only partly toward the intersection.

Connections at nodes that join two roads count only toward the network.

## Metrics

Each fixed step adds, for every vehicle, the step time `dt`, the travelled
distance `d`, and the free-flow time `f = min(d / v, dt)`, where `v` is the
driver's desired speed.
Sums run over all vehicles of the scope in the period.

| Metric                | Formula                                                   |
| --------------------- | --------------------------------------------------------- |
| Active vehicles       | Current number of vehicles in the scope                   |
| Average speed         | `sum(d) / sum(dt)`, the space-mean speed                  |
| Efficiency            | `sum(f) / sum(dt)`, from 0 to 1                           |
| Average delay         | `(sum(dt) - sum(f)) / (vehicles at start + entries)`      |
| Throughput per minute | `departures * 60 / period seconds`                        |
| Congested vehicles    | Current number of congested vehicles                      |
| Completed trips       | Arrivals at the destination since the last reset          |
| Average trip time     | Mean of arrival time minus spawn time for completed trips |
| Average trip delay    | Mean of trip time minus its free-flow time                |

- A vehicle is congested after five consecutive seconds at 30 percent of its
  desired speed or less.
  The Highway Capacity Manual uses the same fraction for the lowest level of
  service of an urban street.
  The five seconds exclude brief stops; a longer wait at a red light counts.
- A lane or road departure is a vehicle that enters a junction connection or ends
  its trip there.
  Changing lanes is not a departure.
  An intersection departure is a vehicle that leaves its connection.
  A network departure is a completed trip.
- Delay includes waiting, following slower vehicles, and accelerating.
- Average speed, efficiency, and delay are `null` when no vehicle was present.
- Speeds use scene units per second.

Current averages and throughput cover the finished intervals of the last 60
simulated seconds plus the running interval.
`windowSeconds` reports the actual length.
Trip metrics cover all trips since the last reset.

## History

The history keeps the latest 120 intervals of five simulated seconds, or ten
minutes.
Each sample stores totals instead of averages, so charts can combine samples into
longer periods with `combineTrafficTotals` and derive metrics with
`calculateTrafficMetrics`.
Elements without vehicles during an interval are omitted.

## Lifecycle

- Time is simulated time.
  A paused simulation records nothing.
  The simulation clock also stands still while the network has neither vehicles
  nor traffic signals.
- Restarting a scenario or resetting traffic clears all statistics.
- A road edit keeps network totals, trips, and history.
  Data of removed roads, lanes, and intersections is dropped, because a later
  road can reuse an identifier.
  Splitting a road creates new roads with empty statistics.
- A vehicle that waits because of a prohibited movement stays active and
  accumulates delay.
- A vehicle that a road edit sends to another road end completes its trip there.
  Scenario goals do not count that trip, unless the road end belongs to the
  assigned location.
- A vehicle that is removed without arriving, for example with its road, is not
  a completed trip.
- Statistics are not saved to map files.

## User Interface

The Traffic statistics window is available in Sandbox and in scenarios.
Open it with the "Flow" button in the simulation bar, or in the status bar on a
small screen.
It can be moved and collapsed like the other windows.

It shows the network metrics of the table above, except the average trip delay,
and a line chart of the efficiency of each history interval in the last ten
simulated minutes.
Pointing at the chart, or focusing it and pressing the arrow keys, shows single
values.
A visually hidden table offers the same values to screen readers.

- An em dash means that a metric has no value yet.
- An interval without vehicles leaves a gap in the line.
- While the simulation is paused, the values stay and the window says so.
- After a restart or reset, the window returns to its empty state.
- After a road edit, trips and the chart continue.

The interface does not calculate statistics.
`TrafficStatisticsPublisher` copies them from the frame loop to
`trafficStatisticsStore` at most once per second, and only when the simulation
clock moved, the network was edited, or traffic was reset.
React therefore does not render per frame, and a paused simulation causes no
updates.

## Traffic Flow Overlay

The layers button beside "Flow" tints the roads by their flow efficiency in
Sandbox and in scenarios.
It is off by default and is not saved.
A compact legend explains the colours:

| Efficiency      | Colour       |
| --------------- | ------------ |
| 80 to 100%      | Green        |
| 60 to below 80% | Yellow-green |
| 40 to below 60% | Yellow       |
| 20 to below 40% | Orange       |
| 0 to below 20%  | Red          |
| No vehicles     | Grey         |

![North Village with the overlay](screenshots/traffic-flow-overlay-north-village.png)

Each travel direction has its own colour, also on asymmetric and curved roads.
A one-way road has one colour.
An intersection has one colour for all vehicles on it and on its approaches.

![Opposite directions and intersections with different flow](screenshots/traffic-flow-overlay-directions.png)

- The colour of a direction uses the efficiency formula above for all its lanes
  together.
- The colours use the same recent window as "Flow", including the running
  interval, and update with it once per second.
  With few vehicles in the window, a colour can therefore change quickly.
- A new or split road is grey until a vehicle drives on it.
- A bend that joins two roads and a rounded road end have no statistics.
  They continue the colours of their roads; in a bend, these meet in the middle.
- The tint is drawn after the asphalt and before the markings on it.
  Markings, vehicles, signs, and signals stay on top, and the overlay ignores
  pointer events, so every editor tool works while it is on.
- New statistics only replace the colours.
  The overlay builds its geometry when it is switched on or the network changes.
- On a small screen, the legend is hidden while a window is open.

## Road and Intersection Statistics

While the overlay is on and no editor tool or category is active, a click or tap
on a road or intersection selects it, and a window shows its statistics.
The map outlines the selection and the object under the pointer.
An intersection selected in the Junctions category also opens the window on
desktop.

![Statistics of one road direction](screenshots/object-statistics-road.png)

- The window shows efficiency, active and congested vehicles, average speed,
  average delay, throughput, and the efficiency history of the last ten simulated
  minutes.
- For a road, a list compares the whole road, each direction, and each lane.
  Selecting an entry shows its values and history and outlines that part on the
  map.
  Lanes count from the outer edge; a direction with one lane has no lane entry.
- Direction names treat the top of the initial map view as north.
  A curved road uses the line between its ends.
- An intersection includes the vehicles on its approaches, as described in
  [Scopes](#scopes).
- A click on empty ground, Escape, the close button, or switching the overlay off
  ends the selection.
- The selection is also cleared when the road or intersection leaves the network
  through demolition, a split, Undo or Redo, an import, or a mode change.
  An intersection that keeps fewer than three roads has no statistics.
- Without the overlay, a click on the map without a tool still starts a road.
  With it, choose a road tool or press R first.
- On a small screen, the window replaces the map controls and the legend and
  leaves the lower part of the map free in portrait orientation.
- A paused simulation keeps its values, and another object can be selected.

The window reads the snapshot of `trafficStatisticsStore`; it derives the history
of an element with `calculateElementEfficiency` and adds no formulas.

## Performance

In a local Node.js measurement on the development machine, recording 500 vehicles
took about 0.09 ms per fixed step, and one statistics query on the North Village
network took about 0.06 ms.
A complete North Village step with 23 vehicles took 0.33 ms with collection and
0.30 ms without it.
These figures are not a target-device benchmark.
