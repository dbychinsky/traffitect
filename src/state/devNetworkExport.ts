import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    getRoadProfileLaneCount,
    isOneWayRoadProfile,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import type { RoadShape } from '#/state/roadEditorStore';
import type { RoadNetwork, RoadNode, RoadSegment } from '#/roads/network';
import {
    findRoadProfileSupportIssues,
    findSignalizedAsymmetricNodeIds,
} from '#/roads/roadProfileSupport';
import type { TrafficSign } from '#/roads/trafficSigns';
import type {
    ApproachControl,
    CrosswalkMarkingOverride,
    RoadMarkingConfiguration,
    SegmentCrosswalkMarking,
    TrafficControlMarkingOverride,
    LongitudinalMarkingOverride,
    PavementWordMarking,
    HiddenLaneUseControlSignOverride,
} from '#/roads/markings/roadMarkingConfiguration';
import type {
    LaneConnectionDestination,
    LaneMovementConfiguration,
} from '#/traffic/lanes/laneMovementConfiguration';
import type {
    LaneConnection,
    LaneConnectionTrajectoryIssue,
    LaneDirection,
    LaneMovementType,
} from '#/traffic/lanes/laneGraph';
import { findLongitudinalMarkingBoundary } from '#/roads/markings/longitudinalMarkingBoundaries';
import { calculateRoadSegmentPathLength } from '#/roads/roadNetworkPathGeometry';
import { resolveRoadSegmentPoints } from '#/roads/network';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    validateTrafficSignalController,
    type JunctionTrafficSignalController,
    type TrafficSignalMovementPermission,
    type TrafficSignalPhase,
    type TrafficSignalRightOnRedPolicy,
} from '#/traffic/signals/trafficSignalProgram';
import {
    inspectDevTrafficSession,
    type DevTrafficSessionSnapshot,
} from '#/state/devTrafficInspection';

/**
 * Development helpers exposed on `window.traffitect` for bug reports.
 */
export interface TraffitectDevTools {
    /**
     * Returns the current road network, including traffic signs, as JSON.
     */
    readonly exportNetwork: () => string;
    /**
     * Projects a road point to CSS pixels in the current Canvas.
     */
    readonly projectRoadPoint: (point: RoadPoint) => DevScreenPoint | null;
    /**
     * Returns detached read-only editor state for browser assertions.
     */
    readonly inspectRoadEditor: () => DevRoadEditorSnapshot;
    /**
     * Returns detached road topology and lane graph data for browser assertions.
     */
    readonly inspectRoadNetwork: () => DevRoadNetworkSnapshot;
    /**
     * Returns detached active traffic and simulation diagnostics.
     */
    readonly inspectTrafficSession: () => DevTrafficSessionSnapshot | null;
}

/**
 * Describes a detached snapshot of road topology and effective lane routing.
 */
export interface DevRoadNetworkSnapshot {
    readonly nodes: readonly {
        readonly id: string;
        readonly point: RoadPoint;
    }[];
    readonly segments: readonly {
        readonly id: string;
        readonly startNodeId: string;
        readonly endNodeId: string;
        readonly profile: RoadProfile;
        readonly controlPoint: RoadPoint | null;
    }[];
    readonly lanes: readonly {
        readonly id: string;
        readonly segmentId: string;
        readonly direction: LaneDirection;
        readonly index: number;
        readonly centerline: readonly RoadPoint[];
        readonly startNodeId: string;
        readonly endNodeId: string;
    }[];
    readonly candidateConnections: readonly DevLaneConnectionSnapshot[];
    readonly connections: readonly DevLaneConnectionSnapshot[];
    readonly trajectoryIssues: readonly LaneConnectionTrajectoryIssue[];
    readonly unavailableMovementConfigurationOwnerKeys: readonly string[];
    readonly unavailableExplicitConnectionKeys: readonly string[];
}

/**
 * Describes one detached permitted lane transition.
 */
export interface DevLaneConnectionSnapshot {
    readonly id: string;
    readonly sourceLaneId: string;
    readonly targetLaneId: string;
    readonly nodeId: string;
    readonly movement: LaneMovementType;
}

/**
 * Describes a projected Canvas position in CSS pixels.
 */
export interface DevScreenPoint {
    readonly x: number;
    readonly y: number;
}

/**
 * Describes the editor fields required to assert a road preview.
 */
export interface DevRoadEditorSnapshot {
    readonly selectedRoadProfile: RoadProfile;
    readonly selectedRoadShape: RoadShape;
    readonly draft: {
        readonly points: readonly RoadPoint[];
        readonly profile: RoadProfile;
        readonly previewPoint: RoadPoint | null;
        readonly isPreviewValid: boolean | null;
    } | null;
    readonly segments: readonly {
        readonly id: string;
        readonly profile: RoadProfile;
    }[];
}

declare global {
    interface Window {
        traffitect?: TraffitectDevTools;
    }
}

let roadPointProjector: ((point: RoadPoint) => DevScreenPoint | null) | null =
    null;

/**
 * Serializes the current road network so a scene can be reproduced in tests.
 */
export function exportRoadNetworkJson(): string {
    const network = useRoadEditorStore.getState().network;
    if (network.trafficSignalControllers === undefined) {
        return JSON.stringify(network, null, 2);
    }
    const graph = buildLaneGraph(network);
    const nodeIds = new Set(network.nodes.map((node) => node.id));
    const trafficSignalControllers = network.trafficSignalControllers
        .filter((controller) => nodeIds.has(controller.nodeId))
        .map((controller) =>
            controller.enabled &&
            validateTrafficSignalController(graph, controller) !== null
                ? { ...controller, enabled: false }
                : controller,
        );
    return JSON.stringify({ ...network, trafficSignalControllers }, null, 2);
}

