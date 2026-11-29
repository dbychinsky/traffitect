import { Line } from '@react-three/drei';
import type { ReactElement } from 'react';
import type { RoadNetwork } from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
import { sceneColors } from '#/shared/theme/colors';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import { createLaneMovementOwnerLaneId } from '#/traffic/lanes/laneMovementConfiguration';

interface LaneConnectorOverlayProps {
    readonly graph: LaneGraph;
    readonly network: RoadNetwork;
}

const CIRCLE_SEGMENTS: number = 32;
const LANE_GUIDE_ELEVATION: number = 0.1;
const TRAJECTORY_ELEVATION: number = 0.12;
const MARKER_ELEVATION: number = 0.18;
const JUNCTION_MARKER_RADIUS: number = 0.55;
const INCOMING_MARKER_RADIUS: number = 0.28;
const OUTGOING_MARKER_RADIUS: number = 0.32;

/**
 * Displays editable junctions, lane endpoints, and candidate trajectories.
 */
export function LaneConnectorOverlay({
    graph,
    network,
}: LaneConnectorOverlayProps): ReactElement | null {
    const isActive = useLaneConnectorStore((state) => state.isActive);
    const nodeId = useLaneConnectorStore((state) => state.nodeId);
    const owner = useRoadEditorStore(
        (state) => state.selectedLaneMovementOwner,
    );
    if (!isActive) return null;

    const validTrajectoryIds = new Set(
        (graph.candidateTrajectories ?? []).map(
            (trajectory) => trajectory.connectionId,
        ),
    );
    const candidates = (graph.candidateConnections ?? []).filter(
        (connection) =>
            validTrajectoryIds.has(connection.id) &&
            (nodeId === null || connection.nodeId === nodeId),
    );
    if (nodeId === null) {
        const eligibleNodeIds = new Set(candidates.map(({ nodeId }) => nodeId));
        return (
            <group>
                {network.nodes
                    .filter((node) => eligibleNodeIds.has(node.id))
                    .map((node) => (
                        <RingMarker
                            key={node.id}
                            point={node.point}
                            color={sceneColors.roadMagnet}
                            radius={JUNCTION_MARKER_RADIUS}
                        />
                    ))}
            </group>
        );
    }

    const sourceId =
        owner === null ? null : createLaneMovementOwnerLaneId(owner);
    const selectedCandidates = candidates.filter(
        (connection) =>
            sourceId === null || connection.sourceLaneId === sourceId,
    );
    const targetLaneIds = new Set(
        selectedCandidates.map(({ targetLaneId }) => targetLaneId),
    );
    const effectiveIds = new Set(
        graph.connections.map((connection) => connection.id),
    );

    if (sourceId === null) {
        const editableLaneIds = new Set(
            candidates.flatMap((connection) => [
                connection.sourceLaneId,
                connection.targetLaneId,
            ]),
        );
        const editableLanes = graph.lanes.filter((lane) =>
            editableLaneIds.has(lane.id),
        );
        const incomingLaneIds = new Set(
            candidates.map(({ sourceLaneId }) => sourceLaneId),
        );

        return (
            <group>
                {editableLanes.map((lane) => (
                    <LaneGuide key={lane.id} lane={lane} />
                ))}
                {editableLanes
                    .filter((lane) => incomingLaneIds.has(lane.id))
                    .flatMap((lane) => {
                        const endpoint = lane.centerline.at(-1);
                        return endpoint === undefined
                            ? []
                            : [
                                  <RingMarker
                                      key={`${lane.id}:incoming`}
                                      point={endpoint}
                                      color={sceneColors.laneHover}
                                      radius={INCOMING_MARKER_RADIUS}
                                  />,
                              ];
                    })}
            </group>
        );
    }

    return (
        <group>
            {graph.lanes
                .filter((lane) => targetLaneIds.has(lane.id))
                .flatMap((lane) => {
                    const endpoint = lane.centerline[0];
                    return endpoint === undefined
                        ? []
                        : [
                              <RingMarker
                                  key={`${lane.id}:outgoing`}
                                  point={endpoint}
                                  color={sceneColors.laneDestination}
                                  radius={OUTGOING_MARKER_RADIUS}
                              />,
                          ];
                })}
            {selectedCandidates.flatMap((connection) => {
                const isEffective = effectiveIds.has(connection.id);
                const trajectory = (
                    isEffective
                        ? graph.trajectories
                        : (graph.candidateTrajectories ?? [])
                ).find((item) => item.connectionId === connection.id);
                return trajectory === undefined
                    ? []
                    : [
                          <Line
                              key={connection.id}
                              points={trajectory.points.map((point) => [
                                  point.x,
                                  TRAJECTORY_ELEVATION,
                                  point.z,
                              ])}
                              color={
                                  isEffective
                                      ? sceneColors.roadConnection
                                      : sceneColors.laneConnector
                              }
                              lineWidth={isEffective ? 3 : 1}
                              raycast={() => {}}
                          />,
                      ];
            })}
        </group>
    );
}

function LaneGuide({ lane }: { readonly lane: Lane }): ReactElement {
    return (
        <Line
            points={lane.centerline.map((point) => [
                point.x,
                LANE_GUIDE_ELEVATION,
                point.z,
            ])}
            color={sceneColors.laneCenterline}
            lineWidth={1}
            transparent
            opacity={0.6}
            raycast={() => {}}
        />
    );
}

function RingMarker({
    point,
    color,
    radius,
}: {
    readonly point: RoadPoint;
    readonly color: string;
    readonly radius: number;
}): ReactElement {
    return (
        <Line
            points={createRingPoints(point, radius)}
            color={color}
            lineWidth={2}
            raycast={() => {}}
        />
    );
}

function createRingPoints(
    center: RoadPoint,
    radius: number,
): readonly [number, number, number][] {
    return Array.from({ length: CIRCLE_SEGMENTS + 1 }, (_, index) => {
        const angle: number = (index / CIRCLE_SEGMENTS) * Math.PI * 2;
        const coordinates: [number, number, number] = [
            center.x + Math.cos(angle) * radius,
            MARKER_ELEVATION,
            center.z + Math.sin(angle) * radius,
        ];
        return coordinates;
    });
}
