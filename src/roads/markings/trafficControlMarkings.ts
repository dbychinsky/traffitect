import type { RoadPoint } from '#/roads/model';
import type {
    RoadMarking,
    RoadMarkingPath,
    StopLineRoadMarking,
    YieldLineRoadMarking,
} from '#/roads/markings/roadMarkings';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import type { RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import type {
    CustomTrafficControlMarkingOverride,
    TrafficControlMarkingApproach,
    TrafficControlMarkingOverride,
    TrafficControlMarkingType,
} from '#/roads/markings/roadMarkingConfiguration';
import {
    createTrafficSignId,
    type TrafficSign,
    type TrafficSignType,
} from '#/roads/trafficSigns';
import {
    createApproachAnchorAtDistance,
    createTrafficSignApproachAnchor,
    getDistanceFromSignToLaneEnd,
    hasIncomingApproachLanes,
    type TrafficSignApproachAnchor,
} from '#/traffic/signs/trafficSignPlacement';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import { compareById } from '#/shared/compareById';
import {
    offsetPoint,
    calculateRoadPathLength,
} from '#/roads/roadNetworkPrimitives';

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
 * Identifies where an effective traffic-control marking comes from.
 */
export type TrafficControlMarkingSource = 'automatic' | 'custom';

/**
 * Describes the effective STOP or YIELD marking of one incoming approach.
 *
 * Rendering and vehicle simulation read this one result, so the painted line
 * and the vehicle waiting position always agree.
 */
export interface ResolvedTrafficControlMarking extends TrafficControlMarkingApproach {
    /** Distance from the junction end of the lanes to the marking centre. */
    readonly distanceFromJunction: number;
    readonly marking: StopLineRoadMarking | YieldLineRoadMarking;
    readonly source: TrafficControlMarkingSource;
    /**
     * Distance from the junction end of the lanes to the upstream paint edge,
     * where a waiting vehicle stops.
     */
    readonly stopDistance: number;
    readonly type: TrafficControlMarkingType;
}

/**
 * Explains why a manual STOP or YIELD marking cannot be placed.
 */
export type TrafficControlMarkingPlacementError =
    | 'crosswalk-conflict'
    | 'insufficient-space'
    | 'junction-conflict'
    | 'marking-conflict'
    | 'outgoing-approach'
    | 'outside-pavement'
    | 'sign-conflict'
    | 'too-far-from-junction';

/**
 * Reports the effective marking of a valid placement or its validation error.
 */
export type TrafficControlMarkingPlacementResult =
    | {
          readonly marking: ResolvedTrafficControlMarking;
          readonly success: true;
      }
    | {
          readonly error: TrafficControlMarkingPlacementError;
          readonly success: false;
      };

/**
 * Returns the marking type that a traffic sign produces automatically.
 */
export function getTrafficControlMarkingTypeForSign(
    signType: TrafficSignType,
): TrafficControlMarkingType {
    return signType === 'stop' ? 'stop-line' : 'yield-line';
}

/**
 * Builds the effective STOP and YIELD marking geometry.
 */
export function buildTrafficControlMarkings(
    laneGraph: LaneGraph,
    trafficSigns: readonly TrafficSign[],
    standard: RoadMarkingStandard,
    crosswalks: readonly RoadCrosswalk[] = [],
    overrides: readonly TrafficControlMarkingOverride[] = [],
): readonly RoadMarking[] {
    return resolveTrafficControlMarkings(
        laneGraph,
        trafficSigns,
        standard,
        crosswalks,
        overrides,
    ).map(({ marking }) => marking);
}

/**
 * Resolves the effective STOP and YIELD marking of every approach.
 *
 * - Without an override, a sign produces its automatic regional marking.
 * - A disabled override removes the marking. The sign keeps its meaning.
 * - A custom override places its marking at the stored distance when no sign
 *   exists or the sign produces the same marking type.
 * - A custom override that contradicts the current sign stays stored but is
 *   inactive, and the sign produces its automatic marking instead, so a STOP
 *   line never appears at a YIELD sign or the reverse.
 * - A custom override that the current geometry makes invalid stays stored but
 *   produces no marking until it becomes valid again.
 *
 * An automatic marking that the sign would place on or in front of the
 * crosswalk of its approach is moved behind that crosswalk.
 */
export function resolveTrafficControlMarkings(
    laneGraph: LaneGraph,
    trafficSigns: readonly TrafficSign[],
    standard: RoadMarkingStandard,
    crosswalks: readonly RoadCrosswalk[] = [],
    overrides: readonly TrafficControlMarkingOverride[] = [],
): readonly ResolvedTrafficControlMarking[] {
    const signsByApproach: ReadonlyMap<string, TrafficSign> =
        createSignsByApproach(trafficSigns);
    const overridesByApproach: ReadonlyMap<
        string,
        TrafficControlMarkingOverride
    > = new Map(
        overrides.map((override) => [createApproachKey(override), override]),
    );
    const approachKeys: readonly string[] = [
        ...new Set([...signsByApproach.keys(), ...overridesByApproach.keys()]),
    ].sort();
    const resolved: ResolvedTrafficControlMarking[] = [];

    for (const approachKey of approachKeys) {
        const sign: TrafficSign | undefined = signsByApproach.get(approachKey);
        const override: TrafficControlMarkingOverride | undefined =
            overridesByApproach.get(approachKey);

        if (override?.mode === 'disabled') {
            continue;
        }

        if (
            override?.mode === 'custom' &&
            (sign === undefined ||
                getTrafficControlMarkingTypeForSign(sign.type) ===
                    override.type)
        ) {
            const placement: TrafficControlMarkingPlacementResult =
                createCustomMarking(laneGraph, standard, crosswalks, override);

            if (placement.success) {
                resolved.push(placement.marking);
            }
            continue;
        }

        if (sign !== undefined) {
            const marking: ResolvedTrafficControlMarking | null =
                createAutomaticMarking(laneGraph, standard, crosswalks, sign);

            if (marking !== null) {
                resolved.push(marking);
            }
        }
    }

    return Object.freeze(resolved);
}

/**
 * Validates a manual STOP or YIELD marking against the current approach,
 * signs, crosswalks, and regional spacing rules.
 *
 * Only one traffic-control marking can exist on an approach.
 * A marking of the same type as the current one replaces it, while a different
 * type conflicts with the approach sign or with the existing custom marking.
 */
export function evaluateTrafficControlMarkingPlacement(
    laneGraph: LaneGraph,
    trafficSigns: readonly TrafficSign[],
    standard: RoadMarkingStandard,
    crosswalks: readonly RoadCrosswalk[],
    overrides: readonly TrafficControlMarkingOverride[],
    candidate: CustomTrafficControlMarkingOverride,
): TrafficControlMarkingPlacementResult {
    const approachKey: string = createApproachKey(candidate);
    const sign: TrafficSign | undefined =
        createSignsByApproach(trafficSigns).get(approachKey);
    const existing: TrafficControlMarkingOverride | undefined = overrides.find(
        (override) => createApproachKey(override) === approachKey,
    );

    if (!hasIncomingApproachLanes(laneGraph, candidate)) {
        return { error: 'outgoing-approach', success: false };
    }
    if (
        sign !== undefined &&
        getTrafficControlMarkingTypeForSign(sign.type) !== candidate.type
    ) {
        return { error: 'sign-conflict', success: false };
    }
    if (
        sign === undefined &&
        existing?.mode === 'custom' &&
        existing.type !== candidate.type
    ) {
        return { error: 'marking-conflict', success: false };
    }

    return createCustomMarking(laneGraph, standard, crosswalks, candidate);
}

function createAutomaticMarking(
    laneGraph: LaneGraph,
    standard: RoadMarkingStandard,
    crosswalks: readonly RoadCrosswalk[],
    sign: TrafficSign,
): ResolvedTrafficControlMarking | null {
    const anchor: TrafficSignApproachAnchor | null =
        createTrafficSignApproachAnchor(laneGraph, sign);
    const crossSection: ApproachCrossSection | null =
        anchor === null
            ? null
            : createApproachCrossSection(
                  anchor,
                  standard,
                  calculateMinimumMarkingClearance(sign, crosswalks, standard),
              );

    if (crossSection === null) {
        return null;
    }

    const type: TrafficControlMarkingType = getTrafficControlMarkingTypeForSign(
        sign.type,
    );

    return createResolvedMarking(
        sign,
        sign.id,
        type,
        'automatic',
        crossSection,
        standard,
    );
}

function createCustomMarking(
    laneGraph: LaneGraph,
    standard: RoadMarkingStandard,
    crosswalks: readonly RoadCrosswalk[],
    override: CustomTrafficControlMarkingOverride,
): TrafficControlMarkingPlacementResult {
    const presentation = standard.trafficControl;
    const halfDepth: number = getMarkingHalfDepth(override.type, standard);
    const distance: number = override.distanceFromJunction;
    const junctionEdge: number = distance - halfDepth;

    if (!hasIncomingApproachLanes(laneGraph, override)) {
        return { error: 'outgoing-approach', success: false };
    }

    const junctionCrosswalk: RoadCrosswalk | undefined = crosswalks.find(
        (crosswalk) =>
            crosswalk.kind === 'junction' &&
            crosswalk.approach.nodeId === override.nodeId &&
            crosswalk.approach.segmentId === override.segmentId,
    );
    // Without a crosswalk, the setback is measured from the junction mouth.
    // A crosswalk moves the whole allowed range behind its regional gap.
    const minimumSetback: number =
        junctionCrosswalk === undefined
            ? presentation.minimumJunctionSetback
            : junctionCrosswalk.nearEdgeDistance +
              standard.crosswalk.controlMarkingGap;
    const maximumSetback: number =
        minimumSetback +
        presentation.maximumJunctionSetback -
        presentation.minimumJunctionSetback;

    if (junctionEdge < minimumSetback) {
        return {
            error:
                junctionCrosswalk === undefined
                    ? 'junction-conflict'
                    : 'crosswalk-conflict',
            success: false,
        };
    }
    if (junctionEdge > maximumSetback) {
        return { error: 'too-far-from-junction', success: false };
    }

    const anchor: TrafficSignApproachAnchor | null =
        createApproachAnchorAtDistance(laneGraph, override, distance);

    if (
        anchor === null ||
        anchor.lanes.some(
            ({ lane }) =>
                calculateRoadPathLength(lane.centerline) < distance + halfDepth,
        )
    ) {
        return { error: 'insufficient-space', success: false };
    }

    if (
        overlapsOtherCrosswalk(
            anchor,
            crosswalks,
            junctionCrosswalk,
            distance,
            halfDepth + standard.crosswalk.controlMarkingGap,
        )
    ) {
        return { error: 'crosswalk-conflict', success: false };
    }

    const crossSection: ApproachCrossSection | null =
        createApproachCrossSection(anchor, standard, distance);

    if (crossSection === null) {
        return { error: 'outside-pavement', success: false };
    }

    const marking: ResolvedTrafficControlMarking | null = createResolvedMarking(
        override,
        createTrafficSignId(override),
        override.type,
        'custom',
        crossSection,
        standard,
    );

    return marking === null
        ? { error: 'outside-pavement', success: false }
        : { marking, success: true };
}

function createResolvedMarking(
    approach: TrafficControlMarkingApproach,
    parentId: string,
    type: TrafficControlMarkingType,
    source: TrafficControlMarkingSource,
    crossSection: ApproachCrossSection,
    standard: RoadMarkingStandard,
): ResolvedTrafficControlMarking | null {
    const marking: StopLineRoadMarking | YieldLineRoadMarking | null =
        type === 'stop-line'
            ? createStopLineMarking(parentId, crossSection, standard)
            : createYieldLineMarking(parentId, crossSection, standard);

    if (marking === null) {
        return null;
    }

    return Object.freeze({
        distanceFromJunction: crossSection.clearance,
        marking,
        nodeId: approach.nodeId,
        segmentId: approach.segmentId,
        source,
        stopDistance:
            crossSection.clearance + getMarkingHalfDepth(type, standard),
        type,
    });
}

/**
 * Returns whether a marking band overlaps a crosswalk on the same road other
 * than the junction crosswalk of its own approach.
 *
 * The band covers the marking depth plus the regional crosswalk gap on both
 * sides, measured along the approach lanes from their junction end.
 */
function overlapsOtherCrosswalk(
    anchor: TrafficSignApproachAnchor,
    crosswalks: readonly RoadCrosswalk[],
    ownCrosswalk: RoadCrosswalk | undefined,
    distance: number,
    halfBand: number,
): boolean {
    const referenceLane = anchor.lanes[0]?.lane;

    if (referenceLane === undefined) {
        return false;
    }

    return crosswalks.some((crosswalk) => {
        if (
            crosswalk === ownCrosswalk ||
            crosswalk.approach.segmentId !== anchor.segmentId
        ) {
            return false;
        }

        const distances: readonly number[] = crosswalk.crossingPolygon.map(
            (point) => getDistanceFromSignToLaneEnd(referenceLane, point),
        );

        return (
            Math.min(...distances) < distance + halfBand &&
            Math.max(...distances) > distance - halfBand
        );
    });
}

function getMarkingHalfDepth(
    type: TrafficControlMarkingType,
    standard: RoadMarkingStandard,
): number {
    return type === 'stop-line'
        ? standard.trafficControl.stopLineWidth / 2
        : standard.trafficControl.yieldTriangleHeight / 2;
}

function createSignsByApproach(
    trafficSigns: readonly TrafficSign[],
): ReadonlyMap<string, TrafficSign> {
    const signsByApproach: Map<string, TrafficSign> = new Map();

    for (const sign of [...trafficSigns].sort(compareById)) {
        const approachKey: string = createApproachKey(sign);

        if (!signsByApproach.has(approachKey)) {
            signsByApproach.set(approachKey, sign);
        }
    }

    return signsByApproach;
}

function createApproachKey(approach: TrafficControlMarkingApproach): string {
    return `${approach.nodeId}|${approach.segmentId}`;
}

/** Free space at both ends of a STOP line, in widths of a normal line. */
const STOP_LINE_INSET_SHARE: number = 1.5;

function createStopLineMarking(
    parentId: string,
    crossSection: ApproachCrossSection,
    standard: RoadMarkingStandard,
): StopLineRoadMarking {
    // The line ends before the lines along both sides of the lanes.
    const inset: number = standard.lineWidth * STOP_LINE_INSET_SHARE;
    const leftOffset: number = crossSection.leftOffset + inset;
    const rightOffset: number = crossSection.rightOffset - inset;
    const startPoint: RoadPoint = moveAlongNormal(
        crossSection.center,
        crossSection.normal,
        leftOffset,
    );
    const endPoint: RoadPoint = moveAlongNormal(
        crossSection.center,
        crossSection.normal,
        rightOffset,
    );
    const path: RoadMarkingPath = Object.freeze({
        endDistance: rightOffset - leftOffset,
        points: Object.freeze([startPoint, endPoint]),
        startDistance: 0,
    });

    return Object.freeze({
        color: 'white',
        id: `${parentId}:stop-line`,
        kind: 'stop-line',
        parent: Object.freeze({ id: parentId, type: 'approach' as const }),
        path,
        role: 'traffic-control',
        width: standard.trafficControl.stopLineWidth,
    });
}

function createYieldLineMarking(
    parentId: string,
    crossSection: ApproachCrossSection,
    standard: RoadMarkingStandard,
): YieldLineRoadMarking | null {
    const presentation = standard.trafficControl;
    const depth: number = presentation.yieldTriangleHeight;
    const availableWidth: number =
        crossSection.rightOffset - crossSection.leftOffset;
    const triangleCount: number = Math.floor(
        (availableWidth + presentation.yieldTriangleGap) /
            (presentation.yieldTriangleBaseWidth +
                presentation.yieldTriangleGap),
    );

    if (triangleCount < 1) {
        return null;
    }

    const triangleBaseWidth: number = presentation.yieldTriangleBaseWidth;
    const triangleGap: number = presentation.yieldTriangleGap;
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
            const baseCenter: RoadPoint = offsetPoint(
                center,
                crossSection.tangent,
                depth / 2,
            );
            const tip: RoadPoint = offsetPoint(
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
        id: `${parentId}:yield-line`,
        kind: 'yield-line',
        parent: Object.freeze({ id: parentId, type: 'approach' as const }),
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

    return (
        (crosswalk?.nearEdgeDistance ?? 0) +
        standard.crosswalk.controlMarkingGap +
        getMarkingHalfDepth(
            getTrafficControlMarkingTypeForSign(sign.type),
            standard,
        )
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
    const markingHalfDepth: number =
        Math.max(
            standard.trafficControl.stopLineWidth,
            standard.trafficControl.yieldTriangleHeight,
        ) / 2;

    if (
        !Number.isFinite(leftOffset) ||
        !Number.isFinite(rightOffset) ||
        rightOffset - leftOffset < MINIMUM_CROSS_SECTION_WIDTH ||
        clearance < MINIMUM_APPROACH_CLEARANCE ||
        anchor.lanes.some(
            ({ lane }) =>
                calculateRoadPathLength(lane.centerline) <
                clearance + markingHalfDepth,
        )
    ) {
        return null;
    }

    return {
        // The tangent points towards the junction, so a larger clearance moves
        // the marking back along the approach.
        center: offsetPoint(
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

function moveAlongNormal(
    point: RoadPoint,
    normal: RoadPoint,
    distance: number,
): RoadPoint {
    return offsetPoint(point, normal, distance);
}
