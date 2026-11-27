import { useMemo, type ReactElement } from 'react';
import { Text } from '@react-three/drei';
import { DoubleSide, Shape } from 'three';
import type {
    TrafficSignPresentation,
    TrafficSignStandardId,
} from '#/config/regions/trafficSignPresentation';
import { resolveTrafficSignPresentation } from '#/config/regions/trafficSignPresentation';
import type { TrafficSign } from '#/roads/trafficSigns';
import type { PedestrianCrossingSignAssembly } from '#/roads/pedestrianCrossingSigns';
import type { TrafficSignApproachSelection } from '#/traffic/signs/trafficSignPlacement';
import { sceneColors } from '#/shared/theme/colors';

const TRAFFIC_SIGN_FACE_HEIGHT: number = 1.35;
const TRAFFIC_SIGN_FACE_RADIUS: number = 0.27;
const TRAFFIC_SIGN_FACE_OFFSET: number = 0.04;
const TRAFFIC_SIGN_POLE_HEIGHT: number = 1.42;

interface TrafficSignMeshesProps {
    readonly hoveredApproach: TrafficSignApproachSelection | null;
    readonly pedestrianSigns?: readonly PedestrianCrossingSignAssembly[];
    readonly signs: readonly TrafficSign[];
    readonly standardId: TrafficSignStandardId;
}

/**
 * Renders semantic traffic signs using the active regional presentation.
 */
export function TrafficSignMeshes({
    hoveredApproach,
    pedestrianSigns = [],
    signs,
    standardId,
}: TrafficSignMeshesProps): ReactElement {
    return (
        <group>
            {signs.map((sign) => (
                <TrafficSignMesh
                    key={sign.id}
                    sign={sign}
                    standardId={standardId}
                />
            ))}
            {pedestrianSigns.map((sign) => (
                <PedestrianCrossingSignMesh key={sign.id} sign={sign} />
            ))}
            {hoveredApproach === null ? null : (
                <TrafficSignApproachMarker placement={hoveredApproach} />
            )}
        </group>
    );
}

function PedestrianCrossingSignMesh({
    sign,
}: {
    readonly sign: PedestrianCrossingSignAssembly;
}): ReactElement {
    const diamond = useMemo(() => createDiamondShape(0.3), []);

    return (
        <group
            position={[sign.position.x, 0, sign.position.z]}
            rotation-y={calculateFaceRotation(sign.headingRadians)}
        >
            <mesh position={[0, TRAFFIC_SIGN_POLE_HEIGHT / 2, 0]}>
                <cylinderGeometry
                    args={[0.025, 0.025, TRAFFIC_SIGN_POLE_HEIGHT, 8]}
                />
                <meshStandardMaterial color={sceneColors.roadSignPost} />
            </mesh>
            <group position={[0, TRAFFIC_SIGN_FACE_HEIGHT, 0.04]}>
                <mesh>
                    <shapeGeometry args={[diamond]} />
                    <meshBasicMaterial color="#f7c948" side={DoubleSide} />
                </mesh>
                <Text
                    anchorX="center"
                    anchorY="middle"
                    color="#111827"
                    depthOffset={-0.02}
                    fontSize={0.12}
                    position={[0, 0, 0.02]}
                >
                    PED
                </Text>
                <mesh position={[0, -0.46, 0]}>
                    <planeGeometry args={[0.42, 0.18]} />
                    <meshBasicMaterial color="#ffffff" side={DoubleSide} />
                </mesh>
                <Text
                    anchorX="center"
                    anchorY="middle"
                    color="#111827"
                    depthOffset={-0.02}
                    fontSize={0.13}
                    position={[0, -0.46, 0.02]}
                >
                    ↓
                </Text>
            </group>
        </group>
    );
}

interface TrafficSignMeshProps {
    readonly sign: TrafficSign;
    readonly standardId: TrafficSignStandardId;
}

