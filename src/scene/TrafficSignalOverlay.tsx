import { useEffect, useMemo, type ReactElement } from 'react';
import * as THREE from 'three';
import type { LaneGraph } from '#/routing/laneGraph';
import {
    getSignalStateAtTime,
    type JunctionSignalPlan,
} from '#/traffic/junctionSignals';
import { sceneColors } from '#/shared/theme/colors';

const SIGNAL_HEIGHT = 0.3;

interface TrafficSignalOverlayProps {
    readonly graph: LaneGraph;
    readonly plan: JunctionSignalPlan | undefined;
    readonly junctionNodeId: string | undefined;
    readonly timeSeconds: number;
    readonly visible: boolean;
}

/** Renders time-indexed permitted and blocked source movements. */
export function TrafficSignalOverlay({
    graph,
    plan,
    junctionNodeId,
    timeSeconds,
    visible,
}: TrafficSignalOverlayProps): ReactElement | null {
    if (!visible || junctionNodeId === undefined) {
        return null;
    }
    const connections = graph.connections.filter(
        (connection) => connection.junctionNodeId === junctionNodeId,
    );
    const state = getSignalStateAtTime(
        plan,
        timeSeconds,
        connections.map((connection) => connection.id),
    );
    const permittedConnectionIds =
        state.status === 'controlled' || state.status === 'uncontrolled'
            ? state.permittedConnectionIds
            : [];
    return (
        <group userData={{ testId: 'traffic-signal-overlay', junctionNodeId }}>
            {connections.map((connection) => (
                <SignalMovement
                    key={connection.id}
                    graph={graph}
                    connectionId={connection.id}
                    permitted={permittedConnectionIds.includes(connection.id)}
                    status={state.status}
                    phaseKind={
                        state.status === 'controlled'
                            ? state.phaseKind
                            : undefined
                    }
                />
            ))}
        </group>
    );
}

function SignalMovement({
    graph,
    connectionId,
    permitted,
    status,
    phaseKind,
}: {
    readonly graph: LaneGraph;
    readonly connectionId: string;
    readonly permitted: boolean;
    readonly status:
        'controlled' | 'uncontrolled' | 'invalid-time' | 'invalid-plan';
    readonly phaseKind?: 'green' | 'clearance';
}): ReactElement | null {
    const connection = graph.connections.find(
        (candidate) => candidate.id === connectionId,
    );
    const fromLane =
        connection === undefined
            ? undefined
            : graph.lanes[connection.fromLaneId];
    const toLane =
        connection === undefined ? undefined : graph.lanes[connection.toLaneId];
    const geometry = useMemo(
        () =>
            fromLane === undefined || toLane === undefined
                ? undefined
                : createTransitionGeometry(fromLane, toLane),
        [fromLane, toLane],
    );
    useEffect(() => () => geometry?.dispose(), [geometry]);
    if (
        connection === undefined ||
        fromLane === undefined ||
        toLane === undefined ||
        geometry === undefined
    ) {
        return null;
    }
    const color = signalColor(status, permitted, phaseKind);
    return (
        <group userData={{ connectionId, signalStatus: status, permitted }}>
            <lineSegments
                geometry={geometry}
                position-y={SIGNAL_HEIGHT}
                raycast={ignoreRaycast}
            >
                <lineBasicMaterial color={color} linewidth={3} />
            </lineSegments>
            <mesh
                position={[
                    toLane.centerline[0]!.position.x,
                    SIGNAL_HEIGHT,
                    toLane.centerline[0]!.position.z,
                ]}
                raycast={ignoreRaycast}
            >
                <sphereGeometry args={[0.18, 8, 8]} />
                <meshBasicMaterial color={color} depthWrite={false} />
            </mesh>
        </group>
    );
}

function createTransitionGeometry(
    fromLane: LaneGraph['lanes'][string],
    toLane: LaneGraph['lanes'][string],
): THREE.BufferGeometry {
    const fromPoint = fromLane.centerline.at(-1)!.position;
    const toPoint = toLane.centerline[0]!.position;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
            [fromPoint.x, 0, fromPoint.z, toPoint.x, 0, toPoint.z],
            3,
        ),
    );
    return geometry;
}

function signalColor(
    status: 'controlled' | 'uncontrolled' | 'invalid-time' | 'invalid-plan',
    permitted: boolean,
    phaseKind: 'green' | 'clearance' | undefined,
): string {
    if (status === 'invalid-time' || status === 'invalid-plan') {
        return sceneColors.unavailable;
    }
    if (status === 'uncontrolled') {
        return sceneColors.signalUncontrolled;
    }
    if (phaseKind === 'clearance') {
        return sceneColors.signalClearance;
    }
    return permitted ? sceneColors.signalAllowed : sceneColors.signalBlocked;
}

function ignoreRaycast(): void {
    return undefined;
}
