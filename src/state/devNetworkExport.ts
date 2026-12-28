import { createExportableRoadNetwork } from '#/persistence/roadNetworkFile';
import { resolveDepotDriveways } from '#/roadService/depotPlacement';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { type RoadPoint, type RoadProfile } from '#/roads/model';
import type { RoadShape } from '#/state/roadEditorStore';
import type {
    LaneConnection,
    LaneConnectionTrajectoryIssue,
    LaneDirection,
    LaneMovementType,
} from '#/traffic/lanes/laneGraph';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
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
     * Returns detached depots with their resolved road access.
     */
    readonly inspectDepots: () => readonly DevDepotSnapshot[];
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
 * Describes a depot and the road segment behind each connected gate.
 */
export interface DevDepotSnapshot {
    readonly driveways: readonly {
        readonly kind: string;
        readonly segmentId: string;
    }[];
    readonly id: string;
    readonly position: RoadPoint;
    readonly rotationRadians: number;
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
    return JSON.stringify(
        createExportableRoadNetwork(useRoadEditorStore.getState().network),
        null,
        2,
    );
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
        inspectDepots: () => {
            const { depots, network } = useRoadEditorStore.getState();

            return depots.map((depot) => ({
                driveways: resolveDepotDriveways(network, depot).map(
                    ({ kind, road }) => ({ kind, segmentId: road.segmentId }),
                ),
                id: depot.id,
                position: { ...depot.position },
                rotationRadians: depot.rotationRadians,
            }));
        },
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
