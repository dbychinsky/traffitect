import type { RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import {
    getLaneUseArrowDesign,
    createLaneUseArrowPolygons,
} from '#/roads/markings/pavementSymbolGeometry';
import {
    getRoadPathPose,
    type RoadPathPose,
} from '#/roads/markings/roadMarkingPathGeometry';
import {
    layoutPavementWords,
    type PavementWordLayout,
} from '#/roads/markings/pavementWordGeometry';
import { createPavementWordMarking } from '#/roads/markings/pavementWordMarking';
import { getLaneTurnSide } from '#/traffic/lanes/laneConnectivity';
import type {
    PavementSymbolRoadMarking,
    RoadMarkingParent,
} from '#/roads/markings/roadMarkings';
import type {
    LaneUseArrowPresentation,
    RoadMarkingStandard,
} from '#/roads/markings/roadMarkingStandards';
import { measureMarkingDesign } from '#/roads/markings/markingShapeGeometry';
import {
    MARKING_SCENE_UNITS_PER_METRE,
    METRES_PER_FOOT,
} from '#/roads/markings/usMarkingReference';
import {
    createLaneMovementOwnerKey,
    createLaneMovementOwnerLaneId,
    normalizeLaneMovementTypes,
    type LaneMovementConfiguration,
    type LaneMovementOwner,
} from '#/traffic/lanes/laneMovementConfiguration';
import type { LaneMovementType, LaneGraph } from '#/traffic/lanes/laneGraph';
import type { ResolvedTrafficControlMarking } from '#/roads/markings/trafficControlMarkings';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

const MAX_ARROW_LANE_WIDTH_RATIO: number = 0.5;
const MAX_ARROW_LANE_LENGTH_RATIO: number = 1.1;
/** Distance between the start of a turn lane and its first arrow. */
const TURN_LANE_ARROW_INSET: number = 0.35;
const TURN_LANE_WORD_WIDTH: number = 8 * METRES_PER_FOOT;

/**
 * Resolves visible lane-use arrows from current effective lane permissions.
 *
 * Unconfigured lanes use current effective movements, and explicit hidden
 * configurations remain hidden.
 */
export function resolveLaneUseArrowMarkings(
    graph: LaneGraph,
    configurations: readonly LaneMovementConfiguration[],
    standard: RoadMarkingStandard,
    crosswalks: readonly RoadCrosswalk[],
    trafficControlMarkings: readonly ResolvedTrafficControlMarking[],
): readonly PavementSymbolRoadMarking[] {
    const trajectoryConnectionIds: ReadonlySet<string> = new Set(
        graph.trajectories.map((trajectory) => trajectory.connectionId),
    );

    return getVisibleArrowConfigurations(graph, configurations).flatMap(
        (configuration) => {
            if (configuration.arrowVisibility === 'hidden') {
                return [];
            }

            const sourceLaneId: string =
                createLaneMovementOwnerLaneId(configuration);
            const lane = graph.lanes.find(
                (candidate) => candidate.id === sourceLaneId,
            );
            if (lane === undefined || lane.endNodeId !== configuration.nodeId) {
                return [];
            }

            const movements: readonly LaneMovementType[] =
                normalizeLaneMovementTypes(
                    graph.connections
                        .filter(
                            (connection) =>
                                connection.sourceLaneId === sourceLaneId &&
                                trajectoryConnectionIds.has(connection.id),
                        )
                        .map((connection) => connection.movement),
                );
            const presentation: LaneUseArrowPresentation | undefined =
                standard.laneUseArrows.presentations.find((candidate) =>
                    hasSameMovements(candidate.movements, movements),
                );
            if (presentation === undefined) {
                return [];
            }

            const parent: RoadMarkingParent = Object.freeze({
                id: `lane-use:${createLaneMovementOwnerKey(configuration)}`,
                type: 'approach',
            });
            const arrowDesign = getLaneUseArrowDesign(presentation.arrow);
            const designSize = measureMarkingDesign(arrowDesign.polygons);
            const laneFitScale: number = Math.min(
                1,
                (lane.width * MAX_ARROW_LANE_WIDTH_RATIO) /
                    (designSize.width * MARKING_SCENE_UNITS_PER_METRE),
                (lane.width * MAX_ARROW_LANE_LENGTH_RATIO) /
                    (designSize.length * MARKING_SCENE_UNITS_PER_METRE),
            );
            const arrowLength: number =
                designSize.length *
                MARKING_SCENE_UNITS_PER_METRE *
                laneFitScale;
            const distanceFromJunction: number =
                getRequiredDistanceFromJunction(
                    configuration,
                    standard,
                    crosswalks,
                    trafficControlMarkings,
                );
            const laneLength: number = calculateRoadPathLength(lane.centerline);
            const arrowCenterDistance: number =
                distanceFromJunction + arrowLength / 2;

            if (laneLength < arrowCenterDistance + arrowLength / 2) {
                return [];
            }

            const ownerKey: string = createLaneMovementOwnerKey(configuration);
            const createArrow = (
                id: string,
                pose: RoadPathPose,
            ): PavementSymbolRoadMarking =>
                Object.freeze({
                    color: standard.directionalArrowColor,
                    id,
                    kind: 'pavement-symbol' as const,
                    parent,
                    polygons: scalePolygonsAround(
                        createLaneUseArrowPolygons(presentation.arrow, {
                            center: pose.point,
                            direction: pose.direction,
                        }),
                        pose.point,
                        laneFitScale,
                    ),
                    role: 'directional-guidance' as const,
                    symbol: {
                        arrow: presentation.arrow,
                        type: 'lane-use-arrow' as const,
                    },
                });
            const getPose = (distance: number): RoadPathPose | null =>
                getRoadPathPose(lane.centerline, 1 - distance / laneLength);
            const pose: RoadPathPose | null = getPose(arrowCenterDistance);
            if (pose === null) return [];
            const arrow: PavementSymbolRoadMarking = createArrow(
                `lane-use-arrow:${ownerKey}`,
                pose,
            );
            if (movements.length > 1 || getLaneTurnSide(lane) === null) {
                return [arrow];
            }

            // A turn lane repeats its arrow where it begins and says ONLY
            // between both arrows.
            const firstDistance: number =
                laneLength - arrowLength / 2 - TURN_LANE_ARROW_INSET;
            const word: PavementWordLayout | null = layoutPavementWords(
                ['ONLY'],
                { maximumWidth: TURN_LANE_WORD_WIDTH },
            );
            const firstPose: RoadPathPose | null = getPose(firstDistance);
            const wordPose: RoadPathPose | null = getPose(
                (firstDistance + arrowCenterDistance) / 2,
            );
            const gap: number =
                firstDistance - arrowCenterDistance - arrowLength;
            if (
                word === null ||
                firstPose === null ||
                wordPose === null ||
                gap < 2 * word.length * MARKING_SCENE_UNITS_PER_METRE
            ) {
                return [arrow];
            }

            return [
                arrow,
                createPavementWordMarking({
                    id: `lane-use-word:${ownerKey}`,
                    layout: word,
                    pose: {
                        center: wordPose.point,
                        direction: wordPose.direction,
                    },
                    templateId: 'ONLY',
                }),
                createArrow(`lane-use-arrow:${ownerKey}:start`, firstPose),
            ];
        },
    );
}

function scalePolygonsAround(
    polygons: ReturnType<typeof createLaneUseArrowPolygons>,
    center: { readonly x: number; readonly z: number },
    scale: number,
): ReturnType<typeof createLaneUseArrowPolygons> {
    if (scale === 1) {
        return polygons;
    }
    return polygons.map((polygon) =>
        polygon.map((point) => ({
            x: center.x + (point.x - center.x) * scale,
            z: center.z + (point.z - center.z) * scale,
        })),
    );
}

function getVisibleArrowConfigurations(
    graph: LaneGraph,
    configurations: readonly LaneMovementConfiguration[],
): readonly LaneMovementConfiguration[] {
    const configurationsByOwner = new Map(
        configurations.map((configuration) => [
            createLaneMovementOwnerKey(configuration),
            configuration,
        ]),
    );
    const configuredOwners = new Set(configurationsByOwner.keys());
    const connectedSourceLaneIds = new Set(
        graph.connections.map((connection) => connection.sourceLaneId),
    );
    const defaultConfigurations: LaneMovementConfiguration[] = graph.lanes
        .filter(
            (lane) =>
                lane.endNodeId !== lane.startNodeId &&
                connectedSourceLaneIds.has(lane.id),
        )
        .flatMap((lane) => {
            const owner: LaneMovementOwner = {
                direction: lane.direction,
                laneIndex: lane.index,
                nodeId: lane.endNodeId,
                segmentId: lane.segmentId,
            };
            if (configuredOwners.has(createLaneMovementOwnerKey(owner))) {
                return [];
            }
            return [
                {
                    ...owner,
                    arrowVisibility: 'visible',
                    mode: 'automatic',
                },
            ];
        });

    return [...configurations, ...defaultConfigurations];
}

function getRequiredDistanceFromJunction(
    configuration: LaneMovementConfiguration,
    standard: RoadMarkingStandard,
    crosswalks: readonly RoadCrosswalk[],
    trafficControlMarkings: readonly ResolvedTrafficControlMarking[],
): number {
    const crosswalk: RoadCrosswalk | undefined = crosswalks.find(
        (candidate) =>
            candidate.kind === 'junction' &&
            candidate.approach.nodeId === configuration.nodeId &&
            candidate.approach.segmentId === configuration.segmentId,
    );
    const trafficControlMarking: ResolvedTrafficControlMarking | undefined =
        trafficControlMarkings.find(
            (candidate) =>
                candidate.nodeId === configuration.nodeId &&
                candidate.segmentId === configuration.segmentId,
        );

    return Math.max(
        standard.laneUseArrows.approachClearance,
        crosswalk === undefined
            ? 0
            : crosswalk.nearEdgeDistance +
                  standard.laneUseArrows.approachClearance,
        trafficControlMarking === undefined
            ? 0
            : trafficControlMarking.stopDistance +
                  standard.laneUseArrows.approachClearance,
    );
}

function hasSameMovements(
    first: readonly LaneMovementType[],
    second: readonly LaneMovementType[],
): boolean {
    const normalizedFirst: readonly LaneMovementType[] =
        normalizeLaneMovementTypes(first);

    return (
        normalizedFirst.length === second.length &&
        normalizedFirst.every((movement, index) => movement === second[index])
    );
}
