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
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import type { JunctionTrafficSignalController } from '#/traffic/signals/trafficSignalProgram';
import { createTrafficSignalPlacements } from '#/traffic/signals/trafficSignalPlacement';
import { getTrafficSignalPresentationSnapshot } from '#/traffic/signals/trafficSignalPresentation';
import type { TrafficSignalInterval } from '#/traffic/signals/trafficSignalRuntime';
import type { JunctionCrossingStop } from '#/traffic/vehicles/vehicleSimulationTypes';
import { SIGNAL_HEAD_HEIGHT } from '#/traffic/signals/trafficSignalPlacement';

const SIGNAL_POLE_GEOMETRY = new CylinderGeometry(
    0.012,
    0.018,
    SIGNAL_HEAD_HEIGHT,
    8,
);
const SIGNAL_ARM_GEOMETRY = new BoxGeometry(1, 0.025, 0.025);
const SIGNAL_HOUSING_GEOMETRY = new BoxGeometry(0.12, 0.27, 0.055);
const SIGNAL_LENS_GEOMETRY = new SphereGeometry(0.027, 12, 8);
const STOP_LINE_GEOMETRY = new BoxGeometry(1, 0.025, 0.07);
const STRAIGHT_ARROW_GEOMETRY = createArrowGeometry('straight');
const LEFT_ARROW_GEOMETRY = createArrowGeometry('left');
const RIGHT_ARROW_GEOMETRY = createArrowGeometry('right');
const ACTIVE_COLORS = ['#fa3030', '#ffd447', '#23d36b'] as const;
const INACTIVE_COLORS = ['#47191b', '#483d18', '#164226'] as const;

interface TrafficSignalMeshesProps {
    readonly graph: LaneGraph;
    readonly network: RoadNetwork;
    readonly crossingStops: readonly JunctionCrossingStop[];
}