/**
 * Controls which optional road profiles a parsed network may contain.
 */
export interface ParseRoadNetworkOptions {
    /**
     * Accepts asymmetric road profiles. The player-facing import leaves this
     * off until the road editor supports asymmetric construction.
     */
    readonly allowAsymmetricProfiles?: boolean;
}

/**
 * Parses and validates a network copied from the development export.
 *
 * Asymmetric road profiles are rejected unless
 * `options.allowAsymmetricProfiles` is set.
 */
export function parseRoadNetworkJson(
    json: string,
    options: ParseRoadNetworkOptions = {},
): RoadNetwork {
    let value: unknown;

    try {
        value = JSON.parse(json) as unknown;
    } catch {
        throw new Error('The value is not valid JSON.');
    }

    if (!isRecord(value)) {
        throw new Error('The JSON root must be an object.');
    }

    const nodes: readonly RoadNode[] = parseNodes(value.nodes);
    const nodeIds: ReadonlySet<string> = new Set(nodes.map((node) => node.id));
    const segments: readonly RoadSegment[] = parseSegments(
        value.segments,
        nodeIds,
        options.allowAsymmetricProfiles === true,
    );
    const segmentIds: ReadonlySet<string> = new Set(
        segments.map((segment) => segment.id),
    );
    const segmentsById: ReadonlyMap<string, RoadSegment> = new Map(
        segments.map((segment) => [segment.id, segment]),
    );

    const markingConfiguration: RoadMarkingConfiguration | undefined =
        parseRoadMarkingConfiguration(
            value.markingConfiguration,
            nodeIds,
            segmentIds,
            segmentsById,
            nodes,
        );

    const trafficSigns = parseTrafficSigns(
        value.trafficSigns,
        nodeIds,
        segmentIds,
    );
    const trafficSignalControllers = parseTrafficSignalControllers(
        value.trafficSignalControllers,
        nodeIds,
    );
    const approachControls: readonly ApproachControl[] =
        markingConfiguration?.approachControls ??
        trafficSigns.map((sign) => ({
            control: sign.type,
            nodeId: sign.nodeId,
            segmentId: sign.segmentId,
        }));

    const resolvedMarkingConfiguration: RoadMarkingConfiguration | undefined =
        markingConfiguration === undefined && approachControls.length === 0
            ? undefined
            : {
                  ...(markingConfiguration ?? { crosswalks: [] }),
                  ...(approachControls.length === 0
                      ? {}
                      : { approachControls }),
              };

    const network: RoadNetwork = {
        nodes,
        segments,
        trafficSigns,
        ...(trafficSignalControllers.length === 0
            ? {}
            : { trafficSignalControllers }),
        ...(resolvedMarkingConfiguration === undefined
            ? {}
            : { markingConfiguration: resolvedMarkingConfiguration }),
    };
    const profileIssues = findRoadProfileSupportIssues(network);
    if (profileIssues.length > 0) {
        throw new Error(profileIssues[0].message);
    }
    if (findSignalizedAsymmetricNodeIds(network).length > 0) {
        throw new Error(
            'Traffic signals are not supported at junctions with asymmetric roads yet.',
        );
    }
    const laneGraph = buildLaneGraph(network);
    for (const controller of trafficSignalControllers) {
        if (!controller.enabled) {
            continue;
        }
        const error = validateTrafficSignalController(laneGraph, controller);
        if (error !== null) {
            throw new Error(
                `Traffic signal controller '${controller.nodeId}' is unsafe: ${error}.`,
            );
        }
    }
    return network;
}

function parseTrafficSignalControllers(
    value: unknown,
    nodeIds: ReadonlySet<string>,
): readonly JunctionTrafficSignalController[] {
    if (value === undefined) {
        return [];
    }
    if (!Array.isArray(value)) {
        throw new Error('trafficSignalControllers must be an array.');
    }

    const seenNodeIds: Set<string> = new Set();
    return value.map((entry, controllerIndex) => {
        const fieldName = `trafficSignalControllers[${controllerIndex}]`;
        const controller = requireRecord(entry, fieldName);
        const nodeId = requireString(controller.nodeId, `${fieldName}.nodeId`);
        if (!nodeIds.has(nodeId)) {
            throw new Error(`${fieldName}.nodeId references unknown geometry.`);
        }
        if (seenNodeIds.has(nodeId)) {
            throw new Error(`Duplicate traffic signal controller '${nodeId}'.`);
        }
        seenNodeIds.add(nodeId);
        if (typeof controller.enabled !== 'boolean') {
            throw new Error(`${fieldName}.enabled must be a boolean.`);
        }
        if (!Array.isArray(controller.phases)) {
            throw new Error(`${fieldName}.phases must be an array.`);
        }
        const phases: readonly TrafficSignalPhase[] = controller.phases.map(
            (phaseValue, phaseIndex) => {
                const phaseField = `${fieldName}.phases[${phaseIndex}]`;
                const phase = requireRecord(phaseValue, phaseField);
                if (!Array.isArray(phase.movementConnectionIds)) {
                    throw new Error(
                        `${phaseField}.movementConnectionIds must be an array.`,
                    );
                }
                return {
                    greenSeconds: requireFiniteNumber(
                        phase.greenSeconds,
                        `${phaseField}.greenSeconds`,
                    ),
                    id: requireString(phase.id, `${phaseField}.id`),
                    movementConnectionIds: phase.movementConnectionIds.map(
                        (id, movementIndex) =>
                            requireString(
                                id,
                                `${phaseField}.movementConnectionIds[${movementIndex}]`,
                            ),
                    ),
                };
            },
        );
        const movementPermissions:
            readonly TrafficSignalMovementPermission[] | undefined =
            parseTrafficSignalMovementPermissions(
                controller.movementPermissions,
                fieldName,
            );
        const rightOnRedPolicy = parseTrafficSignalRightOnRedPolicy(
            controller.rightOnRedPolicy,
            `${fieldName}.rightOnRedPolicy`,
        );
        return {
            allRedSeconds: requireFiniteNumber(
                controller.allRedSeconds,
                `${fieldName}.allRedSeconds`,
            ),
            enabled: controller.enabled,
            nodeId,
            phases,
            yellowSeconds: requireFiniteNumber(
                controller.yellowSeconds,
                `${fieldName}.yellowSeconds`,
            ),
            ...(movementPermissions === undefined
                ? {}
                : { movementPermissions }),
            ...(rightOnRedPolicy === undefined ? {} : { rightOnRedPolicy }),
        };
    });
}

