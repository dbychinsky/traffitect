import { Line } from '@react-three/drei';
import type { ReactElement } from 'react';
import type { RoadNetwork } from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
import { sceneColors } from '#/shared/theme/colors';
import { useLaneConnectorStore } from '#/state/laneConnectorStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import { createLaneMovementOwnerLaneId } from '#/traffic/lanes/laneMovementConfiguration';

interface LaneConnectorOverlayProps {
    readonly graph: LaneGraph;
    readonly network: RoadNetwork;
}

/**
 * Displays the selected junction's real lane endpoints and trajectories.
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

    const candidates = (graph.candidateConnections ?? []).filter(
        (connection) => nodeId === null || connection.nodeId === nodeId,
    );
    if (nodeId === null) {
        const nodes = new Set(
            candidates.map((connection) => connection.nodeId),
        );
        return (
            <group>
                {network.nodes
                    .filter((node) => nodes.has(node.id))
                    .map((node) => (
                        <Endpoint
                            key={node.id}
                            point={node.point}
                            color={sceneColors.roadMagnet}
                        />
                    ))}
            </group>
        );
    }

    const sourceId =
        owner === null ? null : createLaneMovementOwnerLaneId(owner);
    const sourceIds = new Set(
        candidates.map((connection) => connection.sourceLaneId),
    );
    const selectedCandidates = candidates.filter(
        (connection) =>
            sourceId === null || connection.sourceLaneId === sourceId,
    );
    const targetIds = new Set(
        selectedCandidates.map((connection) => connection.targetLaneId),
    );
    const effectiveIds = new Set(
        graph.connections.map((connection) => connection.id),
    );
    return (
        <group>
            {graph.lanes.flatMap((lane) => {
                const markers: ReactElement[] = [];
                const end = lane.centerline.at(-1);
                const start = lane.centerline[0];
                if (sourceIds.has(lane.id) && end !== undefined) {
                    markers.push(
                        <Endpoint
                            key={`${lane.id}:in`}
                            point={end}
                            color={
                                lane.id === sourceId
                                    ? sceneColors.roadMagnet
                                    : sceneColors.laneHover
                            }
                        />,
                    );
                }
                if (targetIds.has(lane.id) && start !== undefined) {
                    markers.push(
                        <Endpoint
                            key={`${lane.id}:out`}
                            point={start}
                            color={sceneColors.laneDestination}
                        />,
                    );
                }
                return markers;
            })}
            {sourceId === null
                ? null
                : selectedCandidates.flatMap((connection) => {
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
                                        0.12,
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

function Endpoint({
    point,
    color,
}: {
    readonly point: RoadPoint;
    readonly color: string;
}): ReactElement {
    return (
        <mesh
            position={[point.x, 0.15, point.z]}
            rotation-x={-Math.PI / 2}
            raycast={() => {}}
        >
            <circleGeometry args={[0.55, 20]} />
            <meshBasicMaterial color={color} depthTest={false} />
        </mesh>
    );
}
