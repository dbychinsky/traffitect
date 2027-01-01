import {
    createMarkingPath,
    createTransitionEdgePath,
    createTransitionLaneLinePaths,
    type TransitionLaneLine,
    freezePoint,
    getJunctionClippedPathLimits,
    getRoadPathPose,
    normalizeRoadPath,
    offsetRoadPath,
    offsetRoadPathByPoint,
    type JunctionBoundarySet,
    type RoadPathPose,
    type RoadMarkingPathLimits,
} from '#/roads/markings/roadMarkingPathGeometry';
import { getJoinCenterOffsets } from '#/roads/widening/roadTransition';
import type { RoadTransition } from '#/roads/roadGeometryTypes';
import {
    trimRoadPath,
    type JunctionBoundarySegment,
    type RoadJunctionPolygon,
    type RoadRenderLayout,
    type RoadRenderSection,
} from '#/roads/roadGeometry';
import {
    getRoadProfileDescriptor,
    getRoadProfileLaneCount,
    getRoadWidth,
    getTurnLaneProfileParts,
    getTurnLaneSide,
    isTurnLaneRoadProfile,
    hasUnequalDirections,
    isOneWayRoadProfile,
    isWideRoadProfile,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import {
    DEFAULT_ROAD_MARKING_STANDARD,
    getProfileMarkingPresentation,
    getRoadMarkingStandard,
    type RoadDividerPresentation,
    type RoadMarkingColor as RoadMarkingPaintColor,
    type RoadMarkingStandard,
    type RoadMarkingStandardId,
    type LongitudinalMarkingPattern,
} from '#/roads/markings/roadMarkingStandards';
import type { RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import type { TrafficSign } from '#/roads/trafficSigns';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    resolveTrafficControlMarkings,
    type ResolvedTrafficControlMarking,
} from '#/roads/markings/trafficControlMarkings';
import type { TrafficControlMarkingOverride } from '#/roads/markings/roadMarkingConfiguration';
import type { LaneMovementConfiguration } from '#/traffic/lanes/laneMovementConfiguration';
import { resolveLaneUseArrowMarkings } from '#/roads/markings/laneUseArrowMarkings';
import {
    getLongitudinalMarkingBoundaries,
    type LongitudinalMarkingBoundary,
    type LongitudinalMarkingBoundaryId,
    type LongitudinalMarkingSide,
} from '#/roads/markings/longitudinalMarkingBoundaries';
import {
    createThroughArrowOutline,
    THROUGH_ARROW_SCENE_LENGTH,
    type LaneUseArrowId,
} from '#/roads/markings/pavementSymbolGeometry';
import {
    createIslandCrosshatchPolygons,
    type IslandCrosshatchPattern,
} from '#/roads/markings/islandMarkingGeometry';
import { findThroughLaneGuides } from '#/roads/markings/throughLaneGuides';
import {
    createTurnLaneMarkings,
    getIslandAxis,
    type TurnLaneMarkings,
} from '#/roads/markings/turnLaneMarkings';
import type { PavementWordRenderPlacement } from '#/roads/markings/pavementWordPlacement';
import { createPavementWordMarking } from '#/roads/markings/pavementWordMarking';
import { compareById } from '#/shared/compareById';
import {
    offsetPoint,
    calculateUnitDirection,
    calculateRoadPathLength,
} from '#/roads/roadNetworkPrimitives';

/**
 * Defines the inset for ordinary junction-facing section markings in scene
 * metres.
 */
export const ROAD_MARKING_JUNCTION_INSET: number = 0.18;

/**
 * Describes the semantic source geometry that owns a road marking.
 */
export type RoadMarkingParent =
    | { readonly type: 'section'; readonly id: string }
    | { readonly type: 'junction'; readonly id: string }
    | { readonly type: 'approach'; readonly id: string };

/**
 * Identifies the painted primitive represented by a road marking.
 */
export type RoadMarkingKind =
    | 'solid-line'
    | 'dashed-line'
    | 'double-solid-line'
    | 'directional-arrow'
    | 'pavement-symbol'
    | 'stop-line'
    | 'yield-line';

/**
 * Identifies the traffic meaning of a road marking independently of its style.
 */
export type RoadMarkingRole =
    | 'lane-divider'
    | 'opposing-direction-divider'
    | 'profile-transition'
    | 'road-edge'
    | 'directional-guidance'
    | 'traffic-control'
    | 'pavement-message'
    | 'channelizing';

/**
 * Identifies a standard road-marking paint colour.
 */
export type RoadMarkingColor = RoadMarkingPaintColor;

/**
 * Places one longitudinal marking override on a rendered section.
 *
 * Distances are measured along the section centre path from its start.
 * `resolveSectionLongitudinalOverrides` converts persisted segment distances
 * into this form, so the generator stays independent of the road network.
 */
export interface SectionLongitudinalOverride {
    readonly boundary: LongitudinalMarkingBoundaryId;
    readonly endDistance: number;
    readonly pattern: LongitudinalMarkingPattern;
    readonly sectionId: string;
    readonly solidSide?: LongitudinalMarkingSide;
    readonly startDistance: number;
}

/**
 * Selects the road-marking standard used by the domain generator.
 */
export interface BuildRoadMarkingsOptions {
    /**
     * Player-configured longitudinal marking intervals per section.
     * They replace the automatic pattern of their line within the same
     * junction, crosswalk, and STOP or YIELD clipping limits.
     */
    readonly longitudinalOverrides?: readonly SectionLongitudinalOverride[];
    /**
     * Crosswalks that end the lines of the section they cross.
     */
    readonly crosswalks?: readonly RoadCrosswalk[];
    readonly laneGraph?: LaneGraph;
    /** Persisted visible lane-use arrow configurations. */
    readonly laneMovementConfigurations?: readonly LaneMovementConfiguration[];
    /** Resolved semantic pavement word placements for the current network. */
    readonly pavementWordPlacements?: readonly PavementWordRenderPlacement[];
    readonly standardId?: RoadMarkingStandardId;
    /**
     * Player overrides of the STOP and YIELD markings, applied together with
     * the traffic signs.
     */
    readonly trafficControlOverrides?: readonly TrafficControlMarkingOverride[];
    readonly trafficSigns?: readonly TrafficSign[];
}

/**
 * Describes the usable distance range of one sampled painted path.
 */
export interface RoadMarkingPath {
    readonly endDistance: number;
    readonly points: readonly RoadPoint[];
    readonly startDistance: number;
}

/**
 * Describes one painted interval in a dashed road marking path.
 */
export interface RoadMarkingDashRange {
    readonly endDistance: number;
    readonly startDistance: number;
}

/**
 * Describes one solid painted line.
 */
export interface SolidRoadLineMarking {
    readonly color: RoadMarkingColor;
    readonly id: string;
    readonly kind: 'solid-line';
    readonly parent: RoadMarkingParent;
    readonly path: RoadMarkingPath;
    readonly role: RoadMarkingRole;
    readonly width: number;
}

/**
 * Describes one solid transverse line controlled by a traffic sign.
 */
export interface StopLineRoadMarking {
    readonly color: RoadMarkingColor;
    readonly id: string;
    readonly kind: 'stop-line';
    readonly parent: RoadMarkingParent;
    readonly path: RoadMarkingPath;
    readonly role: 'traffic-control';
    readonly width: number;
}

/**
 * Describes one filled yield triangle in a transverse row.
 */
export interface YieldTriangle {
    readonly leftBase: RoadPoint;
    readonly rightBase: RoadPoint;
    readonly tip: RoadPoint;
}

/**
 * Describes a row of triangular yield markings controlled by a traffic sign.
 */
export interface YieldLineRoadMarking {
    readonly color: RoadMarkingColor;
    readonly id: string;
    readonly kind: 'yield-line';
    readonly parent: RoadMarkingParent;
    readonly role: 'traffic-control';
    readonly triangles: readonly YieldTriangle[];
}

/**
 * Describes one distance-based dashed painted line.
 */
export interface DashedRoadLineMarking {
    readonly color: RoadMarkingColor;
    readonly dashLength: number;
    readonly gapLength: number;
    readonly id: string;
    readonly kind: 'dashed-line';
    readonly parent: RoadMarkingParent;
    readonly path: RoadMarkingPath;
    readonly role: RoadMarkingRole;
    readonly shouldSuppressShortDash: boolean;
    readonly width: number;
}

/**
 * Describes an opposing-direction divider formed by two parallel solid lines.
 */
export interface DoubleSolidRoadLineMarking {
    readonly color: RoadMarkingColor;
    readonly id: string;
    readonly kind: 'double-solid-line';
    readonly lineGap: number;
    readonly parent: RoadMarkingParent;
    readonly paths: readonly [RoadMarkingPath, RoadMarkingPath];
    readonly role: RoadMarkingRole;
    readonly width: number;
}

/**
 * Describes the local pose and dimensions of one one-way directional arrow.
 */
export interface DirectionalArrowRoadMarking {
    readonly color: RoadMarkingColor;
    readonly direction: RoadPoint;
    readonly id: string;
    readonly kind: 'directional-arrow';
    readonly length: number;
    readonly parent: RoadMarkingParent;
    readonly position: RoadPoint;
    readonly role: 'directional-guidance';
    readonly points: readonly RoadPoint[];
}

/**
 * Identifies what a pavement symbol shows.
 */
export type PavementSymbol =
    | { readonly type: 'lane-use-arrow'; readonly arrow: LaneUseArrowId }
    | { readonly type: 'word-message'; readonly words: readonly string[] }
    | {
          readonly type: 'island-crosshatch';
          readonly pattern: IslandCrosshatchPattern;
      }
    | { readonly type: 'island-outline' };

/**
 * Describes a symbol, a word message, or an island marking as filled
 * polygons.
 * Polygons may overlap; they are painted in one colour.
 * The builders live in `pavementSymbolGeometry.ts`,
 * `pavementWordGeometry.ts`, and `islandMarkingGeometry.ts`.
 */
export interface PavementSymbolRoadMarking {
    readonly color: RoadMarkingColor;
    readonly id: string;
    readonly kind: 'pavement-symbol';
    readonly parent: RoadMarkingParent;
    readonly polygons: readonly (readonly RoadPoint[])[];
    readonly role: 'directional-guidance' | 'pavement-message' | 'channelizing';
    readonly symbol: PavementSymbol;
}

/**
 * Contains one immutable geometric road-marking description.
 */
export type RoadMarking =
    | DashedRoadLineMarking
    | DirectionalArrowRoadMarking
    | DoubleSolidRoadLineMarking
    | PavementSymbolRoadMarking
    | SolidRoadLineMarking
    | StopLineRoadMarking
    | YieldLineRoadMarking;

/**
 * Contains the stable ordered road markings derived from a road render layout.
 */
export interface RoadMarkingLayout {
    readonly markings: readonly RoadMarking[];
    readonly standard: RoadMarkingStandard;
}

/**
 * Describes an effective same-direction divider interval along a section path.
 */
export interface SectionLaneDividerInterval {
    readonly boundary: LongitudinalMarkingBoundaryId;
    readonly endDistance: number;
    readonly pattern: LongitudinalMarkingPattern;
    readonly sectionId: string;
    readonly startDistance: number;
}

const DIRECTION_ARROW_MINIMUM_PATH_LENGTH: number = 1.2;
const MINIMUM_PATH_LENGTH: number = 0.000001;
const ROAD_EDGE_SIDES: readonly [-1, 1] = [-1, 1];

/**
 * Builds immutable road-marking descriptions from rendered road geometry.
 *
 * The builder does not create rendering resources or modify the supplied
 * layout.
 */
export function buildRoadMarkings(
    layout: RoadRenderLayout,
    options: BuildRoadMarkingsOptions = {},
): RoadMarkingLayout {
    return buildRoadMarkingsInternal(layout, options);
}

/**
 * Resolves the same divider intervals used to construct section markings.
 *
 * Distances follow the section reference path from its start. Gaps outside
 * resolved intervals are unknown, not disabled markings.
 */
export function resolveSectionLaneDividerIntervals(
    layout: RoadRenderLayout,
    options: BuildRoadMarkingsOptions,
): readonly SectionLaneDividerInterval[] {
    const intervals: SectionLaneDividerInterval[] = [];
    buildRoadMarkingsInternal(layout, options, intervals);
    return intervals;
}

function buildRoadMarkingsInternal(
    layout: RoadRenderLayout,
    options: BuildRoadMarkingsOptions,
    dividerIntervals?: SectionLaneDividerInterval[],
): RoadMarkingLayout {
    const standard: RoadMarkingStandard = resolveRoadMarkingStandard(options);
    const markings: RoadMarking[] = [];
    const turningCircles = layout.turningCircles ?? [];
    const sections: readonly RoadRenderSection[] = layout.sections
        .filter(
            ({ id }) =>
                !turningCircles.some(({ segmentIds }) => segmentIds.has(id)),
        )
        .sort(compareById);
    const junctions: readonly RoadJunctionPolygon[] = [
        ...layout.junctions,
    ].sort(compareJunctions);
    const junctionsById: ReadonlyMap<string, RoadJunctionPolygon> = new Map(
        junctions.map((junction) => [junction.nodeId, junction]),
    );
    // There is only one way to go in a turning circle, so it needs no arrows.
    const isTurningCircleNode = (nodeId: string): boolean =>
        turningCircles.some(({ nodeIds }) => nodeIds.has(nodeId));
    const trafficControlMarkings: readonly ResolvedTrafficControlMarking[] =
        options.laneGraph !== undefined && options.trafficSigns !== undefined
            ? resolveTrafficControlMarkings(
                  options.laneGraph,
                  options.trafficSigns,
                  standard,
                  options.crosswalks ?? [],
                  options.trafficControlOverrides ?? [],
              )
            : [];

    for (const section of sections) {
        markings.push(
            ...buildSectionMarkings(
                section,
                standard,
                junctionsById,
                options.crosswalks ?? [],
                trafficControlMarkings,
                (options.longitudinalOverrides ?? []).filter(
                    (override) => override.sectionId === section.id,
                ),
                dividerIntervals,
            ),
        );
    }

    for (const junction of junctions) {
        if (isTurningCircleNode(junction.nodeId)) continue;

        markings.push(
            ...buildJunctionMarkings(
                junction,
                standard,
                getOtherJunctionBoundarySets(
                    junction.nodeId,
                    null,
                    junctionsById,
                ),
            ),
        );
    }

    markings.push(...trafficControlMarkings.map(({ marking }) => marking));
    if (options.laneGraph !== undefined) {
        markings.push(
            ...buildThroughLaneGuides(
                options.laneGraph,
                junctionsById,
                standard,
            ),
            ...resolveLaneUseArrowMarkings(
                {
                    ...options.laneGraph,
                    lanes: options.laneGraph.lanes.filter(
                        ({ endNodeId }) => !isTurningCircleNode(endNodeId),
                    ),
                },
                options.laneMovementConfigurations ?? [],
                standard,
                options.crosswalks ?? [],
                trafficControlMarkings,
            ),
        );
    }
    markings.push(
        ...(options.pavementWordPlacements ?? []).map(
            createPavementWordMarking,
        ),
    );

    return Object.freeze({ markings: Object.freeze(markings), standard });
}

/**
 * Calculates full-length dash intervals for a painted path.
 *
 * A short path receives one bounded dash, while longer paths omit a terminal
 * fragment instead of rendering a visually noisy leftover dash.
 * A junction-facing path can provide a minimum dash length to omit a fragment
 * that is shorter than a complete standard dash.
 */
export function getRoadMarkingDashRanges(
    path: RoadMarkingPath,
    dashLength: number,
    gapLength: number,
    minimumDashPathLength: number = 0,
): readonly RoadMarkingDashRange[] {
    const pathLength: number = path.endDistance - path.startDistance;

    if (
        pathLength <= MINIMUM_PATH_LENGTH ||
        dashLength <= MINIMUM_PATH_LENGTH ||
        gapLength < 0 ||
        (minimumDashPathLength > MINIMUM_PATH_LENGTH &&
            pathLength < minimumDashPathLength)
    ) {
        return Object.freeze([]);
    }

    if (pathLength <= dashLength) {
        return Object.freeze([
            Object.freeze({
                endDistance: path.endDistance,
                startDistance: path.startDistance,
            }),
        ]);
    }

    const dashRanges: RoadMarkingDashRange[] = [];
    const lastDashStart: number = path.endDistance - dashLength;

    for (
        let startDistance: number = path.startDistance;
        startDistance <= lastDashStart + MINIMUM_PATH_LENGTH;
        startDistance += dashLength + gapLength
    ) {
        dashRanges.push(
            Object.freeze({
                endDistance: startDistance + dashLength,
                startDistance,
            }),
        );
    }

    return Object.freeze(dashRanges);
}

function resolveRoadMarkingStandard(
    options: BuildRoadMarkingsOptions,
): RoadMarkingStandard {
    const standardId: RoadMarkingStandardId =
        options.standardId ?? DEFAULT_ROAD_MARKING_STANDARD.id;

    return getRoadMarkingStandard(standardId);
}

function buildSectionMarkings(
    section: RoadRenderSection,
    standard: RoadMarkingStandard,
    junctionsById: ReadonlyMap<string, RoadJunctionPolygon>,
    crosswalks: readonly RoadCrosswalk[],
    trafficControlMarkings: readonly ResolvedTrafficControlMarking[],
    longitudinalOverrides: readonly SectionLongitudinalOverride[] = [],
    dividerIntervals?: SectionLaneDividerInterval[],
): readonly RoadMarking[] {
    // Lane lines end at the junction-side edge of an effective STOP or YIELD
    // marking. An automatic marking sits one regional gap behind the
    // crosswalk, a custom marking at its own distance.
    const getControlMarkingInset = (junctionId: string | null): number => {
        const controlMarking: ResolvedTrafficControlMarking | undefined =
            junctionId === null
                ? undefined
                : trafficControlMarkings.find(
                      (marking) =>
                          marking.nodeId === junctionId &&
                          marking.segmentId === section.id,
                  );
        const crosswalkInset: number = getCrosswalkInset(
            section,
            junctionId,
            crosswalks,
        );

        if (controlMarking === undefined) {
            return 0;
        }
        if (controlMarking.source === 'custom') {
            const junctionEdge: number =
                2 * controlMarking.distanceFromJunction -
                controlMarking.stopDistance;

            return Math.max(0, junctionEdge - crosswalkInset);
        }

        return crosswalkInset > 0 ? standard.crosswalk.controlMarkingGap : 0;
    };
    const parent: RoadMarkingParent = Object.freeze({
        type: 'section',
        id: section.id,
    });
    const startInset: number = Math.max(
        getSectionStartInset(section),
        getCrosswalkInset(section, section.startJunctionId, crosswalks),
    );
    const endInset: number = Math.max(
        getSectionEndInset(section),
        getCrosswalkInset(section, section.endJunctionId, crosswalks),
    );
    const startBoundarySegments: readonly JunctionBoundarySegment[] =
        getSectionJunctionBoundarySegments(
            section.startJunctionId,
            junctionsById,
        );
    const endBoundarySegments: readonly JunctionBoundarySegment[] =
        getSectionJunctionBoundarySegments(
            section.endJunctionId,
            junctionsById,
        );
    const additionalBoundarySets: readonly JunctionBoundarySet[] =
        getOtherJunctionBoundarySets(
            section.startJunctionId,
            section.endJunctionId,
            junctionsById,
        );
    const lines: readonly RoadMarking[] = buildProfileLineMarkings(
        parent,
        section.id,
        section.pathPoints,
        section.profile,
        startInset,
        endInset,
        'section',
        standard,
        startBoundarySegments,
        endBoundarySegments,
        additionalBoundarySets,
        getControlMarkingInset(section.startJunctionId),
        getControlMarkingInset(section.endJunctionId),
        longitudinalOverrides,
        dividerIntervals,
        crosswalks.filter(
            (crosswalk) =>
                crosswalk.kind === 'segment' &&
                crosswalk.approach.segmentId === section.id,
        ),
    );
    const arrows: readonly RoadMarking[] = buildDirectionalArrowMarkings(
        parent,
        section.id,
        section.pathPoints,
        section.profile,
        startInset,
        endInset,
        startBoundarySegments,
        endBoundarySegments,
        additionalBoundarySets,
        standard,
    );

    return splitMarkingsAroundSegmentCrosswalks(
        [
            ...lines,
            ...buildMedianMarkings(
                parent,
                section,
                startInset,
                endInset,
                standard,
            ),
            ...arrows,
        ],
        section.pathPoints,
        crosswalks.filter(
            (crosswalk) =>
                crosswalk.kind === 'segment' &&
                crosswalk.approach.segmentId === section.id,
        ),
    );
}

function splitMarkingsAroundSegmentCrosswalks(
    markings: readonly RoadMarking[],
    sectionPath: readonly RoadPoint[],
    crosswalks: readonly RoadCrosswalk[],
): readonly RoadMarking[] {
    if (crosswalks.length === 0) {
        return markings;
    }

    return markings.flatMap((marking) => {
        if (
            marking.kind === 'directional-arrow' ||
            marking.kind === 'stop-line' ||
            marking.kind === 'yield-line' ||
            marking.kind === 'pavement-symbol'
        ) {
            return marking.kind === 'directional-arrow' &&
                crosswalks.some(
                    (crosswalk) =>
                        distanceAlongPath(sectionPath, crosswalk.center) >=
                            distanceAlongPath(sectionPath, marking.position) -
                                standardCrosswalkDepth(crosswalk) / 2 &&
                        distanceAlongPath(sectionPath, crosswalk.center) <=
                            distanceAlongPath(sectionPath, marking.position) +
                                standardCrosswalkDepth(crosswalk) / 2,
                )
                ? []
                : [marking];
        }

        if (marking.kind === 'double-solid-line') {
            const paths = marking.paths.map((path) =>
                splitMarkingPath(path, crosswalks),
            );
            const count = Math.min(paths[0].length, paths[1].length);
            return Array.from({ length: count }, (_, index): RoadMarking => ({
                ...marking,
                id: `${marking.id}:part:${index}`,
                paths: Object.freeze([
                    paths[0][index],
                    paths[1][index],
                ] as const),
            }));
        }

        if (marking.kind !== 'dashed-line' && marking.kind !== 'solid-line') {
            return [marking];
        }

        const paths = splitMarkingPath(marking.path, crosswalks);
        return paths.map((path, index): RoadMarking => ({
            ...marking,
            id: `${marking.id}:part:${index}`,
            path,
        }));
    });
}

function splitMarkingPath(
    path: RoadMarkingPath,
    crosswalks: readonly RoadCrosswalk[],
): readonly RoadMarkingPath[] {
    const length = path.endDistance;
    const excluded = crosswalks
        .map((crosswalk) => {
            const centerDistance = distanceAlongPath(
                path.points,
                crosswalk.center,
            );
            const halfDepth = standardCrosswalkDepth(crosswalk) / 2;
            return [
                Math.max(path.startDistance, centerDistance - halfDepth),
                Math.min(length, centerDistance + halfDepth),
            ] as const;
        })
        .sort((first, second) => first[0] - second[0]);
    const ranges: Array<readonly [number, number]> = [];
    let cursor = path.startDistance;
    for (const [start, end] of excluded) {
        if (start > cursor + MINIMUM_PATH_LENGTH) {
            ranges.push([cursor, start]);
        }
        cursor = Math.max(cursor, end);
    }
    if (cursor < length - MINIMUM_PATH_LENGTH) {
        ranges.push([cursor, length]);
    }
    return ranges.flatMap(([start, end]) => {
        const result = createMarkingPath(path.points, start, end);
        return result === null ? [] : [result];
    });
}

function standardCrosswalkDepth(crosswalk: RoadCrosswalk): number {
    return crosswalk.nearEdgeDistance - crosswalk.farEdgeDistance;
}

function distanceAlongPath(
    points: readonly RoadPoint[],
    target: RoadPoint,
): number {
    let travelled = 0;
    let bestDistance = 0;
    let bestError = Number.POSITIVE_INFINITY;
    for (let index = 0; index < points.length - 1; index += 1) {
        const start = points[index];
        const end = points[index + 1];
        const dx = end.x - start.x;
        const dz = end.z - start.z;
        const lengthSquared = dx * dx + dz * dz;
        const length = Math.sqrt(lengthSquared);
        const progress =
            lengthSquared <= MINIMUM_PATH_LENGTH
                ? 0
                : Math.max(
                      0,
                      Math.min(
                          1,
                          ((target.x - start.x) * dx +
                              (target.z - start.z) * dz) /
                              lengthSquared,
                      ),
                  );
        const projected = {
            x: start.x + dx * progress,
            z: start.z + dz * progress,
        };
        const error = Math.hypot(
            target.x - projected.x,
            target.z - projected.z,
        );
        if (error < bestError) {
            bestError = error;
            bestDistance = travelled + length * progress;
        }
        travelled += length;
    }
    return bestDistance;
}

function buildJunctionMarkings(
    junction: RoadJunctionPolygon,
    standard: RoadMarkingStandard,
    additionalBoundarySets: readonly JunctionBoundarySet[] = [],
): readonly RoadMarking[] {
    if (junction.pathPoints === null || junction.pathProfiles === null) {
        return [];
    }

    const [startProfile, endProfile] = junction.pathProfiles;

    const parent: RoadMarkingParent = Object.freeze({
        type: 'junction',
        id: junction.nodeId,
    });

    if (startProfile !== endProfile) {
        return buildProfileTransitionMarkings(
            parent,
            junction.nodeId,
            junction.pathPoints,
            [startProfile, endProfile],
            junction.transition,
            standard,
            additionalBoundarySets,
        );
    }

    return buildProfileLineMarkings(
        parent,
        junction.nodeId,
        junction.pathPoints,
        startProfile,
        0,
        0,
        'junction',
        standard,
        [],
        [],
        additionalBoundarySets,
    );
}

function buildProfileLineMarkings(
    parent: RoadMarkingParent,
    parentId: string,
    points: readonly RoadPoint[],
    profile: RoadProfile,
    startInset: number,
    endInset: number,
    idPrefix: 'junction' | 'section',
    standard: RoadMarkingStandard,
    startBoundarySegments: readonly JunctionBoundarySegment[] = [],
    endBoundarySegments: readonly JunctionBoundarySegment[] = [],
    additionalBoundarySets: readonly JunctionBoundarySet[] = [],
    dividerStartExtra: number = 0,
    dividerEndExtra: number = 0,
    longitudinalOverrides: readonly SectionLongitudinalOverride[] = [],
    dividerIntervals?: SectionLaneDividerInterval[],
    segmentCrosswalks: readonly RoadCrosswalk[] = [],
): readonly RoadMarking[] {
    const path: readonly RoadPoint[] | null = normalizeRoadPath(points);

    if (path === null) {
        return [];
    }

    if (calculateRoadPathLength(path) <= MINIMUM_PATH_LENGTH) {
        return [];
    }

    const dividerPresentations: readonly RoadDividerPresentation[] =
        getProfileMarkingPresentation(standard, profile).dividerPresentations;
    const shouldSuppressShortDash: boolean =
        standard.shouldSuppressShortJunctionDash &&
        (startInset > 0 ||
            endInset > 0 ||
            startBoundarySegments.length > 0 ||
            endBoundarySegments.length > 0);
    const centerPathLength: number = calculateRoadPathLength(path);
    const boundaries: readonly LongitudinalMarkingBoundary[] =
        longitudinalOverrides.length === 0
            ? []
            : getLongitudinalMarkingBoundaries(profile, standard.edgeInset);
    const getBoundaryOverrides = (
        offset: number,
        boundaryPath: readonly RoadPoint[],
    ): readonly PatternInterval[] => {
        const boundary: LongitudinalMarkingBoundary | undefined =
            boundaries.find(
                (candidate) =>
                    Math.abs(candidate.offset - offset) <= MINIMUM_PATH_LENGTH,
            );
        const boundaryPathLength: number =
            calculateRoadPathLength(boundaryPath);

        return boundary === undefined
            ? []
            : longitudinalOverrides
                  .filter((override) => override.boundary === boundary.id)
                  .map((override) => ({
                      from: scalePathDistance(
                          override.startDistance,
                          centerPathLength,
                          boundaryPathLength,
                      ),
                      pattern: override.pattern,
                      solidSide: override.solidSide,
                      to: scalePathDistance(
                          override.endDistance,
                          centerPathLength,
                          boundaryPathLength,
                      ),
                  }));
    };
    const markings: RoadMarking[] = [
        ...buildRoadEdgeMarkings(
            parent,
            parentId,
            path,
            profile,
            startInset,
            calculateRoadPathLength(path) - endInset,
            idPrefix,
            standard,
            startBoundarySegments,
            endBoundarySegments,
            additionalBoundarySets,
            getBoundaryOverrides,
            shouldSuppressShortDash,
        ),
    ];

    const dashedDividers: readonly RoadDividerPresentation[] =
        dividerPresentations.filter(
            (divider: RoadDividerPresentation) => divider.pattern === 'dashed',
        );

    for (const [index, divider] of dashedDividers.entries()) {
        const dividerPath: readonly RoadPoint[] = offsetRoadPath(
            path,
            getDividerOffset(profile, divider, dividerPresentations),
        );
        const markingPath: RoadMarkingPath | null = createSectionMarkingPath(
            dividerPath,
            startInset,
            endInset,
            startBoundarySegments,
            endBoundarySegments,
            additionalBoundarySets,
        );
        if (markingPath === null) {
            continue;
        }

        // Lane lines turn solid on the approach to a junction and stop at the
        // stop line, so vehicles do not change lanes in front of it.
        // A turn lane has a solid line along its whole queue.
        const solidLength: number =
            idPrefix !== 'section'
                ? 0
                : isTurnLaneDivider(
                        profile,
                        getDividerOffset(
                            profile,
                            divider,
                            dividerPresentations,
                        ),
                    )
                  ? Infinity
                  : standard.approachSolidLength;
        const hasStartApproach: boolean =
            solidLength > 0 &&
            (startInset > 0 || startBoundarySegments.length > 0);
        const hasEndApproach: boolean =
            solidLength > 0 && (endInset > 0 || endBoundarySegments.length > 0);
        const startDividerDistance: number =
            markingPath.startDistance + dividerStartExtra;
        const endDividerDistance: number =
            markingPath.endDistance - dividerEndExtra;
        const dashStart: number = hasStartApproach
            ? Math.min(endDividerDistance, startDividerDistance + solidLength)
            : startDividerDistance;
        const dashEnd: number = hasEndApproach
            ? Math.max(dashStart, endDividerDistance - solidLength)
            : endDividerDistance;
        const solidRanges: readonly (readonly [number, number])[] = [
            ...(hasStartApproach
                ? ([[startDividerDistance, dashStart]] as const)
                : []),
            ...(hasEndApproach
                ? ([[dashEnd, endDividerDistance]] as const)
                : []),
        ];
        const dividerOverrides: readonly PatternInterval[] =
            getBoundaryOverrides(
                getDividerOffset(profile, divider, dividerPresentations),
                dividerPath,
            );
        const automaticIntervals: readonly PatternInterval[] = [
            ...solidRanges.map(([from, to]): PatternInterval => ({
                from,
                pattern: 'solid',
                to,
            })),
            { from: dashStart, pattern: 'dashed', to: dashEnd },
        ];
        if (dividerIntervals !== undefined && idPrefix === 'section') {
            const boundary = getLongitudinalMarkingBoundaries(
                profile,
                standard.edgeInset,
            ).find(
                (candidate) =>
                    candidate.role === 'lane-divider' &&
                    Math.abs(
                        candidate.offset -
                            getDividerOffset(
                                profile,
                                divider,
                                dividerPresentations,
                            ),
                    ) <= MINIMUM_PATH_LENGTH,
            );
            if (boundary !== undefined) {
                const intervals = applyPatternOverrides(
                    automaticIntervals,
                    dividerOverrides,
                    startDividerDistance,
                    endDividerDistance,
                );
                collectDividerIntervals(
                    dividerIntervals,
                    parentId,
                    boundary.id,
                    dividerPath,
                    centerPathLength,
                    intervals,
                    segmentCrosswalks,
                );
            }
        }

        if (dividerOverrides.length > 0) {
            markings.push(
                ...buildPatternIntervalMarkings(
                    `${idPrefix}:${parentId}:lane-divider:${index}`,
                    parent,
                    dividerPath,
                    applyPatternOverrides(
                        automaticIntervals,
                        dividerOverrides,
                        startDividerDistance,
                        endDividerDistance,
                    ),
                    divider.role,
                    divider.color,
                    standard,
                    shouldSuppressShortDash,
                ),
            );
            continue;
        }

        const marking: DashedRoadLineMarking | null = createDashedLineMarking(
            `${idPrefix}:${parentId}:lane-divider:${index}`,
            parent,
            dividerPath,
            dashStart,
            dashEnd,
            divider.role,
            divider.color,
            standard,
            shouldSuppressShortDash,
        );

        if (marking !== null) {
            markings.push(marking);
        }

        for (const [solidIndex, [from, to]] of solidRanges.entries()) {
            const solidPath: RoadMarkingPath | null =
                to - from > MINIMUM_PATH_LENGTH
                    ? createMarkingPath(dividerPath, from, to)
                    : null;

            if (solidPath !== null) {
                markings.push(
                    createSolidLineMarkingFromPath(
                        `${idPrefix}:${parentId}:lane-divider:${index}:approach:${solidIndex}`,
                        parent,
                        solidPath,
                        divider.role,
                        divider.color,
                        standard,
                    ),
                );
            }
        }
    }

    const doubleSolidDivider: RoadDividerPresentation | undefined =
        dividerPresentations.find(
            (divider: RoadDividerPresentation) =>
                divider.pattern === 'double-solid',
        );
    const { centerOffset, medianWidth } = getRoadProfileDescriptor(profile);
    const centerPath: readonly RoadPoint[] = offsetRoadPath(
        path,
        centerOffset - medianWidth / 2,
    );
    const centerOverrides: readonly PatternInterval[] =
        doubleSolidDivider === undefined
            ? []
            : getBoundaryOverrides(
                  getDividerOffset(
                      profile,
                      doubleSolidDivider,
                      dividerPresentations,
                  ),
                  centerPath,
              );

    if (doubleSolidDivider !== undefined && centerOverrides.length > 0) {
        const limits: RoadMarkingPathLimits = getSharedDoubleSolidPathLimits(
            offsetRoadPath(centerPath, -standard.doubleSolidLineGap / 2),
            offsetRoadPath(centerPath, standard.doubleSolidLineGap / 2),
            startInset,
            calculateRoadPathLength(centerPath) - endInset,
            startBoundarySegments,
            endBoundarySegments,
            additionalBoundarySets,
        );

        return [
            ...markings,
            ...buildPatternIntervalMarkings(
                `${idPrefix}:${parentId}:opposing-divider`,
                parent,
                centerPath,
                applyPatternOverrides(
                    [
                        {
                            from: limits.startDistance,
                            pattern: 'double-solid',
                            to: limits.endDistance,
                        },
                    ],
                    centerOverrides,
                    limits.startDistance,
                    limits.endDistance,
                ),
                doubleSolidDivider.role,
                doubleSolidDivider.color,
                standard,
                shouldSuppressShortDash,
            ),
        ];
    }

    const doubleSolid: DoubleSolidRoadLineMarking | null =
        doubleSolidDivider === undefined
            ? null
            : createDoubleSolidLineMarking(
                  `${idPrefix}:${parentId}:opposing-divider`,
                  parent,
                  centerPath,
                  [
                      -standard.doubleSolidLineGap / 2,
                      standard.doubleSolidLineGap / 2,
                  ],
                  startInset,
                  calculateRoadPathLength(centerPath) - endInset,
                  doubleSolidDivider.role,
                  doubleSolidDivider.color,
                  standard,
                  startBoundarySegments,
                  endBoundarySegments,
                  additionalBoundarySets,
              );

    return doubleSolid === null ? markings : [...markings, doubleSolid];
}

function collectDividerIntervals(
    result: SectionLaneDividerInterval[],
    sectionId: string,
    boundary: LongitudinalMarkingBoundaryId,
    path: readonly RoadPoint[],
    centerLength: number,
    intervals: readonly PatternInterval[],
    crosswalks: readonly RoadCrosswalk[],
): void {
    const pathLength: number = calculateRoadPathLength(path);
    for (const interval of intervals) {
        const markingPath = createMarkingPath(path, interval.from, interval.to);
        if (markingPath === null) continue;
        const intersectingCrosswalks = crosswalks.filter((crosswalk) => {
            const center: number = distanceAlongPath(path, crosswalk.center);
            const halfDepth: number = standardCrosswalkDepth(crosswalk) / 2;
            return (
                center + halfDepth >= markingPath.startDistance &&
                center - halfDepth <= markingPath.endDistance
            );
        });
        const paths = splitMarkingPath(markingPath, intersectingCrosswalks);
        for (const part of paths) {
            result.push({
                boundary,
                endDistance: scalePathDistance(
                    part.endDistance,
                    pathLength,
                    centerLength,
                ),
                pattern: interval.pattern,
                sectionId,
                startDistance: scalePathDistance(
                    part.startDistance,
                    pathLength,
                    centerLength,
                ),
            });
        }
    }
}

function buildProfileTransitionMarkings(
    parent: RoadMarkingParent,
    junctionId: string,
    points: readonly RoadPoint[],
    [startProfile, endProfile]: readonly [RoadProfile, RoadProfile],
    transition: RoadTransition | null,
    standard: RoadMarkingStandard,
    additionalBoundarySets: readonly JunctionBoundarySet[] = [],
): readonly RoadMarking[] {
    const path: readonly RoadPoint[] | null = normalizeRoadPath(points);

    if (path === null) {
        return [];
    }

    const fullPath: RoadMarkingPath | null = createMarkingPath(
        path,
        0,
        calculateRoadPathLength(path),
    );

    if (fullPath === null) {
        return [];
    }

    const edgeMarkings: readonly SolidRoadLineMarking[] =
        buildProfileTransitionEdgeMarkings(
            parent,
            junctionId,
            path,
            startProfile,
            endProfile,
            transition,
            standard,
            additionalBoundarySets,
        );
    if (transition !== null && transition.turnLanes !== null) {
        return [
            ...edgeMarkings,
            ...buildTurnLaneMarkings(
                parent,
                `junction:${junctionId}:profile-transition`,
                createTurnLaneMarkings(
                    path,
                    [startProfile, endProfile],
                    transition.turnLanes,
                ),
                standard,
            ),
        ];
    }
    const transitionPresentation = standard.profileTransition;
    const hasAsymmetricRoad: boolean =
        hasUnequalDirections(startProfile) || hasUnequalDirections(endProfile);
    const centrePattern =
        hasAsymmetricRoad ||
        isWideRoadProfile(startProfile) ||
        isWideRoadProfile(endProfile)
            ? transitionPresentation.wideCentrePattern
            : transitionPresentation.narrowCentrePattern;
    const centrePath: readonly RoadPoint[] = offsetRoadPathByPoint(
        path,
        getJoinCenterOffsets(path, [startProfile, endProfile], transition),
    );
    const centreMarking: RoadMarking | null =
        isOneWayRoadProfile(startProfile) && isOneWayRoadProfile(endProfile)
            ? null
            : centrePattern === 'double-solid'
              ? createDoubleSolidLineMarking(
                    `junction:${junctionId}:profile-transition:centre`,
                    parent,
                    centrePath,
                    [
                        -standard.doubleSolidLineGap / 2,
                        standard.doubleSolidLineGap / 2,
                    ],
                    0,
                    calculateRoadPathLength(centrePath),
                    'profile-transition',
                    transitionPresentation.transitionCentreColor,
                    standard,
                    [],
                    [],
                    additionalBoundarySets,
                )
              : createSolidLineMarking(
                    `junction:${junctionId}:profile-transition:centre`,
                    parent,
                    centrePath,
                    0,
                    calculateRoadPathLength(centrePath),
                    'profile-transition',
                    transitionPresentation.transitionCentreColor,
                    standard,
                    [],
                    [],
                    additionalBoundarySets,
                );

    return [
        ...edgeMarkings,
        ...(centreMarking === null ? [] : [centreMarking]),
        ...createTransitionLaneLines(
            startProfile,
            endProfile,
            transition,
        ).flatMap(({ id, line }) =>
            buildTransitionLaneLine(
                parent,
                `junction:${junctionId}:profile-transition:${id}`,
                path,
                line,
                standard,
            ),
        ),
    ];
}

/** Paints the lines and the island in front of turn lanes. */
function buildTurnLaneMarkings(
    parent: RoadMarkingParent,
    idBase: string,
    { island, islandAxis, lines }: TurnLaneMarkings,
    standard: RoadMarkingStandard,
): readonly RoadMarking[] {
    const { dividerColor, transitionCentreColor } = standard.profileTransition;
    const halfGap: number = standard.doubleSolidLineGap / 2;
    const painted: readonly (RoadMarking | null)[] = lines.map(
        ({ id, pattern, points }) => {
            const length: number = calculateRoadPathLength(points);
            if (pattern === 'double-solid') {
                return createDoubleSolidLineMarking(
                    `${idBase}:${id}`,
                    parent,
                    points,
                    [-halfGap, halfGap],
                    0,
                    length,
                    'profile-transition',
                    transitionCentreColor,
                    standard,
                );
            }
            const line: DashedRoadLineMarking | null = createDashedLineMarking(
                `${idBase}:${id}`,
                parent,
                points,
                0,
                length,
                'profile-transition',
                dividerColor,
                standard,
                true,
            );

            return line === null || pattern === 'dashed'
                ? line
                : createDottedLine(line, standard);
        },
    );

    return [
        ...painted.filter((marking) => marking !== null),
        ...(island === null
            ? []
            : [
                  buildIslandHatching(
                      parent,
                      idBase,
                      island,
                      islandAxis ?? {
                          direction: getRoadDirection(island),
                          origin: null,
                      },
                      standard,
                  ),
              ]),
    ];
}

function buildIslandHatching(
    parent: RoadMarkingParent,
    idBase: string,
    island: readonly RoadPoint[],
    /** A shared origin continues the lines of an adjoining island. */
    {
        direction,
        origin,
    }: {
        readonly direction: RoadPoint;
        readonly origin: RoadPoint | null;
    },
    { profileTransition }: RoadMarkingStandard,
): RoadMarking {
    return {
        color: profileTransition.transitionCentreColor,
        id: `${idBase}:island-hatching`,
        kind: 'pavement-symbol',
        parent,
        polygons: createIslandCrosshatchPolygons(island, {
            ...(origin === null ? {} : { axisOrigin: origin }),
            pattern: 'diagonal',
            trafficDirection: direction,
        }),
        role: 'channelizing',
        symbol: { pattern: 'diagonal', type: 'island-crosshatch' },
    };
}

/**
 * Paints the island of a section and its second side. The first side is the
 * ordinary line between both directions.
 */
function buildMedianMarkings(
    parent: RoadMarkingParent,
    section: RoadRenderSection,
    startInset: number,
    endInset: number,
    standard: RoadMarkingStandard,
): readonly RoadMarking[] {
    const { medianWidth } = getRoadProfileDescriptor(section.profile);
    if (medianWidth === 0) return [];
    const path: readonly RoadPoint[] = trimRoadPath(
        section.pathPoints,
        startInset,
        endInset,
    );
    const [left, right] = [-medianWidth / 2, medianWidth / 2].map((offset) =>
        offsetRoadPath(path, offset),
    );
    const idBase: string = `section:${section.id}:median`;
    const line = createDoubleSolidLineMarking(
        `${idBase}:line`,
        parent,
        right,
        [-standard.doubleSolidLineGap / 2, standard.doubleSolidLineGap / 2],
        0,
        calculateRoadPathLength(right),
        'opposing-direction-divider',
        standard.profileTransition.transitionCentreColor,
        standard,
    );

    return [
        ...(line === null ? [] : [line]),
        buildIslandHatching(
            parent,
            idBase,
            [...left, ...[...right].reverse()],
            getIslandAxis(
                section.pathPoints,
                getTurnLaneProfileParts(section.profile)?.direction ===
                    'forward'
                    ? 'start'
                    : 'end',
            ),
            standard,
        ),
    ];
}

/** Paints the lines that lead through lanes sideways across junctions. */
function buildThroughLaneGuides(
    graph: LaneGraph,
    junctionsById: ReadonlyMap<string, RoadJunctionPolygon>,
    standard: RoadMarkingStandard,
): readonly RoadMarking[] {
    return findThroughLaneGuides(
        graph,
        (nodeId) => junctionsById.get(nodeId)?.pathPoints === null,
    ).flatMap(({ id, nodeId, points }) => {
        const line = createDashedLineMarking(
            `junction:${nodeId}:through-lane:${id}`,
            { id: nodeId, type: 'junction' },
            points,
            0,
            calculateRoadPathLength(points),
            'profile-transition',
            standard.profileTransition.dividerColor,
            standard,
            true,
        );

        return line === null ? [] : [createDottedLine(line, standard)];
    });
}

/** Returns the direction of the first side of an island outline. */
function getRoadDirection(island: readonly RoadPoint[]): RoadPoint {
    return calculateUnitDirection(
        island[0],
        island[Math.floor(island.length / 2) - 1],
    );
}

function createDottedLine(
    line: DashedRoadLineMarking,
    { dotGap, dotLength }: RoadMarkingStandard,
): DashedRoadLineMarking {
    return Object.freeze({
        ...line,
        dashLength: dotLength,
        gapLength: dotGap,
    });
}

/** Tests whether a line separates a turn lane from the lane beside it. */
function isTurnLaneDivider(profile: RoadProfile, offset: number): boolean {
    const { backwardLaneCenterOffsets, forwardLaneCenterOffsets, laneWidth } =
        getRoadProfileDescriptor(profile);

    return (
        [
            ['forward', forwardLaneCenterOffsets],
            ['backward', backwardLaneCenterOffsets],
        ] as const
    ).some(([direction, centers]) =>
        centers.some(
            (center, index) =>
                getTurnLaneSide(profile, direction, index) !== null &&
                Math.abs(Math.abs(center - offset) - laneWidth / 2) <=
                    MINIMUM_PATH_LENGTH,
        ),
    );
}

function buildTransitionLaneLine(
    parent: RoadMarkingParent,
    id: string,
    path: readonly RoadPoint[],
    line: TransitionLaneLine,
    standard: RoadMarkingStandard,
): readonly DashedRoadLineMarking[] {
    const { dashed, dotted } = createTransitionLaneLinePaths(path, line);
    const createLine = (
        points: readonly RoadPoint[] | null,
        lineId: string,
    ): DashedRoadLineMarking | null =>
        points === null
            ? null
            : createDashedLineMarking(
                  lineId,
                  parent,
                  points,
                  0,
                  calculateRoadPathLength(points),
                  'profile-transition',
                  standard.profileTransition.dividerColor,
                  standard,
                  true,
              );
    const dottedLine: DashedRoadLineMarking | null = createLine(
        dotted,
        `${id}:dotted`,
    );

    return [
        createLine(dashed, id),
        dottedLine === null ? null : createDottedLine(dottedLine, standard),
    ].filter((marking) => marking !== null);
}

/**
 * Lists the lines between the lanes of each direction of two joined roads.
 *
 * The lines follow the centre line of a two-way road, or the middle of a one-way
 * road. Where the centre line takes a lane from one direction, they follow the
 * edge of the road instead, because the outer lanes stay beside it. A one-way
 * road and a two-way road share no lane line.
 */
function createTransitionLaneLines(
    startProfile: RoadProfile,
    endProfile: RoadProfile,
    transition: RoadTransition | null,
): readonly { readonly id: string; readonly line: TransitionLaneLine }[] {
    const isOneWay: boolean = isOneWayRoadProfile(startProfile);
    if (isOneWay !== isOneWayRoadProfile(endProfile) || transition === null) {
        return [];
    }
    const descriptors = [startProfile, endProfile].map(
        getRoadProfileDescriptor,
    );
    const { laneWidth } = descriptors[0];
    const centers: readonly number[] = descriptors.map(
        ({ centerOffset }) => centerOffset,
    );
    const centerShift: number = Math.abs(centers[1] - centers[0]);

    return (['backward', 'forward'] as const).flatMap((direction) => {
        const isForward: boolean = direction === 'forward';
        const side: -1 | 1 = isForward ? 1 : -1;
        const edges: readonly number[] = descriptors.map(
            ({ leftBoundaryOffset, rightBoundaryOffset }) =>
                isForward ? rightBoundaryOffset : leftBoundaryOffset,
        );
        const isBesideEdge: boolean =
            centerShift > MINIMUM_PATH_LENGTH &&
            Math.abs(edges[1] - edges[0]) <= centerShift + MINIMUM_PATH_LENGTH;
        const getPathOffset = (road: 0 | 1, offset: number): number =>
            isBesideEdge
                ? edges[road] - side * offset * laneWidth
                : centers[road] + side * offset * laneWidth;
        const [start, end] = [startProfile, endProfile].map((profile) =>
            getRoadProfileLaneCount(profile, isOneWay ? 'forward' : direction),
        );
        // Each half of a one-way road holds half of its lanes.
        const [startEdge, endEdge] = [start, end].map((count) =>
            isOneWay ? count / 2 : count,
        );
        const widest: number = Math.max(startEdge, endEdge);
        const isLine = (edge: number, offset: number): boolean =>
            offset < edge && Number.isInteger(edge - offset);
        // The middle line of a one-way road belongs to its right half.
        const first: number = !isOneWay
            ? 1
            : isForward
              ? widest % 1
              : 1 - (widest % 1);

        return Array.from(
            { length: Math.max(0, Math.ceil(widest - first)) },
            (_, index) => {
                const offset: number = first + index;

                return {
                    id: `${direction}:${offset}`,
                    line: {
                        endLaneEdge: endEdge * laneWidth,
                        hasLineAtEnd: isLine(endEdge, offset),
                        hasLineAtStart: isLine(startEdge, offset),
                        isOpening:
                            isOneWay || isForward ? end > start : start > end,
                        laneWidth,
                        offset: offset * laneWidth,
                        pathOffsets: [
                            getPathOffset(0, offset),
                            getPathOffset(1, offset),
                        ] as const,
                        startLaneEdge: startEdge * laneWidth,
                        taper: isForward ? transition.right : transition.left,
                    },
                };
            },
        );
    });
}

function buildRoadEdgeMarkings(
    parent: RoadMarkingParent,
    parentId: string,
    path: readonly RoadPoint[],
    profile: RoadProfile,
    startDistance: number,
    endDistance: number,
    idPrefix: 'junction' | 'section',
    standard: RoadMarkingStandard,
    startBoundarySegments: readonly JunctionBoundarySegment[] = [],
    endBoundarySegments: readonly JunctionBoundarySegment[] = [],
    additionalBoundarySets: readonly JunctionBoundarySet[] = [],
    getBoundaryOverrides: (
        offset: number,
        boundaryPath: readonly RoadPoint[],
    ) => readonly PatternInterval[] = () => [],
    shouldSuppressShortDash: boolean = false,
): readonly RoadMarking[] {
    const edgeBoundaries: readonly LongitudinalMarkingBoundary[] =
        getLongitudinalMarkingBoundaries(profile, standard.edgeInset).filter(
            (boundary) => boundary.role === 'road-edge',
        );
    const centerPathLength: number = calculateRoadPathLength(path);

    return ROAD_EDGE_SIDES.flatMap((side: -1 | 1, index: number) => {
        const boundary: LongitudinalMarkingBoundary | undefined =
            edgeBoundaries[index];
        if (boundary === undefined) {
            return [];
        }
        const edgePath: readonly RoadPoint[] = offsetRoadPath(
            path,
            boundary.offset,
        );
        const edgePathLength: number = calculateRoadPathLength(edgePath);
        const edgeOverrides: readonly PatternInterval[] = getBoundaryOverrides(
            boundary.offset,
            edgePath,
        );

        if (edgeOverrides.length > 0) {
            const limits: RoadMarkingPathLimits = getJunctionClippedPathLimits(
                edgePath,
                scalePathDistance(
                    startDistance,
                    centerPathLength,
                    edgePathLength,
                ),
                scalePathDistance(
                    endDistance,
                    centerPathLength,
                    edgePathLength,
                ),
                startBoundarySegments,
                endBoundarySegments,
                additionalBoundarySets,
            );

            return buildPatternIntervalMarkings(
                `${idPrefix}:${parentId}:road-edge:${index}`,
                parent,
                edgePath,
                applyPatternOverrides(
                    [
                        {
                            from: limits.startDistance,
                            pattern: 'solid',
                            to: limits.endDistance,
                        },
                    ],
                    edgeOverrides,
                    limits.startDistance,
                    limits.endDistance,
                ),
                'road-edge',
                getRoadEdgeColor(profile, side, standard),
                standard,
                shouldSuppressShortDash,
            );
        }

        const markingPath: RoadMarkingPath | null = getClippedMarkingPath(
            edgePath,
            scalePathDistance(startDistance, centerPathLength, edgePathLength),
            scalePathDistance(endDistance, centerPathLength, edgePathLength),
            startBoundarySegments,
            endBoundarySegments,
            additionalBoundarySets,
        );
        const marking: SolidRoadLineMarking | null =
            markingPath === null
                ? null
                : createSolidLineMarkingFromPath(
                      `${idPrefix}:${parentId}:road-edge:${index}`,
                      parent,
                      markingPath,
                      'road-edge',
                      getRoadEdgeColor(profile, side, standard),
                      standard,
                  );

        return marking === null ? [] : [marking];
    });
}

/**
 * Describes one pattern over a distance range of a line path.
 */
interface PatternInterval {
    readonly from: number;
    readonly pattern: LongitudinalMarkingPattern;
    readonly solidSide?: LongitudinalMarkingSide;
    readonly to: number;
}

/**
 * Replaces the automatic pattern of a line wherever an override applies.
 *
 * Overrides are clamped to the automatic clipping limits, so a custom line
 * never reaches into a junction, across a crosswalk, or past a STOP or YIELD
 * marking.
 */
function applyPatternOverrides(
    automatic: readonly PatternInterval[],
    overrides: readonly PatternInterval[],
    limitFrom: number,
    limitTo: number,
): readonly PatternInterval[] {
    const clamped: readonly PatternInterval[] = overrides
        .map((override) => ({
            ...override,
            from: Math.max(limitFrom, Math.min(override.from, override.to)),
            to: Math.min(limitTo, Math.max(override.from, override.to)),
        }))
        .filter((override) => override.to - override.from > MINIMUM_PATH_LENGTH)
        .sort((first, second) => first.from - second.from);
    const remaining: PatternInterval[] = automatic.flatMap((interval) => {
        let parts: readonly PatternInterval[] = [interval];

        for (const override of clamped) {
            parts = parts.flatMap((part) =>
                override.to <= part.from || override.from >= part.to
                    ? [part]
                    : [
                          ...(part.from < override.from
                              ? [{ ...part, to: override.from }]
                              : []),
                          ...(part.to > override.to
                              ? [{ ...part, from: override.to }]
                              : []),
                      ],
            );
        }

        return parts;
    });

    return [...remaining, ...clamped]
        .filter((interval) => interval.to - interval.from > MINIMUM_PATH_LENGTH)
        .sort((first, second) => first.from - second.from);
}

/**
 * Paints the intervals of one line with the existing line primitives.
 *
 * A double or asymmetric line uses two strokes at the regional double-line
 * spacing around the line path.
 */
function buildPatternIntervalMarkings(
    idBase: string,
    parent: RoadMarkingParent,
    linePath: readonly RoadPoint[],
    intervals: readonly PatternInterval[],
    role: RoadMarkingRole,
    color: RoadMarkingColor,
    standard: RoadMarkingStandard,
    shouldSuppressShortDash: boolean,
): readonly RoadMarking[] {
    const halfGap: number = standard.doubleSolidLineGap / 2;

    return intervals.flatMap((interval, index): readonly RoadMarking[] => {
        const id: string = `${idBase}:interval:${index}`;
        const solid = (
            points: readonly RoadPoint[],
            suffix: string,
        ): readonly RoadMarking[] => {
            const markingPath: RoadMarkingPath | null = createMarkingPath(
                points,
                interval.from,
                interval.to,
            );

            return markingPath === null
                ? []
                : [
                      createSolidLineMarkingFromPath(
                          `${id}${suffix}`,
                          parent,
                          markingPath,
                          role,
                          color,
                          standard,
                      ),
                  ];
        };
        const dashed = (
            points: readonly RoadPoint[],
            suffix: string,
        ): readonly RoadMarking[] => {
            const marking: DashedRoadLineMarking | null =
                createDashedLineMarking(
                    `${id}${suffix}`,
                    parent,
                    points,
                    interval.from,
                    interval.to,
                    role,
                    color,
                    standard,
                    shouldSuppressShortDash,
                );

            return marking === null ? [] : [marking];
        };

        switch (interval.pattern) {
            case 'disabled':
                return [];
            case 'solid':
                return solid(linePath, '');
            case 'dashed':
                return dashed(linePath, '');
            case 'double-solid': {
                const first: RoadMarkingPath | null = createMarkingPath(
                    offsetRoadPath(linePath, -halfGap),
                    interval.from,
                    interval.to,
                );
                const second: RoadMarkingPath | null = createMarkingPath(
                    offsetRoadPath(linePath, halfGap),
                    interval.from,
                    interval.to,
                );

                return first === null || second === null
                    ? []
                    : [
                          Object.freeze({
                              color,
                              id,
                              kind: 'double-solid-line',
                              lineGap: halfGap * 2,
                              parent,
                              paths: Object.freeze([first, second] as const),
                              role,
                              width: standard.lineWidth,
                          }),
                      ];
            }
            case 'solid-dashed': {
                const solidOffset: number =
                    interval.solidSide === 'right' ? halfGap : -halfGap;

                return [
                    ...solid(offsetRoadPath(linePath, solidOffset), ':solid'),
                    ...dashed(
                        offsetRoadPath(linePath, -solidOffset),
                        ':dashed',
                    ),
                ];
            }
        }
    });
}

function getSectionJunctionBoundarySegments(
    junctionId: string | null,
    junctionsById: ReadonlyMap<string, RoadJunctionPolygon>,
): readonly JunctionBoundarySegment[] {
    return junctionId === null
        ? []
        : (junctionsById.get(junctionId)?.boundarySegments ?? []);
}

function getOtherJunctionBoundarySets(
    startJunctionId: string | null,
    endJunctionId: string | null,
    junctionsById: ReadonlyMap<string, RoadJunctionPolygon>,
): readonly JunctionBoundarySet[] {
    return [...junctionsById.values()]
        .filter(
            (junction: RoadJunctionPolygon) =>
                junction.nodeId !== startJunctionId &&
                junction.nodeId !== endJunctionId,
        )
        .map(
            (
                junction: RoadJunctionPolygon,
            ): readonly JunctionBoundarySegment[] => junction.boundarySegments,
        );
}

function createSectionMarkingPath(
    points: readonly RoadPoint[],
    startInset: number,
    endInset: number,
    startBoundarySegments: readonly JunctionBoundarySegment[],
    endBoundarySegments: readonly JunctionBoundarySegment[],
    additionalBoundarySets: readonly JunctionBoundarySet[] = [],
): RoadMarkingPath | null {
    const pathLength: number = calculateRoadPathLength(points);
    const limits = getJunctionClippedPathLimits(
        points,
        startInset,
        pathLength - endInset,
        startBoundarySegments,
        endBoundarySegments,
        additionalBoundarySets,
    );

    return createMarkingPath(points, limits.startDistance, limits.endDistance);
}

function getClippedMarkingPath(
    points: readonly RoadPoint[],
    startDistance: number,
    endDistance: number,
    startBoundarySegments: readonly JunctionBoundarySegment[],
    endBoundarySegments: readonly JunctionBoundarySegment[],
    additionalBoundarySets: readonly JunctionBoundarySet[] = [],
): RoadMarkingPath | null {
    const limits = getJunctionClippedPathLimits(
        points,
        startDistance,
        endDistance,
        startBoundarySegments,
        endBoundarySegments,
        additionalBoundarySets,
    );

    return createMarkingPath(points, limits.startDistance, limits.endDistance);
}

function scalePathDistance(
    distance: number,
    sourcePathLength: number,
    targetPathLength: number,
): number {
    return sourcePathLength <= MINIMUM_PATH_LENGTH
        ? distance
        : (distance / sourcePathLength) * targetPathLength;
}

function buildProfileTransitionEdgeMarkings(
    parent: RoadMarkingParent,
    junctionId: string,
    path: readonly RoadPoint[],
    startProfile: RoadProfile,
    endProfile: RoadProfile,
    transition: RoadTransition | null,
    standard: RoadMarkingStandard,
    additionalBoundarySets: readonly JunctionBoundarySet[] = [],
): readonly SolidRoadLineMarking[] {
    return ROAD_EDGE_SIDES.flatMap((side: -1 | 1, index: number) => {
        const edgePath: readonly RoadPoint[] | null = createTransitionEdgePath(
            path,
            startProfile,
            endProfile,
            side,
            standard,
            transition,
        );
        if (edgePath === null) {
            return [];
        }

        return createTransitionRoadEdgeMarkings(
            parent,
            junctionId,
            edgePath,
            startProfile,
            endProfile,
            side,
            index,
            calculateRoadPathLength(edgePath),
            standard,
            additionalBoundarySets,
        );
    });
}

function createTransitionRoadEdgeMarkings(
    parent: RoadMarkingParent,
    junctionId: string,
    edgePath: readonly RoadPoint[],
    startProfile: RoadProfile,
    endProfile: RoadProfile,
    side: -1 | 1,
    index: number,
    endDistance: number,
    standard: RoadMarkingStandard,
    additionalBoundarySets: readonly JunctionBoundarySet[],
): readonly SolidRoadLineMarking[] {
    const startColor: RoadMarkingColor = getRoadEdgeColor(
        startProfile,
        side,
        standard,
    );
    const endColor: RoadMarkingColor = getRoadEdgeColor(
        endProfile,
        side,
        standard,
    );

    if (startColor === endColor) {
        const marking: SolidRoadLineMarking | null = createSolidLineMarking(
            `junction:${junctionId}:road-edge:${index}`,
            parent,
            edgePath,
            0,
            endDistance,
            'road-edge',
            startColor,
            standard,
            [],
            [],
            additionalBoundarySets,
        );

        return marking === null ? [] : [marking];
    }

    const transitionDistance: number = endDistance / 2;
    const startMarking: SolidRoadLineMarking | null = createSolidLineMarking(
        `junction:${junctionId}:road-edge:${index}:start`,
        parent,
        edgePath,
        0,
        transitionDistance,
        'road-edge',
        startColor,
        standard,
        [],
        [],
        additionalBoundarySets,
    );
    const endMarking: SolidRoadLineMarking | null = createSolidLineMarking(
        `junction:${junctionId}:road-edge:${index}:end`,
        parent,
        edgePath,
        transitionDistance,
        endDistance,
        'road-edge',
        endColor,
        standard,
        [],
        [],
        additionalBoundarySets,
    );

    return [startMarking, endMarking].filter(
        (
            marking: SolidRoadLineMarking | null,
        ): marking is SolidRoadLineMarking => marking !== null,
    );
}

function getRoadEdgeColor(
    profile: RoadProfile,
    side: -1 | 1,
    standard: RoadMarkingStandard,
): RoadMarkingColor {
    return getProfileMarkingPresentation(standard, profile).edgeColors[
        side === -1 ? 0 : 1
    ];
}

function buildDirectionalArrowMarkings(
    parent: RoadMarkingParent,
    sectionId: string,
    points: readonly RoadPoint[],
    profile: RoadProfile,
    startInset: number,
    endInset: number,
    startBoundarySegments: readonly JunctionBoundarySegment[],
    endBoundarySegments: readonly JunctionBoundarySegment[],
    additionalBoundarySets: readonly JunctionBoundarySet[],
    standard: RoadMarkingStandard,
): readonly RoadMarking[] {
    const path: readonly RoadPoint[] | null = normalizeRoadPath(points);

    if (path === null || !isOneWayRoadProfile(profile)) {
        return [];
    }

    const markingPath: RoadMarkingPath | null = createSectionMarkingPath(
        path,
        startInset,
        endInset,
        startBoundarySegments,
        endBoundarySegments,
        additionalBoundarySets,
    );

    if (
        markingPath === null ||
        markingPath.endDistance - markingPath.startDistance <
            DIRECTION_ARROW_MINIMUM_PATH_LENGTH
    ) {
        return [];
    }

    const pathLength: number = calculateRoadPathLength(path);
    const pose: RoadPathPose | null = getRoadPathPose(
        path,
        (markingPath.startDistance + markingPath.endDistance) /
            (2 * pathLength),
    );

    if (pose === null) {
        return [];
    }

    return getDirectionalArrowOffsets(profile).map(
        (offset: number, index: number) =>
            createDirectionalArrowMarking(
                `section:${sectionId}:directional-arrow:${index}`,
                parent,
                offsetPoint(
                    pose.point,
                    { x: -pose.direction.z, z: pose.direction.x },
                    offset,
                ),
                pose.direction,
                standard.directionalArrowColor,
            ),
    );
}

function createDashedLineMarking(
    id: string,
    parent: RoadMarkingParent,
    points: readonly RoadPoint[],
    startDistance: number,
    endDistance: number,
    role: RoadMarkingRole,
    color: RoadMarkingColor,
    standard: RoadMarkingStandard,
    shouldSuppressShortDash: boolean = false,
): DashedRoadLineMarking | null {
    const path: RoadMarkingPath | null = createMarkingPath(
        points,
        startDistance,
        endDistance,
    );

    return path === null
        ? null
        : Object.freeze({
              color,
              id,
              kind: 'dashed-line',
              parent,
              path,
              role,
              shouldSuppressShortDash,
              width: standard.lineWidth,
              dashLength: standard.dashLength,
              gapLength: standard.dashGap,
          });
}

function createSolidLineMarking(
    id: string,
    parent: RoadMarkingParent,
    points: readonly RoadPoint[],
    startDistance: number,
    endDistance: number,
    role: RoadMarkingRole,
    color: RoadMarkingColor,
    standard: RoadMarkingStandard,
    startBoundarySegments: readonly JunctionBoundarySegment[] = [],
    endBoundarySegments: readonly JunctionBoundarySegment[] = [],
    additionalBoundarySets: readonly JunctionBoundarySet[] = [],
): SolidRoadLineMarking | null {
    const path: RoadMarkingPath | null = getClippedMarkingPath(
        points,
        startDistance,
        endDistance,
        startBoundarySegments,
        endBoundarySegments,
        additionalBoundarySets,
    );

    return path === null
        ? null
        : createSolidLineMarkingFromPath(
              id,
              parent,
              path,
              role,
              color,
              standard,
          );
}

function createSolidLineMarkingFromPath(
    id: string,
    parent: RoadMarkingParent,
    path: RoadMarkingPath,
    role: RoadMarkingRole,
    color: RoadMarkingColor,
    standard: RoadMarkingStandard,
): SolidRoadLineMarking {
    return Object.freeze({
        color,
        id,
        kind: 'solid-line',
        parent,
        path,
        role,
        width: standard.lineWidth,
    });
}

function createDoubleSolidLineMarking(
    id: string,
    parent: RoadMarkingParent,
    points: readonly RoadPoint[],
    offsets: readonly [number, number],
    startDistance: number,
    endDistance: number,
    role: RoadMarkingRole,
    color: RoadMarkingColor,
    standard: RoadMarkingStandard,
    startBoundarySegments: readonly JunctionBoundarySegment[] = [],
    endBoundarySegments: readonly JunctionBoundarySegment[] = [],
    additionalBoundarySets: readonly JunctionBoundarySet[] = [],
): DoubleSolidRoadLineMarking | null {
    const firstPoints: readonly RoadPoint[] = offsetRoadPath(
        points,
        offsets[0],
    );
    const secondPoints: readonly RoadPoint[] = offsetRoadPath(
        points,
        offsets[1],
    );
    const sharedLimits: RoadMarkingPathLimits = getSharedDoubleSolidPathLimits(
        firstPoints,
        secondPoints,
        startDistance,
        endDistance,
        startBoundarySegments,
        endBoundarySegments,
        additionalBoundarySets,
    );
    const firstPath: RoadMarkingPath | null = createMarkingPath(
        firstPoints,
        sharedLimits.startDistance,
        sharedLimits.endDistance,
    );
    const secondPath: RoadMarkingPath | null = createMarkingPath(
        secondPoints,
        sharedLimits.startDistance,
        sharedLimits.endDistance,
    );

    if (firstPath === null || secondPath === null) {
        return null;
    }

    const paths: [RoadMarkingPath, RoadMarkingPath] = [firstPath, secondPath];

    return Object.freeze({
        color,
        id,
        kind: 'double-solid-line',
        lineGap: Math.abs(offsets[1] - offsets[0]),
        parent,
        paths: Object.freeze(paths),
        role,
        width: standard.lineWidth,
    });
}

function getSharedDoubleSolidPathLimits(
    firstPoints: readonly RoadPoint[],
    secondPoints: readonly RoadPoint[],
    startDistance: number,
    endDistance: number,
    startBoundarySegments: readonly JunctionBoundarySegment[],
    endBoundarySegments: readonly JunctionBoundarySegment[],
    additionalBoundarySets: readonly JunctionBoundarySet[],
): RoadMarkingPathLimits {
    const firstLimits: RoadMarkingPathLimits = getJunctionClippedPathLimits(
        firstPoints,
        startDistance,
        endDistance,
        startBoundarySegments,
        endBoundarySegments,
        additionalBoundarySets,
    );
    const secondLimits: RoadMarkingPathLimits = getJunctionClippedPathLimits(
        secondPoints,
        startDistance,
        endDistance,
        startBoundarySegments,
        endBoundarySegments,
        additionalBoundarySets,
    );

    return {
        endDistance: Math.min(
            firstLimits.endDistance,
            secondLimits.endDistance,
            calculateRoadPathLength(firstPoints),
            calculateRoadPathLength(secondPoints),
        ),
        startDistance: Math.max(
            firstLimits.startDistance,
            secondLimits.startDistance,
        ),
    };
}

function createDirectionalArrowMarking(
    id: string,
    parent: RoadMarkingParent,
    position: RoadPoint,
    direction: RoadPoint,
    color: RoadMarkingColor,
): DirectionalArrowRoadMarking {
    return Object.freeze({
        color,
        direction: freezePoint(direction),
        id,
        kind: 'directional-arrow',
        length: THROUGH_ARROW_SCENE_LENGTH,
        parent,
        position: freezePoint(position),
        role: 'directional-guidance',
        points: createThroughArrowOutline(position, direction),
    });
}

function getDividerOffset(
    profile: RoadProfile,
    divider: RoadDividerPresentation,
    presentations: readonly RoadDividerPresentation[],
): number {
    if (!hasUnequalDirections(profile) && !isTurnLaneRoadProfile(profile)) {
        return getRoadWidth(profile) * divider.offsetFactor;
    }

    const roleIndex: number = presentations
        .slice(0, presentations.indexOf(divider))
        .filter((candidate) => candidate.role === divider.role).length;
    const roleBoundaries: readonly LongitudinalMarkingBoundary[] =
        getLongitudinalMarkingBoundaries(profile, 0).filter(
            (boundary) => boundary.role === divider.role,
        );

    return roleBoundaries[roleIndex]?.offset ?? 0;
}

function getDirectionalArrowOffsets(profile: RoadProfile): readonly number[] {
    return [
        ...getRoadProfileDescriptor(profile).forwardLaneCenterOffsets,
    ].reverse();
}

/**
 * Returns how far a section's lines stop before its junction so that they end
 * at the crosswalk that crosses the road there.
 */
function getCrosswalkInset(
    section: RoadRenderSection,
    junctionId: string | null,
    crosswalks: readonly RoadCrosswalk[],
): number {
    if (junctionId === null) {
        return 0;
    }

    return Math.max(
        0,
        ...crosswalks
            .filter(
                ({ approach }) =>
                    approach.nodeId === junctionId &&
                    approach.segmentId === section.id,
            )
            .map(({ nearEdgeDistance }) => nearEdgeDistance),
    );
}

function getSectionStartInset(section: RoadRenderSection): number {
    return section.hasStartJunction && !section.hasStartCurvedJunction
        ? ROAD_MARKING_JUNCTION_INSET
        : 0;
}

function getSectionEndInset(section: RoadRenderSection): number {
    return section.hasEndJunction && !section.hasEndCurvedJunction
        ? ROAD_MARKING_JUNCTION_INSET
        : 0;
}

function compareJunctions(
    first: RoadJunctionPolygon,
    second: RoadJunctionPolygon,
): number {
    return first.nodeId.localeCompare(second.nodeId);
}