function parseTrafficSignalMovementPermissions(
    value: unknown,
    controllerFieldName: string,
): readonly TrafficSignalMovementPermission[] | undefined {
    if (value === undefined) {
        return undefined;
    }
    if (!Array.isArray(value)) {
        throw new Error(
            `${controllerFieldName}.movementPermissions must be an array.`,
        );
    }
    return value.map((entry, permissionIndex) => {
        const fieldName = `${controllerFieldName}.movementPermissions[${permissionIndex}]`;
        const permission = requireRecord(entry, fieldName);
        const connectionId = requireString(
            permission.connectionId,
            `${fieldName}.connectionId`,
        );
        if (
            permission.kind !== 'protected' &&
            permission.kind !== 'permissive' &&
            permission.kind !== 'prohibited'
        ) {
            throw new Error(
                `${fieldName}.kind must be protected, permissive, or prohibited.`,
            );
        }
        const rightOnRedPolicy = parseTrafficSignalRightOnRedPolicy(
            permission.rightOnRedPolicy,
            `${fieldName}.rightOnRedPolicy`,
        );
        return {
            connectionId,
            kind: permission.kind,
            ...(rightOnRedPolicy === undefined ? {} : { rightOnRedPolicy }),
        };
    });
}

function parseTrafficSignalRightOnRedPolicy(
    value: unknown,
    fieldName: string,
): TrafficSignalRightOnRedPolicy | undefined {
    if (value === undefined) {
        return undefined;
    }
    if (value !== 'allowed' && value !== 'prohibited') {
        throw new Error(`${fieldName} must be allowed or prohibited.`);
    }
    return value;
}

function parseRoadMarkingConfiguration(
    value: unknown,
    nodeIds: ReadonlySet<string>,
    segmentIds: ReadonlySet<string>,
    segmentsById: ReadonlyMap<string, RoadSegment>,
    nodes: readonly RoadNode[],
): RoadMarkingConfiguration | undefined {
    if (value === undefined) {
        return undefined;
    }

    const configuration = requireRecord(value, 'markingConfiguration');

    if (
        configuration.crosswalks !== undefined &&
        !Array.isArray(configuration.crosswalks)
    ) {
        throw new Error('markingConfiguration.crosswalks must be an array.');
    }

    const seenApproaches: Set<string> = new Set();
    const crosswalks: readonly CrosswalkMarkingOverride[] = (
        configuration.crosswalks ?? []
    ).map((entry, index) => {
        const override = requireRecord(
            entry,
            `markingConfiguration.crosswalks[${index}]`,
        );
        const nodeId = requireString(
            override.nodeId,
            `markingConfiguration.crosswalks[${index}].nodeId`,
        );
        const segmentId = requireString(
            override.segmentId,
            `markingConfiguration.crosswalks[${index}].segmentId`,
        );

        if (!nodeIds.has(nodeId) || !segmentIds.has(segmentId)) {
            throw new Error(
                `Crosswalk override '${nodeId}:${segmentId}' references unknown geometry.`,
            );
        }
        const segment: RoadSegment | undefined = segmentsById.get(segmentId);
        if (
            segment === undefined ||
            (segment.startNodeId !== nodeId && segment.endNodeId !== nodeId)
        ) {
            throw new Error(
                `Crosswalk override '${nodeId}:${segmentId}' does not own a road mouth.`,
            );
        }
        if (override.mode !== 'custom' && override.mode !== 'disabled') {
            throw new Error(
                `markingConfiguration.crosswalks[${index}].mode must be custom or disabled.`,
            );
        }

        const key: string = `${nodeId}:${segmentId}`;
        if (seenApproaches.has(key)) {
            throw new Error(`Duplicate crosswalk override '${key}'.`);
        }
        seenApproaches.add(key);

        return { mode: override.mode, nodeId, segmentId };
    });

    const segmentCrosswalks: readonly SegmentCrosswalkMarking[] =
        parseSegmentCrosswalks(configuration.segmentCrosswalks, segmentIds);
    const trafficControlMarkings: readonly TrafficControlMarkingOverride[] =
        parseTrafficControlMarkings(
            configuration.trafficControlMarkings,
            nodeIds,
            segmentsById,
        );
    const approachControls: readonly ApproachControl[] = parseApproachControls(
        configuration.approachControls,
        nodeIds,
        segmentsById,
    );

    const longitudinalMarkings: readonly LongitudinalMarkingOverride[] =
        parseLongitudinalMarkings(
            configuration.longitudinalMarkings,
            segmentsById,
        );
    const laneMovements: readonly LaneMovementConfiguration[] =
        parseLaneMovementConfigurations(
            configuration.laneMovements,
            nodeIds,
            segmentsById,
        );
    const pavementWords: readonly PavementWordMarking[] = parsePavementWords(
        configuration.pavementWords,
        segmentsById,
        nodes,
    );
    const laneUseControlSigns: readonly HiddenLaneUseControlSignOverride[] =
        parseLaneUseControlSignOverrides(
            configuration.laneUseControlSigns,
            nodeIds,
            segmentsById,
        );

    return {
        crosswalks,
        ...(laneMovements.length === 0 ? {} : { laneMovements }),
        ...(segmentCrosswalks.length === 0 ? {} : { segmentCrosswalks }),
        ...(trafficControlMarkings.length === 0
            ? {}
            : { trafficControlMarkings }),
        ...(approachControls.length === 0 ? {} : { approachControls }),
        ...(longitudinalMarkings.length === 0 ? {} : { longitudinalMarkings }),
        ...(pavementWords.length === 0 ? {} : { pavementWords }),
        ...(laneUseControlSigns.length === 0 ? {} : { laneUseControlSigns }),
    };
}

