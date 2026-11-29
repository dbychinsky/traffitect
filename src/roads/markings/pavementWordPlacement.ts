import type { RoadPoint } from '#/roads/model';
import { calculateRoadPathLength } from '#/roads/roadGeometry';
import type {
    RoadRenderLayout,
    RoadRenderSection,
} from '#/roads/roadGeometryTypes';
import { getRoadPathPose } from '#/roads/markings/roadMarkingPathGeometry';
import { calculateRoadSegmentPathLength } from '#/roads/roadNetworkPathGeometry';
import {
    getPavementWordMarkings,
    getTrafficControlMarkingOverrides,
    type PavementWordMarking,
} from '#/roads/markings/roadMarkingConfiguration';
import {
    isSupportedPavementWordTemplateId,
    PAVEMENT_WORD_TEMPLATES,
    type PavementWordTemplate,
    type SupportedPavementWordTemplateId,
} from '#/roads/markings/pavementMarkingCatalog';
import type { RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import {
    resolveTrafficControlMarkings,
    type ResolvedTrafficControlMarking,
} from '#/roads/markings/trafficControlMarkings';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import {
    layoutPavementWords,
    type PavementWordLayout,
} from '#/roads/markings/pavementWordGeometry';
import {
    createSegmentPath,
    distanceToPathPoint,
} from '#/roads/markings/roadMarkingResolution';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import type { LaneMovementOwner } from '#/traffic/lanes/laneMovementConfiguration';
import {
    findClosestLanePosition,
    type LanePositionSelection,
} from '#/traffic/lanes/laneInspection';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { resolveRoadSegmentPoints } from '#/roads/network';
import {
    MARKING_SCENE_UNITS_PER_METRE,
    markingFeetToScene,
} from '#/roads/markings/usMarkingReference';
import type { MarkingPose } from '#/roads/markings/markingShapeGeometry';

/**
 * Selects an operation of the pavement word editor.
 */
export type PavementWordEditAction = 'move' | 'place' | 'remove';

/**
 * Combines an operation with the supported word template.
 */
export interface PavementWordEditMode {
    readonly action: PavementWordEditAction;
    readonly templateId: SupportedPavementWordTemplateId;
}

/**
 * Explains why a pavement word cannot be rendered at its candidate position.
 */
export type PavementWordPlacementError =
    | 'crosswalk-conflict'
    | 'insufficient-space'
    | 'intersection-conflict'
    | 'invalid-lane'
    | 'marking-conflict'
    | 'requires-exclusive-movement'
    | 'requires-stop-control'
    | 'requires-yield-control'
    | 'unknown-template';

/**
 * Holds the geometry resolved from one valid semantic pavement word.
 */
export interface PavementWordRenderPlacement {
    readonly id: string;
    readonly layout: PavementWordLayout;
    readonly pose: MarkingPose;
    readonly templateId: SupportedPavementWordTemplateId;
}

/**
 * Supplies current road, lane, crosswalk, and traffic-control geometry.
 */
export interface PavementWordPlacementContext {
    readonly crosswalks: readonly RoadCrosswalk[];
    readonly laneGraph: LaneGraph;
    readonly layout: RoadRenderLayout;
    readonly network: RoadNetwork;
    readonly standard: RoadMarkingStandard;
}

/**
 * Describes the semantic word under the pointer or its candidate placement.
 */
export interface PavementWordSelection {
    readonly distanceAlongSegment: number;
    readonly error: PavementWordPlacementError | null;
    readonly isExisting: boolean;
    readonly lane: Lane | null;
    readonly marking: PavementWordMarking;
    readonly placement: PavementWordRenderPlacement | null;
    readonly position: RoadPoint;
    readonly template: PavementWordTemplate | null;
}

const WORD_JUNCTION_CLEARANCE: number = markingFeetToScene(2);
const WORD_CROSSWALK_CLEARANCE: number = markingFeetToScene(1);
const WORD_MARKING_CLEARANCE: number = markingFeetToScene(1);
const WORD_SELECTION_DISTANCE: number = 0.75;
const GEOMETRY_EPSILON: number = 0.000001;

/**
 * Resolves all valid configured word markings into current road geometry.
 */
export function resolvePavementWordPlacements(
    context: PavementWordPlacementContext,
): readonly PavementWordRenderPlacement[] {
    return getPavementWordMarkings(context.network).flatMap((marking) => {
        const placement: PavementWordRenderPlacement | null =
            resolvePavementWordPlacement(context, marking);

        return placement === null ? [] : [placement];
    });
}

/**
 * Finds a word target or a new lane position without mutating the network.
 */
export function findPavementWordSelection(
    context: PavementWordPlacementContext,
    mode: PavementWordEditMode,
    pointerPoint: RoadPoint,
    selectedWordId: string | null = null,
): PavementWordSelection | null {
    if (
        mode.action === 'remove' ||
        (mode.action === 'move' && selectedWordId === null)
    ) {
        return findExistingWordSelection(context, mode, pointerPoint);
    }

    const existing: PavementWordMarking | undefined =
        selectedWordId === null
            ? undefined
            : getPavementWordMarkings(context.network).find(
                  (marking) => marking.id === selectedWordId,
              );
    const lanePosition: LanePositionSelection | null = findLanePosition(
        context,
        pointerPoint,
        existing,
    );

    if (lanePosition === null) {
        return null;
    }

    const lane: Lane | null =
        context.laneGraph.lanes.find(
            (candidate) => candidate.id === lanePosition.laneId,
        ) ?? null;
    if (lane === null) {
        return null;
    }

    const distanceAlongSegment: number = getSegmentDistanceFromLanePosition(
        context,
        lane,
        lanePosition.distance,
    );
    const marking: PavementWordMarking = {
        distanceAlongSegment,
        direction: lane.direction,
        id: existing?.id ?? 'pavement-word:preview',
        laneIndex: lane.index,
        segmentId: lane.segmentId,
        templateId: existing?.templateId ?? mode.templateId,
    };
    const placement: PavementWordRenderPlacement | null =
        resolvePavementWordPlacement(context, marking);
    const template: PavementWordTemplate | null = getPavementWordTemplate(
        marking.templateId,
    );

    return Object.freeze({
        distanceAlongSegment,
        error:
            placement === null
                ? getPavementWordPlacementError(context, marking)
                : null,
        isExisting: selectedWordId === null && existing !== undefined,
        lane,
        marking,
        placement,
        position: getLanePosition(
            lane,
            calculateRoadPathLength(lane.centerline) <= GEOMETRY_EPSILON
                ? 0
                : lanePosition.distance /
                      calculateRoadPathLength(lane.centerline),
        ),
        template,
    });
}

/**
 * Converts one valid semantic word to current render geometry.
 */
export function resolvePavementWordPlacement(
    context: PavementWordPlacementContext,
    marking: PavementWordMarking,
): PavementWordRenderPlacement | null {
    const template: PavementWordTemplate | null = getPavementWordTemplate(
        marking.templateId,
    );
    const lane: Lane | undefined = findLane(context.laneGraph, marking);
    const segment: RoadSegment | undefined = context.network.segments.find(
        (candidate) => candidate.id === marking.segmentId,
    );

    if (template === null || lane === undefined || segment === undefined) {
        return null;
    }

    const layout: PavementWordLayout | null = createWordLayout(template, lane);
    if (
        layout === null ||
        getPavementWordPlacementError(context, marking) !== null
    ) {
        return null;
    }

    const segmentLength: number = getSegmentLength(context.network, segment);
    const laneLength: number = calculateRoadPathLength(lane.centerline);
    const laneDistance: number = getLaneDistanceFromSegmentDistance(
        marking.direction,
        marking.distanceAlongSegment,
        segmentLength,
        laneLength,
    );
    const roadPathPose = getRoadPathPose(
        lane.centerline,
        laneLength <= GEOMETRY_EPSILON ? 0 : laneDistance / laneLength,
    );

    return roadPathPose === null
        ? null
        : Object.freeze({
              id: marking.id,
              layout,
              pose: {
                  center: roadPathPose.point,
                  direction: roadPathPose.direction,
              },
              templateId: marking.templateId as SupportedPavementWordTemplateId,
          });
}

function findExistingWordSelection(
    context: PavementWordPlacementContext,
    mode: PavementWordEditMode,
    pointerPoint: RoadPoint,
): PavementWordSelection | null {
    const candidates: PavementWordSelection[] = [];

    for (const marking of getPavementWordMarkings(context.network)) {
        if (
            mode.action === 'move' &&
            isSupportedPavementWordTemplateId(marking.templateId) &&
            marking.templateId !== mode.templateId
        ) {
            continue;
        }

        const lane: Lane | undefined = findLane(context.laneGraph, marking);
        const position: RoadPoint | null = getWordPosition(
            context,
            marking,
            lane,
        );
        if (position === null) {
            continue;
        }

        const template: PavementWordTemplate | null = getPavementWordTemplate(
            marking.templateId,
        );
        const placement: PavementWordRenderPlacement | null =
            resolvePavementWordPlacement(context, marking);
        const selectionDistance: number =
            template === null || placement === null
                ? WORD_SELECTION_DISTANCE
                : Math.max(
                      WORD_SELECTION_DISTANCE,
                      placement.layout.length * MARKING_SCENE_UNITS_PER_METRE,
                  );
        const distance: number = Math.hypot(
            pointerPoint.x - position.x,
            pointerPoint.z - position.z,
        );

        if (distance <= selectionDistance) {
            candidates.push({
                distanceAlongSegment: marking.distanceAlongSegment,
                error:
                    placement === null
                        ? getPavementWordPlacementError(context, marking)
                        : null,
                isExisting: true,
                lane: lane ?? null,
                marking,
                placement,
                position,
                template,
            });
        }
    }

    return (
        candidates.sort(
            (first, second) =>
                getDistance(first.position, pointerPoint) -
                getDistance(second.position, pointerPoint),
        )[0] ?? null
    );
}

function findLanePosition(
    context: PavementWordPlacementContext,
    pointerPoint: RoadPoint,
    existing: PavementWordMarking | undefined,
): LanePositionSelection | null {
    const lanes: readonly Lane[] =
        existing === undefined
            ? context.laneGraph.lanes
            : context.laneGraph.lanes.filter(
                  (lane) =>
                      lane.segmentId === existing.segmentId &&
                      lane.direction === existing.direction &&
                      lane.index === existing.laneIndex,
              );

    return findClosestLanePosition(lanes, pointerPoint);
}

function getPavementWordPlacementError(
    context: PavementWordPlacementContext,
    marking: PavementWordMarking,
): PavementWordPlacementError | null {
    const template: PavementWordTemplate | null = getPavementWordTemplate(
        marking.templateId,
    );
    const lane: Lane | undefined = findLane(context.laneGraph, marking);
    const segment: RoadSegment | undefined = context.network.segments.find(
        (candidate) => candidate.id === marking.segmentId,
    );

    if (template === null) {
        return 'unknown-template';
    }
    if (lane === undefined || segment === undefined) {
        return 'invalid-lane';
    }

    const layout: PavementWordLayout | null = createWordLayout(template, lane);
    if (layout === null) {
        return 'unknown-template';
    }

    const segmentLength: number = getSegmentLength(context.network, segment);
    const laneLength: number = calculateRoadPathLength(lane.centerline);
    const length: number = layout.length * MARKING_SCENE_UNITS_PER_METRE;
    const halfLength: number = length / 2;
    const usableRange: readonly [number, number] = getUsableSegmentRange(
        context,
        segment,
    );

    if (
        segmentLength <= GEOMETRY_EPSILON ||
        marking.distanceAlongSegment < 0 ||
        marking.distanceAlongSegment > segmentLength ||
        laneLength <= GEOMETRY_EPSILON
    ) {
        return 'insufficient-space';
    }
    if (
        marking.distanceAlongSegment - halfLength <
            usableRange[0] + WORD_JUNCTION_CLEARANCE ||
        marking.distanceAlongSegment + halfLength >
            usableRange[1] - WORD_JUNCTION_CLEARANCE
    ) {
        return 'intersection-conflict';
    }
    if (
        hasCrosswalkConflict(
            context,
            segment,
            marking.distanceAlongSegment,
            halfLength,
        )
    ) {
        return 'crosswalk-conflict';
    }
    if (hasTrafficControlConflict(context, segment, marking)) {
        return 'marking-conflict';
    }
    if (hasWordConflict(context, marking, length)) {
        return 'marking-conflict';
    }

    const templateError: PavementWordPlacementError | null =
        getTemplateRequirementError(context, lane, marking);

    return templateError;
}

function getTemplateRequirementError(
    context: PavementWordPlacementContext,
    lane: Lane,
    marking: PavementWordMarking,
): PavementWordPlacementError | null {
    const trafficControls: readonly ResolvedTrafficControlMarking[] =
        resolveTrafficControlMarkings(
            context.laneGraph,
            context.network.trafficSigns ?? [],
            context.standard,
            context.crosswalks,
            getTrafficControlMarkingOverrides(context.network),
        );
    const control: ResolvedTrafficControlMarking | undefined =
        trafficControls.find(
            (candidate) =>
                candidate.segmentId === lane.segmentId &&
                candidate.nodeId === lane.endNodeId,
        );

    if (
        (marking.templateId === 'STOP' ||
            marking.templateId === 'STOP_AHEAD') &&
        control?.type !== 'stop-line'
    ) {
        return 'requires-stop-control';
    }
    if (
        marking.templateId === 'YIELD_AHEAD' &&
        control?.type !== 'yield-line'
    ) {
        return 'requires-yield-control';
    }
    if (marking.templateId !== 'ONLY') {
        return null;
    }

    const owner: LaneMovementOwner = {
        direction: lane.direction,
        laneIndex: lane.index,
        nodeId: lane.endNodeId,
        segmentId: lane.segmentId,
    };
    const movementSelection = getEffectiveLaneMovements(context, owner);
    return movementSelection.length === 1
        ? null
        : 'requires-exclusive-movement';
}

function getEffectiveLaneMovements(
    context: PavementWordPlacementContext,
    owner: LaneMovementOwner,
): readonly string[] {
    const sourceLaneId = `${owner.segmentId}:${owner.direction}:${owner.laneIndex}`;
    return context.laneGraph.connections
        .filter((connection) => connection.sourceLaneId === sourceLaneId)
        .map((connection) => connection.movement)
        .filter(
            (movement, index, movements) =>
                movements.indexOf(movement) === index,
        );
}

function hasCrosswalkConflict(
    context: PavementWordPlacementContext,
    segment: RoadSegment,
    distanceAlongSegment: number,
    halfLength: number,
): boolean {
    const endpoints = resolveRoadSegmentPoints(context.network, segment);
    if (endpoints === null) {
        return true;
    }
    const path = createSegmentPath(segment, endpoints);

    return context.crosswalks.some((crosswalk) => {
        if (crosswalk.approach.segmentId !== segment.id) {
            return false;
        }

        const centerDistance: number = distanceToPathPoint(
            path,
            crosswalk.center,
        );
        const depth: number = Math.abs(
            crosswalk.nearEdgeDistance - crosswalk.farEdgeDistance,
        );

        return (
            Math.abs(centerDistance - distanceAlongSegment) <
            halfLength + depth / 2 + WORD_CROSSWALK_CLEARANCE
        );
    });
}

function hasTrafficControlConflict(
    context: PavementWordPlacementContext,
    segment: RoadSegment,
    marking: PavementWordMarking,
): boolean {
    const controls = resolveTrafficControlMarkings(
        context.laneGraph,
        context.network.trafficSigns ?? [],
        context.standard,
        context.crosswalks,
        getTrafficControlMarkingOverrides(context.network),
    );
    const segmentLength: number = getSegmentLength(context.network, segment);

    return controls.some((control) => {
        if (control.segmentId !== segment.id) {
            return false;
        }

        const controlDistance: number =
            control.nodeId === segment.startNodeId
                ? control.distanceFromJunction
                : segmentLength - control.distanceFromJunction;

        return (
            Math.abs(controlDistance - marking.distanceAlongSegment) <
            WORD_MARKING_CLEARANCE
        );
    });
}

function hasWordConflict(
    context: PavementWordPlacementContext,
    marking: PavementWordMarking,
    length: number,
): boolean {
    const candidateHalfLength: number = length / 2;

    return getPavementWordMarkings(context.network).some((other) => {
        if (
            other.id === marking.id ||
            other.segmentId !== marking.segmentId ||
            other.direction !== marking.direction ||
            other.laneIndex !== marking.laneIndex
        ) {
            return false;
        }

        const otherTemplate = getPavementWordTemplate(other.templateId);
        const otherLane = findLane(context.laneGraph, other);
        if (otherTemplate === null || otherLane === undefined) {
            return false;
        }
        const otherLayout = createWordLayout(otherTemplate, otherLane);
        return (
            otherLayout !== null &&
            Math.abs(
                other.distanceAlongSegment - marking.distanceAlongSegment,
            ) <
                candidateHalfLength +
                    (otherLayout.length * MARKING_SCENE_UNITS_PER_METRE) / 2 +
                    WORD_MARKING_CLEARANCE
        );
    });
}

function getUsableSegmentRange(
    context: PavementWordPlacementContext,
    segment: RoadSegment,
): readonly [number, number] {
    const section: RoadRenderSection | undefined = context.layout.sections.find(
        (candidate) => candidate.id === segment.id,
    );
    const endpoints = resolveRoadSegmentPoints(context.network, segment);
    if (section === undefined || endpoints === null) {
        return [0, getSegmentLength(context.network, segment)];
    }

    const path = createSegmentPath(segment, endpoints);
    return [
        distanceToPathPoint(path, section.startPoint),
        distanceToPathPoint(path, section.endPoint),
    ];
}

function createWordLayout(
    template: PavementWordTemplate,
    lane: Lane,
): PavementWordLayout | null {
    const maximumWidthMetres: number =
        Math.max(0, lane.width - WORD_MARKING_CLEARANCE) /
        MARKING_SCENE_UNITS_PER_METRE;

    return layoutPavementWords(template.wordsInTravelOrder, {
        characterHeight: template.selectedHeightMetres,
        lineGap:
            template.selectedHeightMetres *
            template.minimumLineGapInCharacterHeights,
        maximumWidth: maximumWidthMetres,
    });
}

function findLane(
    laneGraph: LaneGraph,
    marking: PavementWordMarking,
): Lane | undefined {
    return laneGraph.lanes.find(
        (lane) =>
            lane.segmentId === marking.segmentId &&
            lane.direction === marking.direction &&
            lane.index === marking.laneIndex,
    );
}

function getSegmentDistanceFromLanePosition(
    context: PavementWordPlacementContext,
    lane: Lane,
    laneDistance: number,
): number {
    const segment = context.network.segments.find(
        (candidate) => candidate.id === lane.segmentId,
    );
    if (segment === undefined) {
        return 0;
    }

    const segmentLength: number = getSegmentLength(context.network, segment);
    const laneLength: number = calculateRoadPathLength(lane.centerline);
    const progress: number =
        laneLength <= GEOMETRY_EPSILON
            ? 0
            : Math.max(0, Math.min(1, laneDistance / laneLength));
    const forwardDistance: number = progress * segmentLength;

    return lane.direction === 'forward'
        ? forwardDistance
        : segmentLength - forwardDistance;
}

function getLaneDistanceFromSegmentDistance(
    direction: Lane['direction'],
    distanceAlongSegment: number,
    segmentLength: number,
    laneLength: number,
): number {
    const segmentProgress: number =
        segmentLength <= GEOMETRY_EPSILON
            ? 0
            : Math.max(0, Math.min(1, distanceAlongSegment / segmentLength));
    const forwardDistance: number = segmentProgress * laneLength;

    return direction === 'forward'
        ? forwardDistance
        : laneLength - forwardDistance;
}

function getWordPosition(
    context: PavementWordPlacementContext,
    marking: PavementWordMarking,
    lane: Lane | undefined,
): RoadPoint | null {
    const segment = context.network.segments.find(
        (candidate) => candidate.id === marking.segmentId,
    );
    if (segment === undefined) {
        return null;
    }
    const segmentLength: number = getSegmentLength(context.network, segment);

    if (lane !== undefined) {
        const laneLength: number = calculateRoadPathLength(lane.centerline);
        const laneDistance: number = getLaneDistanceFromSegmentDistance(
            marking.direction,
            marking.distanceAlongSegment,
            segmentLength,
            laneLength,
        );
        return getLanePosition(
            lane,
            laneLength <= GEOMETRY_EPSILON ? 0 : laneDistance / laneLength,
        );
    }

    const endpoints = resolveRoadSegmentPoints(context.network, segment);
    if (endpoints === null) {
        return null;
    }
    const pose = getRoadPathPose(
        createSegmentPath(segment, endpoints),
        segmentLength <= GEOMETRY_EPSILON
            ? 0
            : marking.distanceAlongSegment / segmentLength,
    );

    return pose?.point ?? null;
}

function getLanePosition(lane: Lane, progress: number): RoadPoint {
    return (
        getRoadPathPose(lane.centerline, Math.max(0, Math.min(1, progress)))
            ?.point ?? lane.centerline[0]
    );
}

function getSegmentLength(network: RoadNetwork, segment: RoadSegment): number {
    const endpoints = resolveRoadSegmentPoints(network, segment);
    return endpoints === null
        ? 0
        : calculateRoadSegmentPathLength(segment, endpoints);
}

function getPavementWordTemplate(
    templateId: string,
): PavementWordTemplate | null {
    return isSupportedPavementWordTemplateId(templateId)
        ? PAVEMENT_WORD_TEMPLATES[templateId]
        : null;
}

function getDistance(first: RoadPoint, second: RoadPoint): number {
    return Math.hypot(first.x - second.x, first.z - second.z);
}

/**
 * Creates a placement context from the current network and derived geometry.
 */
export function createPavementWordPlacementContext(
    network: RoadNetwork,
    layout: RoadRenderLayout,
    standard: RoadMarkingStandard,
    crosswalks: readonly RoadCrosswalk[],
): PavementWordPlacementContext {
    return {
        crosswalks,
        laneGraph: buildLaneGraph(network),
        layout,
        network,
        standard,
    };
}
