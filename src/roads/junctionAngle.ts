import type { RoadNodeId, RoadPoint, RoadSegmentId } from '#/roads/model';
import type { RoadNetwork, RoadNode, RoadSegment } from '#/roads/network';
import {
    calculateAngle,
    isSamePoint,
    normalizeAngle,
} from '#/roads/roadNetworkPrimitives';

/**
 * Smallest angle between two roads at a junction, in radians.
 *
 * Vehicles on roads that meet at a sharper angle block each other or overlap.
 */
export const MINIMUM_JUNCTION_ANGLE_RADIANS: number = Math.PI / 9;
/** Accepts the exact minimum despite rounded road coordinates. */
const ANGLE_TOLERANCE_RADIANS: number = 1e-4;

/**
 * Returns junctions where a checked segment meets another road too sharply.
 *
 * Pairs of unchecked segments are ignored, so existing roads stay editable.
 */
export function findAcuteJunctionNodeIds(
    network: RoadNetwork,
    checkedSegmentIds: ReadonlySet<RoadSegmentId>,
): readonly RoadNodeId[] {
    const nodesById: ReadonlyMap<RoadNodeId, RoadNode> = new Map(
        network.nodes.map((node) => [node.id, node]),
    );
    const checkedNodeIds: Set<RoadNodeId> = new Set();
    for (const segment of network.segments) {
        if (checkedSegmentIds.has(segment.id)) {
            checkedNodeIds.add(segment.startNodeId);
            checkedNodeIds.add(segment.endNodeId);
        }
    }

    return [...checkedNodeIds].filter((nodeId) => {
        const headings = network.segments.flatMap((segment) =>
            getSegmentHeadings(segment, nodeId, nodesById).map((angle) => ({
                angle,
                isChecked: checkedSegmentIds.has(segment.id),
            })),
        );

        return headings.some((first, index) =>
            headings
                .slice(index + 1)
                .some(
                    (second) =>
                        (first.isChecked || second.isChecked) &&
                        Math.abs(normalizeAngle(first.angle - second.angle)) <
                            MINIMUM_JUNCTION_ANGLE_RADIANS -
                                ANGLE_TOLERANCE_RADIANS,
                ),
        );
    });
}

/**
 * Returns the directions in which a segment leaves a node.
 */
function getSegmentHeadings(
    segment: RoadSegment,
    nodeId: RoadNodeId,
    nodesById: ReadonlyMap<RoadNodeId, RoadNode>,
): readonly number[] {
    const start: RoadPoint | undefined = nodesById.get(
        segment.startNodeId,
    )?.point;
    const end: RoadPoint | undefined = nodesById.get(segment.endNodeId)?.point;
    if (start === undefined || end === undefined) {
        return [];
    }

    const headings: number[] = [];
    if (segment.startNodeId === nodeId) {
        headings.push(calculateHeading(start, segment.controlPoint, end));
    }
    if (segment.endNodeId === nodeId) {
        headings.push(calculateHeading(end, segment.controlPoint, start));
    }

    return headings;
}

function calculateHeading(
    from: RoadPoint,
    controlPoint: RoadPoint | undefined,
    to: RoadPoint,
): number {
    return calculateAngle(
        from,
        controlPoint === undefined || isSamePoint(from, controlPoint)
            ? to
            : controlPoint,
    );
}