function parseLaneUseControlSignOverrides(
    value: unknown,
    nodeIds: ReadonlySet<string>,
    segmentsById: ReadonlyMap<string, RoadSegment>,
): readonly HiddenLaneUseControlSignOverride[] {
    if (value === undefined) {
        return [];
    }
    if (!Array.isArray(value)) {
        throw new Error(
            'markingConfiguration.laneUseControlSigns must be an array.',
        );
    }

    const seenApproaches: Set<string> = new Set();
    return value.map((entry, index) => {
        const path: string = `markingConfiguration.laneUseControlSigns[${index}]`;
        const override = requireRecord(entry, path);
        const nodeId: string = requireString(override.nodeId, `${path}.nodeId`);
        const segmentId: string = requireString(
            override.segmentId,
            `${path}.segmentId`,
        );
        const segment: RoadSegment | undefined = segmentsById.get(segmentId);
        const key: string = `${nodeId}:${segmentId}`;

        if (
            override.mode !== 'hidden' ||
            !nodeIds.has(nodeId) ||
            segment === undefined ||
            (segment.startNodeId !== nodeId && segment.endNodeId !== nodeId) ||
            (isOneWayRoadProfile(segment.profile) &&
                segment.endNodeId !== nodeId)
        ) {
            throw new Error(`${path} must reference a valid road approach.`);
        }
        if (seenApproaches.has(key)) {
            throw new Error(`Duplicate lane-use sign override '${key}'.`);
        }
        seenApproaches.add(key);
        return { mode: 'hidden', nodeId, segmentId };
    });
}

function parsePavementWords(
    value: unknown,
    segmentsById: ReadonlyMap<string, RoadSegment>,
    nodes: readonly RoadNode[],
): readonly PavementWordMarking[] {
    if (value === undefined) {
        return [];
    }
    if (!Array.isArray(value)) {
        throw new Error('markingConfiguration.pavementWords must be an array.');
    }

    const ids: Set<string> = new Set();

    return value.map((entry, index): PavementWordMarking => {
        const path: string = `markingConfiguration.pavementWords[${index}]`;
        const marking = requireRecord(entry, path);
        const id: string = requireString(marking.id, `${path}.id`);
        const segmentId: string = requireString(
            marking.segmentId,
            `${path}.segmentId`,
        );
        const direction = marking.direction;
        const laneIndex: number = requireFiniteNumber(
            marking.laneIndex,
            `${path}.laneIndex`,
        );
        const distanceAlongSegment: number = requireFiniteNumber(
            marking.distanceAlongSegment,
            `${path}.distanceAlongSegment`,
        );
        const templateId: string = requireString(
            marking.templateId,
            `${path}.templateId`,
        );
        const segment: RoadSegment | undefined = segmentsById.get(segmentId);
        const points =
            segment === undefined
                ? null
                : resolveRoadSegmentPoints(
                      {
                          nodes,
                          segments: [segment],
                      },
                      segment,
                  );
        const segmentLength =
            segment === undefined || points === null
                ? 0
                : calculateRoadSegmentPathLength(segment, points);
        const directionNodeId =
            direction === 'forward' ? segment?.endNodeId : segment?.startNodeId;

        if (
            ids.has(id) ||
            segment === undefined ||
            (direction !== 'forward' && direction !== 'backward') ||
            !Number.isInteger(laneIndex) ||
            directionNodeId === undefined ||
            !isIncomingLaneOwner(
                segment,
                directionNodeId,
                direction,
                laneIndex,
            ) ||
            distanceAlongSegment < 0 ||
            distanceAlongSegment > segmentLength
        ) {
            throw new Error(
                `${path} does not describe a valid lane placement.`,
            );
        }

        ids.add(id);

        return {
            distanceAlongSegment,
            direction,
            id,
            laneIndex,
            segmentId,
            templateId,
        };
    });
}

