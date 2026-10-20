import { useEffect, useMemo, type ReactElement } from 'react';
import * as THREE from 'three';
import type { Lane, LaneGraph } from '#/routing/laneGraph';
import type { TrafficFlowAssignment } from '#/traffic/trafficFlows';
import { sceneColors } from '#/shared/theme/colors';

const FLOW_HEIGHT = 0.2;
const FLOW_ARROW_LENGTH = 0.55;
const FLOW_ARROW_WIDTH = 0.18;

interface TrafficFlowOverlayProps {
    readonly graph: LaneGraph;
    readonly assignment: TrafficFlowAssignment;
    readonly unavailableSegmentIds: readonly string[];
    readonly visible: boolean;
}

/** Renders requested flow arrows without representing vehicles or queues. */
export function TrafficFlowOverlay({
    graph,
    assignment,
    unavailableSegmentIds,
    visible,
}: TrafficFlowOverlayProps): ReactElement | null {
    if (!visible) {
        return null;
    }
    const closedSegmentIds = new Set(unavailableSegmentIds);
    const lanes = Object.values(graph.lanes).filter(
        (lane) =>
            (assignment.laneRequestedVehiclesPerHour[lane.id] ?? 0) > 0 &&
            !closedSegmentIds.has(lane.segmentId),
    );
    const maximumRate = Math.max(
        1,
        ...lanes.map(
            (lane) => assignment.laneRequestedVehiclesPerHour[lane.id] ?? 0,
        ),
    );
    return (
        <group userData={{ testId: 'traffic-flow-overlay' }}>
            {lanes.sort(compareLanes).map((lane) => (
                <RequestedLaneFlow
                    key={lane.id}
                    lane={lane}
                    rateVehiclesPerHour={
                        assignment.laneRequestedVehiclesPerHour[lane.id] ?? 0
                    }
                    maximumRate={maximumRate}
                />
            ))}
        </group>
    );
}

function RequestedLaneFlow({
    lane,
    rateVehiclesPerHour,
    maximumRate,
}: {
    readonly lane: Lane;
    readonly rateVehiclesPerHour: number;
    readonly maximumRate: number;
}): ReactElement {
    const geometry = useMemo(() => createLaneGeometry(lane), [lane]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    const opacity = 0.35 + 0.65 * (rateVehiclesPerHour / maximumRate);
    return (
        <group userData={{ laneId: lane.id, requested: true }}>
            <lineSegments
                geometry={geometry}
                position-y={FLOW_HEIGHT}
                raycast={ignoreRaycast}
            >
                <lineBasicMaterial
                    color={sceneColors.trafficFlow}
                    opacity={opacity}
                    transparent
                />
            </lineSegments>
            {createArrowMarkers(lane).map((point, index) => (
                <mesh
                    key={`${lane.id}-flow-arrow-${index}`}
                    position={[point.position.x, FLOW_HEIGHT, point.position.z]}
                    rotation-y={-Math.atan2(point.tangent.z, point.tangent.x)}
                    rotation-z={-Math.PI / 2}
                    raycast={ignoreRaycast}
                >
                    <coneGeometry
                        args={[FLOW_ARROW_WIDTH, FLOW_ARROW_LENGTH, 4]}
                    />
                    <meshBasicMaterial
                        color={sceneColors.trafficFlow}
                        depthWrite={false}
                        opacity={opacity}
                        transparent
                    />
                </mesh>
            ))}
        </group>
    );
}

function createLaneGeometry(lane: Lane): THREE.BufferGeometry {
    const positions: number[] = [];
    for (let index = 1; index < lane.centerline.length; index += 1) {
        const start = lane.centerline[index - 1]!.position;
        const end = lane.centerline[index]!.position;
        positions.push(start.x, 0, start.z, end.x, 0, end.z);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3),
    );
    return geometry;
}

function createArrowMarkers(lane: Lane): readonly Lane['centerline'][number][] {
    const stride = Math.max(1, Math.floor(lane.centerline.length / 4));
    return lane.centerline.filter(
        (_, index) => index > 0 && index % stride === 0,
    );
}

function compareLanes(first: Lane, second: Lane): number {
    return first.id.localeCompare(second.id);
}

function ignoreRaycast(): void {
    return undefined;
}
