import { useEffect, useMemo, type ReactElement } from 'react';
import * as THREE from 'three';
import type { Lane, LaneConnection, LaneGraph } from '#/routing/laneGraph';
import { sceneColors } from '#/shared/theme/colors';

const LANE_DEBUG_HEIGHT = 0.14;
const LANE_ARROW_LENGTH = 0.55;
const LANE_ARROW_WIDTH = 0.2;
const LANE_ARROW_RADIUS = 0.12;

interface LaneDebugOverlayProps {
    readonly graph: LaneGraph;
    readonly unavailableSegmentIds: readonly string[];
    readonly visible: boolean;
}

/** Renders non-raycastable lane directions and junction transitions. */
export function LaneDebugOverlay({
    graph,
    unavailableSegmentIds,
    visible,
}: LaneDebugOverlayProps): ReactElement | null {
    if (!visible) {
        return null;
    }
    const unavailable = new Set(unavailableSegmentIds);
    return (
        <group userData={{ testId: 'lane-debug-overlay' }}>
            {Object.values(graph.lanes)
                .sort(compareLanes)
                .map((lane) => (
                    <LaneDebugMesh
                        key={lane.id}
                        lane={lane}
                        closed={unavailable.has(lane.segmentId)}
                    />
                ))}
            {graph.connections.map((connection) => (
                <LaneConnectionDebugMesh
                    key={connection.id}
                    connection={connection}
                    graph={graph}
                />
            ))}
        </group>
    );
}

function LaneDebugMesh({
    lane,
    closed,
}: {
    readonly lane: Lane;
    readonly closed: boolean;
}): ReactElement {
    const geometry = useMemo(() => createLaneDebugGeometry(lane), [lane]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    const color = closed
        ? sceneColors.unavailable
        : lane.direction === 'forward'
          ? sceneColors.route
          : sceneColors.upgrade;
    return (
        <group userData={{ laneId: lane.id, closed }}>
            <lineSegments
                geometry={geometry}
                position-y={LANE_DEBUG_HEIGHT}
                raycast={ignoreRaycast}
            >
                <lineBasicMaterial color={color} linewidth={2} />
            </lineSegments>
            {createArrowMarkers(lane).map((marker, index) => (
                <mesh
                    key={`${lane.id}-arrow-${index}`}
                    position={[
                        marker.position.x,
                        LANE_DEBUG_HEIGHT,
                        marker.position.z,
                    ]}
                    rotation-y={-Math.atan2(marker.tangent.z, marker.tangent.x)}
                    rotation-z={-Math.PI / 2}
                    raycast={ignoreRaycast}
                >
                    <coneGeometry
                        args={[LANE_ARROW_RADIUS, LANE_ARROW_LENGTH, 4]}
                    />
                    <meshBasicMaterial color={color} depthWrite={false} />
                </mesh>
            ))}
        </group>
    );
}

function LaneConnectionDebugMesh({
    connection,
    graph,
}: {
    readonly connection: LaneConnection;
    readonly graph: LaneGraph;
}): ReactElement | null {
    const geometry = useMemo(() => {
        const fromLane = graph.lanes[connection.fromLaneId];
        const toLane = graph.lanes[connection.toLaneId];
        if (fromLane === undefined || toLane === undefined) {
            return undefined;
        }
        return createLineGeometry([
            fromLane.centerline.at(-1)!.position,
            toLane.centerline[0]!.position,
        ]);
    }, [connection, graph]);
    useEffect(() => () => geometry?.dispose(), [geometry]);
    if (geometry === undefined) {
        return null;
    }
    return (
        <lineSegments
            geometry={geometry}
            position-y={LANE_DEBUG_HEIGHT}
            raycast={ignoreRaycast}
            userData={{
                connectionId: connection.id,
                turnKind: connection.turnKind,
            }}
        >
            <lineBasicMaterial color={sceneColors.routeHover} />
        </lineSegments>
    );
}

function createLaneDebugGeometry(lane: Lane): THREE.BufferGeometry {
    const positions: number[] = [];
    for (let index = 1; index < lane.centerline.length; index += 1) {
        appendSegment(
            positions,
            lane.centerline[index - 1]!.position,
            lane.centerline[index]!.position,
        );
    }
    const arrowStride = Math.max(1, Math.floor(lane.centerline.length / 4));
    for (
        let index = arrowStride;
        index < lane.centerline.length;
        index += arrowStride
    ) {
        appendArrow(positions, lane.centerline[index - 1]!);
    }
    return createGeometry(positions);
}

function createArrowMarkers(lane: Lane): readonly Lane['centerline'][number][] {
    const stride = Math.max(1, Math.floor(lane.centerline.length / 4));
    return lane.centerline.filter(
        (_, index) => index > 0 && index % stride === 0,
    );
}

function appendArrow(
    positions: number[],
    point: Lane['centerline'][number],
): void {
    const head = {
        x: point.position.x + point.tangent.x * LANE_ARROW_LENGTH,
        z: point.position.z + point.tangent.z * LANE_ARROW_LENGTH,
    };
    const left = rotatePoint(head, point.position, LANE_ARROW_WIDTH);
    const right = rotatePoint(head, point.position, -LANE_ARROW_WIDTH);
    appendSegment(positions, point.position, head);
    appendSegment(positions, head, left);
    appendSegment(positions, head, right);
}

function rotatePoint(
    point: { readonly x: number; readonly z: number },
    origin: { readonly x: number; readonly z: number },
    perpendicularScale: number,
): { readonly x: number; readonly z: number } {
    const direction = {
        x: point.x - origin.x,
        z: point.z - origin.z,
    };
    return {
        x: point.x - direction.z * perpendicularScale,
        z: point.z + direction.x * perpendicularScale,
    };
}

function createLineGeometry(
    points: readonly { readonly x: number; readonly z: number }[],
): THREE.BufferGeometry {
    const positions: number[] = [];
    for (let index = 1; index < points.length; index += 1) {
        appendSegment(positions, points[index - 1]!, points[index]!);
    }
    return createGeometry(positions);
}

function createGeometry(positions: readonly number[]): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3),
    );
    return geometry;
}

function appendSegment(
    positions: number[],
    start: { readonly x: number; readonly z: number },
    end: { readonly x: number; readonly z: number },
): void {
    positions.push(start.x, 0, start.z, end.x, 0, end.z);
}

function compareLanes(first: Lane, second: Lane): number {
    return first.id.localeCompare(second.id);
}

function ignoreRaycast(): void {
    return undefined;
}