function parseLaneMovementConfigurations(
    value: unknown,
    nodeIds: ReadonlySet<string>,
    segmentsById: ReadonlyMap<string, RoadSegment>,
): readonly LaneMovementConfiguration[] {
    if (value === undefined) {
        return [];
    }
    if (!Array.isArray(value)) {
        throw new Error('markingConfiguration.laneMovements must be an array.');
    }

    const ownerKeys: Set<string> = new Set();

    return value.map((entry, index): LaneMovementConfiguration => {
        const path: string = `markingConfiguration.laneMovements[${index}]`;
        const configuration = requireRecord(entry, path);
        const nodeId: string = requireString(
            configuration.nodeId,
            `${path}.nodeId`,
        );
        const segmentId: string = requireString(
            configuration.segmentId,
            `${path}.segmentId`,
        );
        const direction = configuration.direction;
        const laneIndex: number = requireFiniteNumber(
            configuration.laneIndex,
            `${path}.laneIndex`,
        );
        const segment: RoadSegment | undefined = segmentsById.get(segmentId);

        if (
            !nodeIds.has(nodeId) ||
            segment === undefined ||
            (direction !== 'forward' && direction !== 'backward') ||
            !Number.isInteger(laneIndex) ||
            laneIndex < 0 ||
            !isIncomingLaneOwner(segment, nodeId, direction, laneIndex)
        ) {
            throw new Error(`${path} does not own an incoming lane.`);
        }
        if (
            configuration.arrowVisibility !== 'hidden' &&
            configuration.arrowVisibility !== 'visible'
        ) {
            throw new Error(
                `${path}.arrowVisibility must be hidden or visible.`,
            );
        }

        const ownerKey: string = `${nodeId}:${segmentId}:${direction}:${laneIndex}`;
        if (ownerKeys.has(ownerKey)) {
            throw new Error(
                `Duplicate lane movement configuration '${ownerKey}'.`,
            );
        }
        ownerKeys.add(ownerKey);
        if (configuration.mode === 'automatic') {
            if (configuration.allowedMovements !== undefined) {
                throw new Error(
                    `${path}.allowedMovements is only valid for custom mode.`,
                );
            }

            return {
                arrowVisibility: configuration.arrowVisibility,
                direction,
                laneIndex,
                mode: 'automatic',
                nodeId,
                segmentId,
            };
        }
        if (configuration.mode === 'explicit') {
            return {
                arrowVisibility: configuration.arrowVisibility,
                destinations: parseLaneConnectionDestinations(
                    configuration.destinations,
                    path,
                ),
                direction,
                laneIndex,
                mode: 'explicit',
                nodeId,
                segmentId,
            };
        }
        if (configuration.mode !== 'custom') {
            throw new Error(
                `${path}.mode must be automatic, custom or explicit.`,
            );
        }

        const allowedMovements: readonly LaneMovementType[] =
            parseLaneMovementTypes(configuration.allowedMovements, path);

        return {
            allowedMovements,
            arrowVisibility: configuration.arrowVisibility,
            direction,
            laneIndex,
            mode: 'custom',
            nodeId,
            segmentId,
        };
    });
}

function parseLaneConnectionDestinations(
    value: unknown,
    path: string,
): readonly LaneConnectionDestination[] {
    if (!Array.isArray(value)) {
        throw new Error(`${path}.destinations must be an array.`);
    }
    const keys: Set<string> = new Set();
    return value.map((entry, index) => {
        const itemPath = `${path}.destinations[${index}]`;
        const item = requireRecord(entry, itemPath);
        const segmentId = requireString(
            item.segmentId,
            `${itemPath}.segmentId`,
        );
        const laneIndex = requireFiniteNumber(
            item.laneIndex,
            `${itemPath}.laneIndex`,
        );
        const direction = item.direction;
        if (
            segmentId.length === 0 ||
            !Number.isInteger(laneIndex) ||
            laneIndex < 0 ||
            (direction !== 'forward' && direction !== 'backward')
        ) {
            throw new Error(`${itemPath} is not a valid destination lane.`);
        }
        const key = `${segmentId}:${direction}:${laneIndex}`;
        if (keys.has(key)) {
            throw new Error(`Duplicate destination lane '${key}'.`);
        }
        keys.add(key);
        return { direction, laneIndex, segmentId };
    });
}

function parseLaneMovementTypes(
    value: unknown,
    path: string,
): readonly LaneMovementType[] {
    if (!Array.isArray(value) || value.length === 0) {
        throw new Error(`${path}.allowedMovements must be a non-empty array.`);
    }

    const movements: LaneMovementType[] = value.map((movement, index) => {
        if (
            movement !== 'left' &&
            movement !== 'straight' &&
            movement !== 'right'
        ) {
            throw new Error(
                `${path}.allowedMovements[${index}] must be left, straight, or right.`,
            );
        }

        return movement;
    });

    if (new Set(movements).size !== movements.length) {
        throw new Error(
            `${path}.allowedMovements must not contain duplicates.`,
        );
    }

    return movements;
}

function isIncomingLaneOwner(
    segment: RoadSegment,
    nodeId: string,
    direction: 'forward' | 'backward',
    laneIndex: number,
): boolean {
    const laneCount: number = getRoadProfileLaneCount(
        segment.profile,
        direction,
    );

    return (
        (direction === 'forward'
            ? segment.endNodeId === nodeId
            : segment.startNodeId === nodeId) && laneIndex < laneCount
    );
}

const LONGITUDINAL_PATTERNS: readonly LongitudinalMarkingOverride['pattern'][] =
    ['dashed', 'disabled', 'double-solid', 'solid', 'solid-dashed'];

function isLongitudinalPattern(
    value: unknown,
): value is LongitudinalMarkingOverride['pattern'] {
    return LONGITUDINAL_PATTERNS.some((pattern) => pattern === value);
}

/**
 * Parses longitudinal marking intervals.
 *
 * Files from before this field existed keep automatic lines. Intervals of one
 * line must not overlap.
 */
