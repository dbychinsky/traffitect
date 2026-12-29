import { useFrame } from '@react-three/fiber';
import {
    BoxGeometry,
    CylinderGeometry,
    DoubleSide,
    Shape,
    ShapeGeometry,
    SphereGeometry,
    type MeshBasicMaterial as MeshBasicMaterialType,
} from 'three';
import { useMemo, useRef, type ReactElement } from 'react';
import type { RoadNetwork } from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
import type { CrosswalkStripeMarking } from '#/roads/markings/crosswalkMarkings';
import { sceneColors } from '#/shared/theme/colors';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import type { JunctionTrafficSignalController } from '#/traffic/signals/trafficSignalProgram';
import { createTrafficSignalPlacements } from '#/traffic/signals/trafficSignalPlacement';
import {
    getDisplayedSignalIndication,
    getTrafficSignalPresentationSnapshot,
} from '#/traffic/signals/trafficSignalPresentation';
import type { TrafficSignalInterval } from '#/traffic/signals/trafficSignalRuntime';
import type { JunctionCrossingStop } from '#/traffic/vehicles/vehicleSimulationTypes';
import {
    SIGNAL_HEAD_HALF_HEIGHT,
    SIGNAL_POLE_RADIUS,
    SIGNAL_SUPPORT_HEIGHT,
} from '#/traffic/signals/trafficSignalPlacement';

const SIGNAL_POLE_GEOMETRY = new CylinderGeometry(
    0.012,
    SIGNAL_POLE_RADIUS,
    SIGNAL_SUPPORT_HEIGHT,
    8,
);
const SIGNAL_ARM_GEOMETRY = new BoxGeometry(1, 0.025, 0.025);
const SIGNAL_HOUSING_GEOMETRY = new BoxGeometry(
    0.12,
    SIGNAL_HEAD_HALF_HEIGHT * 2,
    0.055,
);
const SIGNAL_LENS_GEOMETRY = new SphereGeometry(0.027, 12, 8);
const STOP_LINE_GEOMETRY = new BoxGeometry(1, 0.025, 0.07);
const LEFT_ARROW_GEOMETRY = createArrowGeometry('left');
const RIGHT_ARROW_GEOMETRY = createArrowGeometry('right');
const ACTIVE_COLORS = [
    sceneColors.trafficSignalRed,
    sceneColors.trafficSignalYellow,
    sceneColors.trafficSignalGreen,
] as const;
const INACTIVE_COLORS = [
    sceneColors.trafficSignalRedOff,
    sceneColors.trafficSignalYellowOff,
    sceneColors.trafficSignalGreenOff,
] as const;

interface TrafficSignalMeshesProps {
    readonly graph: LaneGraph;
    readonly network: RoadNetwork;
    readonly crossingStops: readonly JunctionCrossingStop[];
    readonly signPositions: readonly RoadPoint[];
    readonly crosswalkStripes?: readonly CrosswalkStripeMarking[];
}

export function TrafficSignalMeshes({
    graph,
    network,
    crossingStops,
    signPositions,
    crosswalkStripes,
}: TrafficSignalMeshesProps): ReactElement {
    const placements = useMemo(
        () =>
            createTrafficSignalPlacements(
                network,
                graph,
                crossingStops,
                signPositions,
                crosswalkStripes,
            ),
        [graph, network, crossingStops, signPositions, crosswalkStripes],
    );
    const controllersByNodeId = useMemo(
        () =>
            new Map(
                (network.trafficSignalControllers ?? []).map((controller) => [
                    controller.nodeId,
                    controller,
                ]),
            ),
        [network.trafficSignalControllers],
    );

    return (
        <group>
            {placements.map((placement) => {
                const controller = controllersByNodeId.get(placement.nodeId);
                return controller === undefined ? null : (
                    <TrafficSignalHead
                        key={placement.headId}
                        controller={controller}
                        placement={placement}
                    />
                );
            })}
        </group>
    );
}

