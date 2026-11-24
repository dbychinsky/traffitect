import type { RoadPoint } from '#/roads/model';
import type {
    RoadMarking,
    RoadMarkingPath,
    StopLineRoadMarking,
    YieldLineRoadMarking,
} from '#/roads/markings/roadMarkings';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import type { RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import type { TrafficSign } from '#/roads/trafficSigns';
import {
    createTrafficSignApproachAnchor,
    type TrafficSignApproachAnchor,
} from '#/traffic/signs/trafficSignPlacement';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';

const MINIMUM_APPROACH_CLEARANCE: number = 0.04;
const MINIMUM_CROSS_SECTION_WIDTH: number = 0.02;

interface ApproachCrossSection {
    readonly center: RoadPoint;
    readonly clearance: number;
    readonly leftOffset: number;
    readonly normal: RoadPoint;
    readonly rightOffset: number;
    readonly tangent: RoadPoint;
}

/**
 * Builds automatic STOP and YIELD markings from the current sign snapshot.
 *
 * The returned markings have approach parents, so their identity follows the
 * controlling sign rather than the junction as a whole.
 * A marking that the sign would place on or in front of the crosswalk of its
 * approach is moved behind that crosswalk.
 */
export function buildTrafficControlMarkings(
    laneGraph: LaneGraph,
    trafficSigns: readonly TrafficSign[],
    standard: RoadMarkingStandard,
    crosswalks: readonly RoadCrosswalk[] = [],
): readonly RoadMarking[] {
    const signsByApproach: Map<string, TrafficSign> = new Map();

    for (const sign of [...trafficSigns].sort(compareTrafficSigns)) {
        const approachKey: string = `${sign.nodeId}|${sign.segmentId}`;

        if (!signsByApproach.has(approachKey)) {
            signsByApproach.set(approachKey, sign);
        }
    }

    return [...signsByApproach.values()].flatMap(
        (sign): readonly RoadMarking[] => {
            const anchor: TrafficSignApproachAnchor | null =
                createTrafficSignApproachAnchor(laneGraph, sign);
            const crossSection: ApproachCrossSection | null =
                anchor === null
                    ? null
                    : createApproachCrossSection(
                          anchor,
                          standard,
                          calculateMinimumMarkingClearance(
                              sign,
                              crosswalks,
                              standard,
                          ),
                      );

            if (crossSection === null) {
                return [];
            }

            const marking: RoadMarking | null =
                sign.type === 'stop'
                    ? createStopLineMarking(sign, crossSection, standard)
                    : createYieldLineMarking(sign, crossSection, standard);

            return marking === null ? [] : [marking];
        },
    );
}

function createStopLineMarking(
    sign: TrafficSign,
    crossSection: ApproachCrossSection,
    standard: RoadMarkingStandard,
): StopLineRoadMarking {
    const startPoint: RoadPoint = moveAlongNormal(
        crossSection.center,
        crossSection.normal,
        crossSection.leftOffset,
    );
    const endPoint: RoadPoint = moveAlongNormal(
        crossSection.center,
        crossSection.normal,
        crossSection.rightOffset,
    );
    const path: RoadMarkingPath = Object.freeze({
        endDistance: crossSection.rightOffset - crossSection.leftOffset,
        points: Object.freeze([startPoint, endPoint]),
        startDistance: 0,
    });

    return Object.freeze({
        color: 'white',
        id: `${sign.id}:stop-line`,
        kind: 'stop-line',
        parent: Object.freeze({ id: sign.id, type: 'approach' as const }),
        path,
        role: 'traffic-control',
        width: standard.trafficControl.stopLineWidth,
    });
}

function createYieldLineMarking(
    sign: TrafficSign,
    crossSection: ApproachCrossSection,
    standard: RoadMarkingStandard,
): YieldLineRoadMarking | null {
    const presentation = standard.trafficControl;
    const depth: number = Math.min(
        presentation.yieldTriangleHeight,
        crossSection.clearance * 0.8,
    );

    if (depth < MINIMUM_APPROACH_CLEARANCE) {
        return null;
    }

    const availableWidth: number =
        crossSection.rightOffset - crossSection.leftOffset;
    const triangleCount: number = Math.max(
        1,
        Math.floor(
            (availableWidth + presentation.yieldTriangleGap) /
                (presentation.yieldTriangleBaseWidth +
                    presentation.yieldTriangleGap),
        ),
    );
    const triangleBaseWidth: number = Math.min(
        presentation.yieldTriangleBaseWidth,
        availableWidth / triangleCount,
    );
    const triangleGap: number =
        triangleCount === 1
            ? 0
            : Math.max(
                  0,
                  Math.min(
                      presentation.yieldTriangleGap,
                      (availableWidth - triangleCount * triangleBaseWidth) /
                          (triangleCount - 1),
                  ),
              );
    const rowWidth: number =
        triangleCount * triangleBaseWidth + (triangleCount - 1) * triangleGap;
    const rowStart: number =
        (crossSection.leftOffset + crossSection.rightOffset - rowWidth) / 2;
    const triangles = Array.from(
        { length: triangleCount },
        (_, index: number) => {
            const centerOffset: number =
                rowStart +
                triangleBaseWidth / 2 +
                index * (triangleBaseWidth + triangleGap);
            const center: RoadPoint = moveAlongNormal(
                crossSection.center,
                crossSection.normal,
                centerOffset,
            );
            const baseCenter: RoadPoint = moveAlongDirection(
                center,
                crossSection.tangent,
                depth / 2,
            );
            const tip: RoadPoint = moveAlongDirection(
                center,
                crossSection.tangent,
                -depth / 2,
            );

            return Object.freeze({
                leftBase: moveAlongNormal(
                    baseCenter,
                    crossSection.normal,
                    -triangleBaseWidth / 2,
                ),
                rightBase: moveAlongNormal(
                    baseCenter,
                    crossSection.normal,
                    triangleBaseWidth / 2,
                ),
                tip,
            });
        },
    );

    return Object.freeze({
        color: 'white',
        id: `${sign.id}:yield-line`,
        kind: 'yield-line',
        parent: Object.freeze({ id: sign.id, type: 'approach' as const }),
        role: 'traffic-control',
        triangles: Object.freeze(triangles),
    });
}

/**
 * Returns the smallest distance from the lane ends to the marking centre that
 * keeps the marking behind the crosswalk of its approach.
 */
export function calculateMinimumMarkingClearance(
    sign: TrafficSign,
    crosswalks: readonly RoadCrosswalk[],
    standard: RoadMarkingStandard,
): number {
    const crosswalk: RoadCrosswalk | undefined = crosswalks.find(
        ({ approach }) =>
            approach.nodeId === sign.nodeId &&
            approach.segmentId === sign.segmentId,
    );

    if (crosswalk === undefined) {
        return 0;
    }

    const markingHalfDepth: number =
        sign.type === 'stop'
            ? standard.trafficControl.stopLineWidth / 2
            : standard.trafficControl.yieldTriangleHeight / 2;

    return (
        crosswalk.nearEdgeDistance +
        standard.crosswalk.controlMarkingGap +
        markingHalfDepth
    );
}

function createApproachCrossSection(
    anchor: TrafficSignApproachAnchor,
    standard: RoadMarkingStandard,
    minimumClearance: number,
): ApproachCrossSection | null {
    const normal: RoadPoint = {
        x: -anchor.tangent.z,
        z: anchor.tangent.x,
    };
    const lateralCoordinates: readonly number[] = anchor.lanes.map(
        (laneAnchor) =>
            (laneAnchor.point.x - anchor.center.x) * normal.x +
            (laneAnchor.point.z - anchor.center.z) * normal.z,
    );
    const edgeInset: number = standard.edgeInset;
    const leftOffset: number = Math.min(
        ...anchor.lanes.map(
            (laneAnchor, index) =>
                lateralCoordinates[index] -
                laneAnchor.lane.width / 2 +
                edgeInset,
        ),
    );
    const rightOffset: number = Math.max(
        ...anchor.lanes.map(
            (laneAnchor, index) =>
                lateralCoordinates[index] +
                laneAnchor.lane.width / 2 -
                edgeInset,
        ),
    );
    const signClearance: number = Math.min(
        ...anchor.lanes.map((lane) => lane.distanceFromLaneEnd),
    );
    const clearance: number = Math.max(signClearance, minimumClearance);

    if (
        !Number.isFinite(leftOffset) ||
        !Number.isFinite(rightOffset) ||
        rightOffset - leftOffset < MINIMUM_CROSS_SECTION_WIDTH ||
        clearance < MINIMUM_APPROACH_CLEARANCE
    ) {
        return null;
    }

    return {
        // The tangent points towards the junction, so a larger clearance moves
        // the marking back along the approach.
        center: moveAlongDirection(
            anchor.center,
            anchor.tangent,
            signClearance - clearance,
        ),
        clearance,
        leftOffset,
        normal,
        rightOffset,
        tangent: anchor.tangent,
    };
}

function moveAlongDirection(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}

function moveAlongNormal(
    point: RoadPoint,
    normal: RoadPoint,
    distance: number,
): RoadPoint {
    return moveAlongDirection(point, normal, distance);
}

function compareTrafficSigns(first: TrafficSign, second: TrafficSign): number {
    return first.id.localeCompare(second.id);
}
