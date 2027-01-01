import { offsetRoadPath } from '#/roads/markings/roadMarkingPathGeometry';
import { isTurnLaneRoadProfile, type RoadPoint } from '#/roads/model';
import { calculateUnitDirection } from '#/roads/roadNetworkPrimitives';
import type { LaneGraph, PhysicalLane } from '#/traffic/lanes/laneGraph';

/** A smaller sideways movement needs no guide line. */
const MINIMUM_SHIFT: number = 0.1;
/** Cosine of the largest angle between two roads that continue each other. */
const MINIMUM_ALIGNMENT: number = 0.98;

/** Describes a line that leads through traffic across a junction. */
export interface ThroughLaneGuide {
    readonly id: string;
    readonly nodeId: string;
    readonly points: readonly RoadPoint[];
}

/**
 * Finds the through lanes that move sideways inside a junction, because only
 * one of its opposite approaches has room for a left-turn lane. A line on their
 * left side leads the drivers to the lane behind the junction.
 */
export function findThroughLaneGuides(
    graph: LaneGraph,
    isJunction: (nodeId: string) => boolean,
): readonly ThroughLaneGuide[] {
    const lanes: ReadonlyMap<string, PhysicalLane> = new Map(
        graph.lanes.map((lane) => [lane.id, lane]),
    );
    const trajectories: ReadonlyMap<string, readonly RoadPoint[]> = new Map(
        graph.trajectories.map(({ connectionId, points }) => [
            connectionId,
            points,
        ]),
    );

    return graph.connections.flatMap(
        ({ id, movement, nodeId, sourceLaneId, targetLaneId }) => {
            const source = lanes.get(sourceLaneId);
            const target = lanes.get(targetLaneId);
            const points = trajectories.get(id);
            if (
                movement !== 'straight' ||
                source === undefined ||
                target === undefined ||
                points === undefined ||
                points.length < 2 ||
                !isJunction(nodeId) ||
                !(
                    isTurnLaneRoadProfile(source.roadProfile) ||
                    isTurnLaneRoadProfile(target.roadProfile)
                )
            ) {
                return [];
            }
            const from = calculateUnitDirection(
                source.centerline[source.centerline.length - 2],
                source.centerline[source.centerline.length - 1],
            );
            const to = calculateUnitDirection(
                target.centerline[0],
                target.centerline[1],
            );
            const start: RoadPoint = points[0];
            const end: RoadPoint = points[points.length - 1];
            const shift: number = Math.abs(
                from.x * (end.z - start.z) - from.z * (end.x - start.x),
            );

            return from.x * to.x + from.z * to.z < MINIMUM_ALIGNMENT ||
                shift < MINIMUM_SHIFT ||
                shift > source.width
                ? []
                : [
                      {
                          id,
                          nodeId,
                          points: offsetRoadPath(points, -source.width / 2),
                      },
                  ];
        },
    );
}