function parseLongitudinalMarkings(
    value: unknown,
    segmentsById: ReadonlyMap<string, RoadSegment>,
): readonly LongitudinalMarkingOverride[] {
    if (value === undefined) {
        return [];
    }
    if (!Array.isArray(value)) {
        throw new Error(
            'markingConfiguration.longitudinalMarkings must be an array.',
        );
    }

    const parsed: readonly LongitudinalMarkingOverride[] = value.map(
        (entry, index): LongitudinalMarkingOverride => {
            const path: string = `markingConfiguration.longitudinalMarkings[${index}]`;
            const override = requireRecord(entry, path);
            const segmentId = requireString(
                override.segmentId,
                `${path}.segmentId`,
            );
            const boundary = requireString(
                override.boundary,
                `${path}.boundary`,
            );
            const segment: RoadSegment | undefined =
                segmentsById.get(segmentId);
            const role = override.role;

            if (
                role !== 'lane-divider' &&
                role !== 'opposing-direction-divider' &&
                role !== 'road-edge'
            ) {
                throw new Error(
                    `${path}.role must be lane-divider, opposing-direction-divider, or road-edge.`,
                );
            }

            const line =
                segment === undefined
                    ? null
                    : findLongitudinalMarkingBoundary(
                          segment.profile,
                          0,
                          boundary,
                          role,
                      );

            if (line === null) {
                throw new Error(
                    `Longitudinal marking '${segmentId}:${boundary}' does not match a ${role} of its road.`,
                );
            }
            const pattern: unknown = override.pattern;

            if (!isLongitudinalPattern(pattern)) {
                throw new Error(`${path}.pattern is not supported.`);
            }
            const startDistance = requireFiniteNumber(
                override.startDistance,
                `${path}.startDistance`,
            );
            const endDistance = requireFiniteNumber(
                override.endDistance,
                `${path}.endDistance`,
            );

            if (startDistance < 0 || endDistance <= startDistance) {
                throw new Error(
                    `${path} must have a positive interval from a non-negative start.`,
                );
            }
            if (
                pattern === 'solid-dashed'
                    ? override.solidSide !== 'left' &&
                      override.solidSide !== 'right'
                    : override.solidSide !== undefined
            ) {
                throw new Error(
                    `${path}.solidSide must be left or right only for solid-dashed.`,
                );
            }

            return {
                boundary: line.id,
                endDistance,
                pattern,
                role,
                segmentId,
                ...(pattern === 'solid-dashed'
                    ? {
                          solidSide:
                              override.solidSide === 'right' ? 'right' : 'left',
                      }
                    : {}),
                startDistance,
            };
        },
    );
    const sorted: readonly LongitudinalMarkingOverride[] = [...parsed].sort(
        (first, second) =>
            first.segmentId.localeCompare(second.segmentId) ||
            first.boundary.localeCompare(second.boundary) ||
            first.startDistance - second.startDistance,
    );

    for (let index: number = 1; index < sorted.length; index += 1) {
        const previous = sorted[index - 1];
        const current = sorted[index];

        if (
            previous.segmentId === current.segmentId &&
            previous.boundary === current.boundary &&
            current.startDistance < previous.endDistance
        ) {
            throw new Error(
                `Overlapping longitudinal marking intervals on '${current.segmentId}:${current.boundary}'.`,
            );
        }
    }

    return parsed;
}

/**
 * Parses STOP and YIELD marking overrides.
 *
 * Files from before this field existed keep automatic marking behavior.
 */
function parseTrafficControlMarkings(
    value: unknown,
    nodeIds: ReadonlySet<string>,
    segmentsById: ReadonlyMap<string, RoadSegment>,
): readonly TrafficControlMarkingOverride[] {
    if (value === undefined) {
        return [];
    }
    if (!Array.isArray(value)) {
        throw new Error(
            'markingConfiguration.trafficControlMarkings must be an array.',
        );
    }

    const seenApproaches: Set<string> = new Set();

    return value.map((entry, index): TrafficControlMarkingOverride => {
        const path: string = `markingConfiguration.trafficControlMarkings[${index}]`;
        const override = requireRecord(entry, path);
        const nodeId = requireString(override.nodeId, `${path}.nodeId`);
        const segmentId = requireString(
            override.segmentId,
            `${path}.segmentId`,
        );
        const segment: RoadSegment | undefined = segmentsById.get(segmentId);
        const key: string = `${nodeId}:${segmentId}`;

        if (
            !nodeIds.has(nodeId) ||
            segment === undefined ||
            (segment.startNodeId !== nodeId && segment.endNodeId !== nodeId)
        ) {
            throw new Error(
                `Traffic-control marking override '${key}' does not own a road approach.`,
            );
        }
        if (seenApproaches.has(key)) {
            throw new Error(
                `Duplicate traffic-control marking override '${key}'.`,
            );
        }
        seenApproaches.add(key);
        if (override.mode === 'disabled') {
            return { mode: 'disabled', nodeId, segmentId };
        }
        if (override.mode !== 'custom') {
            throw new Error(`${path}.mode must be custom or disabled.`);
        }
        if (override.type !== 'stop-line' && override.type !== 'yield-line') {
            throw new Error(`${path}.type must be stop-line or yield-line.`);
        }

        const distanceFromJunction: number = requireFiniteNumber(
            override.distanceFromJunction,
            `${path}.distanceFromJunction`,
        );

        if (distanceFromJunction <= 0) {
            throw new Error(`${path}.distanceFromJunction must be positive.`);
        }

        return {
            distanceFromJunction,
            mode: 'custom',
            nodeId,
            segmentId,
            type: override.type,
        };
    });
}

