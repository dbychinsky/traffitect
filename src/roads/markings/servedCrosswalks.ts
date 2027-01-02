import { getCrosswalkMarkingOverrides } from '#/roads/markings/roadMarkingConfiguration';
import type { RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import {
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';
import { calculateAngle } from '#/roads/roadNetworkPrimitives';
import { getRoadSidewalkType } from '#/roads/sidewalkTypes';

/**
 * Returns the crosswalks that lead from one sidewalk to another one.
 *
 * An automatic crossing of a road without a sidewalk is only useful when the
 * roads on both sides of it have one. Crossings that the player has placed
 * always stay.
 *
 * Only paint, signs, and paved ways to a crossing use this selection. Vehicles
 * stop at the same places for every sidewalk type.
 */
export function getServedCrosswalks(
    crosswalks: readonly RoadCrosswalk[],
    network: RoadNetwork,
): readonly RoadCrosswalk[] {
    const hasSidewalk = (segment: RoadSegment): boolean =>
        getRoadSidewalkType(segment) !== 'none';
    if (network.segments.every(hasSidewalk)) return crosswalks;

    return crosswalks.filter(({ approach, kind }) => {
        const { nodeId, segmentId } = approach;
        const road: RoadSegment | undefined = network.segments.find(
            ({ id }) => id === segmentId,
        );

        return (
            kind === 'segment' ||
            road === undefined ||
            hasSidewalk(road) ||
            getCrosswalkMarkingOverrides(network).some(
                (override) =>
                    override.mode === 'custom' &&
                    override.nodeId === nodeId &&
                    override.segmentId === segmentId,
            ) ||
            getNeighbours(network, nodeId, segmentId).every(hasSidewalk)
        );
    });
}

/** Returns the roads on both sides of one road at a junction. */
function getNeighbours(
    network: RoadNetwork,
    nodeId: string,
    segmentId: string,
): readonly RoadSegment[] {
    const roads = network.segments
        .flatMap((segment) => {
            const points = resolveRoadSegmentPoints(network, segment);
            if (
                points === null ||
                (segment.startNodeId !== nodeId && segment.endNodeId !== nodeId)
            ) {
                return [];
            }
            const [node, other] =
                segment.startNodeId === nodeId
                    ? points
                    : [points[1], points[0]];

            return [
                {
                    angle: calculateAngle(node, segment.controlPoint ?? other),
                    segment,
                },
            ];
        })
        .sort((first, second) => first.angle - second.angle);
    const index: number = roads.findIndex(
        ({ segment }) => segment.id === segmentId,
    );

    return [index - 1, index + 1].map(
        (neighbour) => roads[(neighbour + roads.length) % roads.length].segment,
    );
}