export function TrafficSignalMeshes({
    graph,
    network,
    crossingStops,
}: TrafficSignalMeshesProps): ReactElement {
    const placements = useMemo(
        () => createTrafficSignalPlacements(network, graph, crossingStops),
        [graph, network, crossingStops],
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
                        key={placement.connectionId}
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

function TrafficSignalHead({
    controller,
    placement,
}: TrafficSignalHeadProps): ReactElement {
    const redMaterial = useRef<MeshBasicMaterialType>(null);
    const yellowMaterial = useRef<MeshBasicMaterialType>(null);
    const greenMaterial = useRef<MeshBasicMaterialType>(null);
    const redArrowMaterial = useRef<MeshBasicMaterialType>(null);
    const yellowArrowMaterial = useRef<MeshBasicMaterialType>(null);
    const greenArrowMaterial = useRef<MeshBasicMaterialType>(null);
    const head = placement.headPosition;
    const pole = placement.polePosition;
    const armDeltaX: number = head.x - pole.x;
    const armDeltaZ: number = head.z - pole.z;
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
        placement.movement === 'left'
            ? LEFT_ARROW_GEOMETRY
            : placement.movement === 'right'
              ? RIGHT_ARROW_GEOMETRY
              : STRAIGHT_ARROW_GEOMETRY;
    const lastDisplayPhaseIndex = useRef<number>(-2);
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
            interval === lastDisplayInterval.current &&
            !controllerChanged
        ) {
            return;
        }
        lastDisplayPhaseIndex.current = phaseIndex;
        lastDisplayInterval.current = interval;
        lastController.current = controller;

        let activeColorIndex: number = 0;
        if (controller.enabled) {
            const phase = controller.phases[phaseIndex < 0 ? 0 : phaseIndex];
            const signalInterval: TrafficSignalInterval =
                controllerChanged || interval === 'initial'
                    ? 'all-red'
                    : interval;
            if (
                phase?.movementConnectionIds.includes(
                    placement.connectionId,
                ) === true &&
                signalInterval === 'yellow'
            ) {
                activeColorIndex = 1;
            } else if (
                phase?.movementConnectionIds.includes(
                    placement.connectionId,
                ) === true &&
                signalInterval === 'green'
            ) {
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
        redMaterial.current?.color.set(redColor);
        redArrowMaterial.current?.color.set(redColor);
        yellowMaterial.current?.color.set(yellowColor);
        yellowArrowMaterial.current?.color.set(yellowColor);
        greenMaterial.current?.color.set(greenColor);
        greenArrowMaterial.current?.color.set(greenColor);
    });

    return (
        <group>
            {placement.isSupportPrimary ? (
                <mesh
                    geometry={SIGNAL_POLE_GEOMETRY}
                    position={[pole.x, SIGNAL_HEAD_HEIGHT / 2, pole.z]}
                    castShadow
                    dispose={null}
                >
                    <meshStandardMaterial
                        color="#777d82"
                        metalness={0.75}
                        roughness={0.35}
                    />
                </mesh>
            ) : null}
            <mesh
                geometry={SIGNAL_ARM_GEOMETRY}
                position={[
                    (pole.x + head.x) / 2,
                    head.y + 0.16,
                    (pole.z + head.z) / 2,
                ]}
                rotation-y={armRotation}
                scale={[armLength, 1, 1]}
                castShadow
                dispose={null}
            >
                <meshStandardMaterial
                    color="#777d82"
                    metalness={0.75}
                    roughness={0.35}
                />
            </mesh>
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
                    <meshBasicMaterial color="#f2f2ed" />
                </mesh>
            ) : null}
            <group
                position={[head.x, head.y, head.z]}
                rotation-y={placement.rotationY}
            >
                <mesh geometry={SIGNAL_HOUSING_GEOMETRY} dispose={null}>
                    <meshStandardMaterial
                        color="#171a1d"
                        metalness={0.35}
                        roughness={0.6}
                    />
                </mesh>
                {[
                    { material: redMaterial, y: 0.075 },
                    { material: yellowMaterial, y: 0 },
                    { material: greenMaterial, y: -0.075 },
                ].map(({ material, y }, index) => (
                    <group key={index} position={[0, y, 0.03]}>
                        <mesh geometry={SIGNAL_LENS_GEOMETRY} dispose={null}>
                            <meshBasicMaterial
                                ref={material}
                                color={INACTIVE_COLORS[index]}
                            />
                        </mesh>
                        <mesh
                            geometry={arrowGeometry}
                            position={[0, 0, 0.03]}
                            scale={0.03}
                            dispose={null}
                        >
                            <meshBasicMaterial
                                ref={
                                    index === 0
                                        ? redArrowMaterial
                                        : index === 1
                                          ? yellowArrowMaterial
                                          : greenArrowMaterial
                                }
                                color={INACTIVE_COLORS[index]}
                                side={DoubleSide}
                            />
                        </mesh>
                    </group>
                ))}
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

function createArrowGeometry(
    movement: 'left' | 'right' | 'straight',
): ShapeGeometry {
    const shape = new Shape();
    if (movement === 'straight') {
        shape.moveTo(-0.2, -0.42);
        shape.lineTo(0.2, -0.42);
        shape.lineTo(0.2, 0.16);
        shape.lineTo(0.43, 0.16);
        shape.lineTo(0, 0.46);
        shape.lineTo(-0.43, 0.16);
        shape.lineTo(-0.2, 0.16);
    } else {
        const direction = movement === 'left' ? -1 : 1;
        shape.moveTo(-0.4 * direction, 0.05);
        shape.lineTo(0.12 * direction, 0.05);
        shape.lineTo(0.12 * direction, 0.36);
        shape.lineTo(0.44 * direction, 0);
        shape.lineTo(0.12 * direction, -0.36);
        shape.lineTo(0.12 * direction, -0.05);
        shape.lineTo(-0.4 * direction, -0.05);
    }
    shape.closePath();
    return new ShapeGeometry(shape);
}