function parseApproachControls(
    value: unknown,
    nodeIds: ReadonlySet<string>,
    segmentsById: ReadonlyMap<string, RoadSegment>,
): readonly ApproachControl[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
        throw new Error(
            'markingConfiguration.approachControls must be an array.',
        );
    }
    const seenApproaches: Set<string> = new Set();
    return value.map((entry, index): ApproachControl => {
        const path = `markingConfiguration.approachControls[${index}]`;
        const control = requireRecord(entry, path);
        const nodeId = requireString(control.nodeId, `${path}.nodeId`);
        const segmentId = requireString(control.segmentId, `${path}.segmentId`);
        if (control.control !== 'stop' && control.control !== 'yield') {
            throw new Error(`${path}.control must be stop or yield.`);
        }
        const segment: RoadSegment | undefined = segmentsById.get(segmentId);
        if (
            !nodeIds.has(nodeId) ||
            segment === undefined ||
            (segment.startNodeId !== nodeId && segment.endNodeId !== nodeId)
        ) {
            throw new Error(`${path} must reference an existing approach.`);
        }
        const key = `${nodeId}:${segmentId}`;
        if (seenApproaches.has(key)) {
            throw new Error(`Duplicate approach control '${key}'.`);
        }
        seenApproaches.add(key);
        return { control: control.control, nodeId, segmentId };
    });
}

function parseSegmentCrosswalks(
    value: unknown,
    segmentIds: ReadonlySet<string>,
): readonly SegmentCrosswalkMarking[] {
    if (value === undefined) {
        return [];
    }
    if (!Array.isArray(value)) {
        throw new Error(
            'markingConfiguration.segmentCrosswalks must be an array.',
        );
    }

    const seenIds: Set<string> = new Set();
    return value.map((entry, index) => {
        const crosswalk = requireRecord(
            entry,
            `markingConfiguration.segmentCrosswalks[${index}]`,
        );
        const id = requireString(
            crosswalk.id,
            `markingConfiguration.segmentCrosswalks[${index}].id`,
        );
        const segmentId = requireString(
            crosswalk.segmentId,
            `markingConfiguration.segmentCrosswalks[${index}].segmentId`,
        );
        const distanceAlongSegment = requireFiniteNumber(
            crosswalk.distanceAlongSegment,
            `markingConfiguration.segmentCrosswalks[${index}].distanceAlongSegment`,
        );

        if (!segmentIds.has(segmentId)) {
            throw new Error(
                `Segment crosswalk '${id}' references unknown geometry.`,
            );
        }
        if (distanceAlongSegment < 0) {
            throw new Error(
                `markingConfiguration.segmentCrosswalks[${index}].distanceAlongSegment must not be negative.`,
            );
        }
        if (seenIds.has(id)) {
            throw new Error(`Duplicate segment crosswalk '${id}'.`);
        }
        seenIds.add(id);

        return { distanceAlongSegment, id, segmentId };
    });
}

function parseNodes(value: unknown): readonly RoadNode[] {
    if (!Array.isArray(value)) {
        throw new Error('The network must contain a nodes array.');
    }

    const ids: Set<string> = new Set();

    return value.map((entry, index) => {
        const node = requireRecord(entry, `nodes[${index}]`);
        const id = requireString(node.id, `nodes[${index}].id`);

        if (ids.has(id)) {
            throw new Error(`Duplicate node id '${id}'.`);
        }
        ids.add(id);

        return {
            id,
            point: parsePoint(node.point, `nodes[${index}].point`),
        };
    });
}

function parseSegments(
    value: unknown,
    nodeIds: ReadonlySet<string>,
    allowAsymmetricProfiles: boolean,
): readonly RoadSegment[] {
    if (!Array.isArray(value)) {
        throw new Error('The network must contain a segments array.');
    }

    const ids: Set<string> = new Set();

    return value.map((entry, index) => {
        const segment = requireRecord(entry, `segments[${index}]`);
        const id = requireString(segment.id, `segments[${index}].id`);
        const startNodeId = requireString(
            segment.startNodeId,
            `segments[${index}].startNodeId`,
        );
        const endNodeId = requireString(
            segment.endNodeId,
            `segments[${index}].endNodeId`,
        );
        const profile = parseRoadProfile(
            segment.profile,
            `segments[${index}].profile`,
            allowAsymmetricProfiles,
        );

        if (ids.has(id)) {
            throw new Error(`Duplicate segment id '${id}'.`);
        }
        ids.add(id);
        if (!nodeIds.has(startNodeId) || !nodeIds.has(endNodeId)) {
            throw new Error(`Segment '${id}' references an unknown node.`);
        }
        if (startNodeId === endNodeId) {
            throw new Error(`Segment '${id}' cannot connect a node to itself.`);
        }

        const controlPoint: RoadPoint | undefined =
            segment.controlPoint === undefined
                ? undefined
                : parsePoint(
                      segment.controlPoint,
                      `segments[${index}].controlPoint`,
                  );

        return controlPoint === undefined
            ? { endNodeId, id, profile, startNodeId }
            : { controlPoint, endNodeId, id, profile, startNodeId };
    });
}

function parseTrafficSigns(
    value: unknown,
    nodeIds: ReadonlySet<string>,
    segmentIds: ReadonlySet<string>,
): readonly TrafficSign[] {
    if (value === undefined) {
        return [];
    }
    if (!Array.isArray(value)) {
        throw new Error('The trafficSigns field must be an array.');
    }

    return value.map((entry, index) => {
        const sign = requireRecord(entry, `trafficSigns[${index}]`);
        const id = requireString(sign.id, `trafficSigns[${index}].id`);
        const nodeId = requireString(
            sign.nodeId,
            `trafficSigns[${index}].nodeId`,
        );
        const segmentId = requireString(
            sign.segmentId,
            `trafficSigns[${index}].segmentId`,
        );

        if (!nodeIds.has(nodeId) || !segmentIds.has(segmentId)) {
            throw new Error(
                `Traffic sign '${id}' references unknown geometry.`,
            );
        }
        if (sign.type !== 'stop' && sign.type !== 'yield') {
            throw new Error(`Traffic sign '${id}' has an unknown type.`);
        }

        return {
            headingRadians: requireFiniteNumber(
                sign.headingRadians,
                `trafficSigns[${index}].headingRadians`,
            ),
            id,
            nodeId,
            position: parsePoint(
                sign.position,
                `trafficSigns[${index}].position`,
            ),
            segmentId,
            type: sign.type,
        };
    });
}