function TrafficSignMesh({
    sign,
    standardId,
}: TrafficSignMeshProps): ReactElement {
    const presentation: TrafficSignPresentation =
        resolveTrafficSignPresentation(standardId, sign.type);
    const faceRotation: number = calculateFaceRotation(sign.headingRadians);
    const outerShape: Shape = useMemo(
        () => createSignShape(presentation.shape, TRAFFIC_SIGN_FACE_RADIUS),
        [presentation.shape],
    );
    const innerShape: Shape = useMemo(
        () => createSignShape(presentation.shape, 0.235),
        [presentation.shape],
    );
    const faceShape: Shape = useMemo(
        () => createSignShape(presentation.shape, 0.205),
        [presentation.shape],
    );

    return (
        <group
            position={[sign.position.x, 0, sign.position.z]}
            rotation-y={faceRotation}
        >
            <mesh position={[0, TRAFFIC_SIGN_POLE_HEIGHT / 2, 0]}>
                <cylinderGeometry
                    args={[0.025, 0.025, TRAFFIC_SIGN_POLE_HEIGHT, 8]}
                />
                <meshStandardMaterial color={sceneColors.roadSignPost} />
            </mesh>
            <group
                position={[
                    0,
                    TRAFFIC_SIGN_FACE_HEIGHT,
                    TRAFFIC_SIGN_FACE_OFFSET,
                ]}
            >
                <mesh>
                    <shapeGeometry args={[outerShape]} />
                    <meshBasicMaterial
                        color={presentation.faceColor}
                        side={DoubleSide}
                    />
                </mesh>
                <mesh position={[0, 0, 0.006]}>
                    <shapeGeometry args={[innerShape]} />
                    <meshBasicMaterial
                        color={sceneColors.roadSignWhite}
                        side={DoubleSide}
                    />
                </mesh>
                <mesh position={[0, 0, 0.012]}>
                    <shapeGeometry args={[faceShape]} />
                    <meshBasicMaterial
                        color={
                            presentation.shape === 'octagon'
                                ? presentation.faceColor
                                : sceneColors.roadSignWhite
                        }
                        side={DoubleSide}
                    />
                </mesh>
                <Text
                    anchorX="center"
                    anchorY="middle"
                    color={presentation.labelColor}
                    depthOffset={-0.02}
                    fontSize={sign.type === 'stop' ? 0.1 : 0.065}
                    position={[0, 0, 0.02]}
                    rotation={[0, 0, 0]}
                >
                    {presentation.label}
                </Text>
            </group>
        </group>
    );
}

interface TrafficSignApproachMarkerProps {
    readonly placement: TrafficSignApproachSelection;
}

function TrafficSignApproachMarker({
    placement,
}: TrafficSignApproachMarkerProps): ReactElement {
    return (
        <mesh
            position={[placement.position.x, 0.06, placement.position.z]}
            rotation-x={-Math.PI / 2}
        >
            <ringGeometry args={[0.16, 0.23, 16]} />
            <meshBasicMaterial
                color={sceneColors.roadSignSelection}
                depthTest={false}
                side={DoubleSide}
                transparent
                opacity={0.9}
            />
        </mesh>
    );
}

function createSignShape(
    shape: TrafficSignPresentation['shape'],
    radius: number,
): Shape {
    return shape === 'octagon'
        ? createOctagonShape(radius)
        : createYieldTriangleShape(radius);
}

function createOctagonShape(radius: number): Shape {
    const shape: Shape = new Shape();

    for (let index: number = 0; index < 8; index += 1) {
        const angle: number = Math.PI / 8 + (index * Math.PI) / 4;
        const point: [number, number] = [
            Math.cos(angle) * radius,
            Math.sin(angle) * radius,
        ];

        if (index === 0) {
            shape.moveTo(point[0], point[1]);
        } else {
            shape.lineTo(point[0], point[1]);
        }
    }

    shape.closePath();
    return shape;
}

function createYieldTriangleShape(radius: number): Shape {
    const shape: Shape = new Shape();
    const points: readonly [number, number][] = [
        [0, -radius],
        [radius, radius * 0.8],
        [-radius, radius * 0.8],
    ];

    shape.moveTo(points[0][0], points[0][1]);
    shape.lineTo(points[1][0], points[1][1]);
    shape.lineTo(points[2][0], points[2][1]);
    shape.closePath();
    return shape;
}

function createDiamondShape(radius: number): Shape {
    const shape = new Shape();
    shape.moveTo(0, radius);
    shape.lineTo(radius, 0);
    shape.lineTo(0, -radius);
    shape.lineTo(-radius, 0);
    shape.closePath();
    return shape;
}

function calculateFaceRotation(headingRadians: number): number {
    return -headingRadians - Math.PI / 2;
}