interface TrafficSignalHeadProps {
    readonly controller: JunctionTrafficSignalController;
    readonly placement: ReturnType<
        typeof createTrafficSignalPlacements
    >[number];
}

/** Renders one signal head with its support. */
export function TrafficSignalHead({
    controller,
    placement,
}: TrafficSignalHeadProps): ReactElement {
    const redArrowMaterial = useRef<MeshBasicMaterialType>(null);
    const yellowArrowMaterial = useRef<MeshBasicMaterialType>(null);
    const greenArrowMaterial = useRef<MeshBasicMaterialType>(null);
    const head = placement.headPosition;
    const pole = placement.polePosition;
    const armDeltaX: number = pole === null ? 0 : head.x - pole.x;
    const armDeltaZ: number = pole === null ? 0 : head.z - pole.z;
    const armLength: number = Math.hypot(armDeltaX, armDeltaZ);
    const armRotation: number = Math.atan2(-armDeltaZ, armDeltaX);
    const stopLineDeltaX: number =
        placement.stopLineEnd.x - placement.stopLineStart.x;
    const stopLineDeltaZ: number =
        placement.stopLineEnd.z - placement.stopLineStart.z;
    const stopLineLength: number = Math.hypot(stopLineDeltaX, stopLineDeltaZ);
    const stopLineRotation: number = Math.atan2(
        -stopLineDeltaZ,
        stopLineDeltaX,
    );
    const arrowGeometry =
        placement.indication === 'left'
            ? LEFT_ARROW_GEOMETRY
            : RIGHT_ARROW_GEOMETRY;
    const lastDisplayPhaseIndex = useRef<number>(-2);
    const lastDisplayPhaseId = useRef<string | undefined>(undefined);
    const lastDisplayInterval = useRef<TrafficSignalInterval | 'initial'>(
        'initial',
    );
    const lastController = useRef(controller);

    useFrame(() => {
        const snapshot = getTrafficSignalPresentationSnapshot(placement.nodeId);
        const phaseIndex: number = snapshot?.phaseIndex ?? -1;
        const interval: TrafficSignalInterval | 'initial' =
            snapshot?.interval ?? 'initial';
        const controllerChanged: boolean =
            lastController.current !== controller;
        if (
            phaseIndex === lastDisplayPhaseIndex.current &&
            snapshot?.phaseId === lastDisplayPhaseId.current &&
            interval === lastDisplayInterval.current &&
            !controllerChanged
        ) {
            return;
        }
        lastDisplayPhaseIndex.current = phaseIndex;
        lastDisplayPhaseId.current = snapshot?.phaseId;
        lastDisplayInterval.current = interval;
        lastController.current = controller;

        let activeColorIndex: number = 0;
        if (controller.enabled) {
            const indication = getDisplayedSignalIndication(
                controller,
                snapshot,
                placement.connectionId,
            );
            if (indication === 'yellow') {
                activeColorIndex = 1;
            } else if (indication === 'green') {
                activeColorIndex = 2;
            }
        }
        const redColor: string = getLampColor(
            controller.enabled,
            activeColorIndex,
            0,
        );
        const yellowColor: string = getLampColor(
            controller.enabled,
            activeColorIndex,
            1,
        );
        const greenColor: string = getLampColor(
            controller.enabled,
            activeColorIndex,
            2,
        );
        redArrowMaterial.current?.color.set(redColor);
        yellowArrowMaterial.current?.color.set(yellowColor);
        greenArrowMaterial.current?.color.set(greenColor);
    });

    return (
        <group>
            {placement.isSupportPrimary && pole !== null ? (
                <mesh
                    geometry={SIGNAL_POLE_GEOMETRY}
                    position={[pole.x, SIGNAL_SUPPORT_HEIGHT / 2, pole.z]}
                    castShadow
                    dispose={null}
                >
                    <meshStandardMaterial
                        color={sceneColors.trafficSignalPole}
                        roughness={0.8}
                    />
                </mesh>
            ) : null}
            {pole !== null ? (
                <mesh
                    geometry={SIGNAL_ARM_GEOMETRY}
                    position={[
                        (pole.x + head.x) / 2,
                        SIGNAL_SUPPORT_HEIGHT,
                        (pole.z + head.z) / 2,
                    ]}
                    rotation-y={armRotation}
                    scale={[armLength, 1, 1]}
                    castShadow
                    dispose={null}
                >
                    <meshStandardMaterial
                        color={sceneColors.trafficSignalPole}
                        roughness={0.8}
                    />
                </mesh>
            ) : null}
            {placement.isStopLinePrimary ? (
                <mesh
                    geometry={STOP_LINE_GEOMETRY}
                    position={[
                        (placement.stopLineStart.x + placement.stopLineEnd.x) /
                            2,
                        0.025,
                        (placement.stopLineStart.z + placement.stopLineEnd.z) /
                            2,
                    ]}
                    rotation-y={stopLineRotation}
                    scale={[stopLineLength, 1, 1]}
                    dispose={null}
                >
                    <meshBasicMaterial
                        color={sceneColors.trafficSignalStopLine}
                    />
                </mesh>
            ) : null}
            <group
                position={[head.x, head.y, head.z]}
                rotation-y={placement.rotationY}
            >
                <mesh
                    castShadow
                    geometry={SIGNAL_HOUSING_GEOMETRY}
                    dispose={null}
                >
                    <meshStandardMaterial
                        color={sceneColors.trafficSignalHousing}
                        roughness={0.8}
                    />
                </mesh>
                {[{ y: 0.075 }, { y: 0 }, { y: -0.075 }].map(({ y }, index) => {
                    const isCircular =
                        placement.indication === 'circular' ||
                        (index === 0 && placement.isRedCircular);
                    const materialRef =
                        index === 0
                            ? redArrowMaterial
                            : index === 1
                              ? yellowArrowMaterial
                              : greenArrowMaterial;
                    return (
                        <group key={index} position={[0, y, 0.03]}>
                            <mesh
                                geometry={SIGNAL_LENS_GEOMETRY}
                                dispose={null}
                            >
                                <meshBasicMaterial
                                    ref={isCircular ? materialRef : undefined}
                                    color={
                                        isCircular
                                            ? INACTIVE_COLORS[index]
                                            : sceneColors.trafficSignalLens
                                    }
                                />
                            </mesh>
                            {!isCircular ? (
                                <mesh
                                    geometry={arrowGeometry}
                                    position={[0, 0, 0.03]}
                                    scale={0.05}
                                    dispose={null}
                                >
                                    <meshBasicMaterial
                                        ref={materialRef}
                                        color={INACTIVE_COLORS[index]}
                                        side={DoubleSide}
                                    />
                                </mesh>
                            ) : null}
                        </group>
                    );
                })}
            </group>
        </group>
    );
}

function getLampColor(
    isEnabled: boolean,
    activeColorIndex: number,
    colorIndex: 0 | 1 | 2,
): string {
    return isEnabled && activeColorIndex === colorIndex
        ? ACTIVE_COLORS[colorIndex]
        : INACTIVE_COLORS[colorIndex];
}

function createArrowGeometry(movement: 'left' | 'right'): ShapeGeometry {
    const shape = new Shape();
    const direction = movement === 'left' ? -1 : 1;
    shape.moveTo(-0.4 * direction, 0.05);
    shape.lineTo(0.12 * direction, 0.05);
    shape.lineTo(0.12 * direction, 0.36);
    shape.lineTo(0.44 * direction, 0);
    shape.lineTo(0.12 * direction, -0.36);
    shape.lineTo(0.12 * direction, -0.05);
    shape.lineTo(-0.4 * direction, -0.05);
    shape.closePath();
    return new ShapeGeometry(shape);
}