function parsePoint(value: unknown, fieldName: string): RoadPoint {
    const point = requireRecord(value, fieldName);

    return {
        x: requireFiniteNumber(point.x, `${fieldName}.x`),
        z: requireFiniteNumber(point.z, `${fieldName}.z`),
    };
}

function parseRoadProfile(
    value: unknown,
    fieldName: string,
    allowAsymmetricProfiles: boolean,
): RoadProfile {
    if (
        value === 'two-lane' ||
        value === 'four-lane' ||
        value === 'one-way-one-lane' ||
        value === 'one-way-two-lane' ||
        value === 'one-way-four-lane'
    ) {
        return value;
    }

    if (
        value === 'asymmetric-1-forward-2-backward' ||
        value === 'asymmetric-2-forward-1-backward' ||
        value === 'asymmetric-2-forward-3-backward' ||
        value === 'asymmetric-3-forward-2-backward'
    ) {
        if (!allowAsymmetricProfiles) {
            throw new Error(
                `${fieldName} uses an asymmetric road profile that cannot be imported yet.`,
            );
        }

        return value;
    }

    throw new Error(`${fieldName} has an unknown road profile.`);
}

function requireRecord(
    value: unknown,
    fieldName: string,
): Record<string, unknown> {
    if (isRecord(value)) {
        return value;
    }

    throw new Error(`${fieldName} must be an object.`);
}

function requireString(value: unknown, fieldName: string): string {
    if (typeof value === 'string' && value.length > 0) {
        return value;
    }

    throw new Error(`${fieldName} must be a non-empty string.`);
}

function requireFiniteNumber(value: unknown, fieldName: string): number {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }

    throw new Error(`${fieldName} must be a finite number.`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Exposes `window.traffitect.exportNetwork()` in development builds only.
 *
 * Usage in the browser console: `copy(traffitect.exportNetwork())`.
 */
export function registerDevNetworkExport(): void {
    if (!import.meta.env.DEV) {
        return;
    }

    window.traffitect = {
        exportNetwork: exportRoadNetworkJson,
        projectRoadPoint: (point: RoadPoint) =>
            roadPointProjector?.(point) ?? null,
        inspectRoadNetwork: (): DevRoadNetworkSnapshot => {
            const network = useRoadEditorStore.getState().network;
            const graph = buildLaneGraph(network);

            return {
                nodes: network.nodes.map((node) => ({
                    id: node.id,
                    point: { x: node.point.x, z: node.point.z },
                })),
                segments: network.segments.map((segment) => ({
                    id: segment.id,
                    startNodeId: segment.startNodeId,
                    endNodeId: segment.endNodeId,
                    profile: segment.profile,
                    controlPoint:
                        segment.controlPoint === undefined
                            ? null
                            : {
                                  x: segment.controlPoint.x,
                                  z: segment.controlPoint.z,
                              },
                })),
                lanes: graph.lanes.map((lane) => ({
                    id: lane.id,
                    segmentId: lane.segmentId,
                    direction: lane.direction,
                    index: lane.index,
                    centerline: lane.centerline.map((point) => ({
                        x: point.x,
                        z: point.z,
                    })),
                    startNodeId: lane.startNodeId,
                    endNodeId: lane.endNodeId,
                })),
                candidateConnections: (graph.candidateConnections ?? []).map(
                    copyLaneConnection,
                ),
                connections: graph.connections.map(copyLaneConnection),
                trajectoryIssues: graph.trajectoryIssues.map((issue) => ({
                    connectionId: issue.connectionId,
                    reason: issue.reason,
                })),
                unavailableMovementConfigurationOwnerKeys: [
                    ...(graph.unavailableMovementConfigurationOwnerKeys ?? []),
                ],
                unavailableExplicitConnectionKeys: [
                    ...(graph.unavailableExplicitConnectionKeys ?? []),
                ],
            };
        },
        inspectRoadEditor: (): DevRoadEditorSnapshot => {
            const state = useRoadEditorStore.getState();

            return {
                selectedRoadProfile: state.selectedRoadProfile,
                selectedRoadShape: state.selectedRoadShape,
                draft:
                    state.draft === null
                        ? null
                        : {
                              points: state.draft.points.map((point) => ({
                                  x: point.x,
                                  z: point.z,
                              })),
                              profile: state.draft.profile,
                              previewPoint:
                                  state.draft.previewPoint === null
                                      ? null
                                      : {
                                            x: state.draft.previewPoint.x,
                                            z: state.draft.previewPoint.z,
                                        },
                              isPreviewValid:
                                  state.draft.previewValidation?.isValid ??
                                  null,
                          },
                segments: state.network.segments.map((segment) => ({
                    id: segment.id,
                    profile: segment.profile,
                })),
            };
        },
        inspectTrafficSession: inspectDevTrafficSession,
    };
}

function copyLaneConnection(
    connection: LaneConnection,
): DevLaneConnectionSnapshot {
    return {
        id: connection.id,
        sourceLaneId: connection.sourceLaneId,
        targetLaneId: connection.targetLaneId,
        nodeId: connection.nodeId,
        movement: connection.movement,
    };
}

/**
 * Registers the active Canvas projection for development-only browser tests.
 */
export function setDevRoadPointProjector(
    projector: ((point: RoadPoint) => DevScreenPoint | null) | null,
): void {
    if (import.meta.env.DEV) {
        roadPointProjector = projector;
    }
}
