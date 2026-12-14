import { useMemo, type ReactElement } from 'react';
import { Text } from '@react-three/drei';
import { DoubleSide, Shape } from 'three';
import type {
    TrafficSignPresentation,
    TrafficSignStandardId,
} from '#/config/regions/trafficSignPresentation';
import {
    resolveLaneUseControlSignPresentation,
    resolveTrafficSignPresentation,
} from '#/config/regions/trafficSignPresentation';
import type { TrafficSign } from '#/roads/trafficSigns';
import type { PedestrianCrossingSignAssembly } from '#/roads/pedestrianCrossingSigns';
import type { LaneUseControlSign } from '#/roads/laneUseControlSigns';
import {
    resolveLaneUseSignLaneGraphics,
    type LaneUseSignLaneGraphic,
} from '#/roads/laneUseSignGraphics';
import { TRAFFIC_SIGN_DIMENSIONS } from '#/roads/trafficSignDimensions';
import type { LaneMovementType } from '#/traffic/lanes/laneGraph';
import type { TrafficSignApproachSelection } from '#/traffic/signs/trafficSignPlacement';
import { sceneColors } from '#/shared/theme/colors';

const TRAFFIC_SIGN_FACE_HEIGHT: number = 1.35;
const TRAFFIC_SIGN_FACE_RADIUS: number = 0.27;
const TRAFFIC_SIGN_FACE_OFFSET: number = 0.04;
const TRAFFIC_SIGN_POLE_HEIGHT: number = 1.42;
const LANE_USE_SIGN_POLE_HEIGHT: number = 1.62;
const LANE_USE_FACE_ELEVATION: number = 1.68;
const LANE_USE_FACE_OFFSET: number = 0.04;

interface LaneUseSignFaceLayout {
    readonly arrows: readonly LaneUseSignLaneGraphic[];
    readonly height: number;
    readonly legend: readonly string[];
    readonly width: number;
}

const LANE_USE_FACE_CACHE: Map<string, LaneUseSignFaceLayout> = new Map();

interface TrafficSignMeshesProps {
    readonly hoveredApproach: TrafficSignApproachSelection | null;
    readonly laneUseControlSigns?: readonly LaneUseControlSign[];
    readonly pedestrianSigns?: readonly PedestrianCrossingSignAssembly[];
    readonly signs: readonly TrafficSign[];
    readonly standardId: TrafficSignStandardId;
}

/**
 * Renders semantic traffic signs using the active regional presentation.
 */
export function TrafficSignMeshes({
    hoveredApproach,
    laneUseControlSigns = [],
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
            {laneUseControlSigns.map((sign) => (
                <LaneUseControlSignMesh
                    key={sign.id}
                    sign={sign}
                    standardId={standardId}
                />
            ))}
            {hoveredApproach === null ? null : (
                <TrafficSignApproachMarker placement={hoveredApproach} />
            )}
        </group>
    );
}

function LaneUseControlSignMesh({
    sign,
    standardId,
}: {
    readonly sign: LaneUseControlSign;
    readonly standardId: TrafficSignStandardId;
}): ReactElement {
    const layout: LaneUseSignFaceLayout = resolveLaneUseSignFaceLayout(sign);
    const presentation = resolveLaneUseControlSignPresentation(
        standardId,
        sign.type,
    );

    return (
        <group
            position={[sign.position.x, 0, sign.position.z]}
            rotation-y={calculateFaceRotation(sign.headingRadians)}
            scale={TRAFFIC_SIGN_DIMENSIONS.scale}
        >
            <mesh position={[0, LANE_USE_SIGN_POLE_HEIGHT / 2, 0]}>
                <cylinderGeometry
                    args={[0.025, 0.025, LANE_USE_SIGN_POLE_HEIGHT, 8]}
                />
                <meshStandardMaterial color={sceneColors.roadSignPost} />
            </mesh>
            <group
                position={[0, LANE_USE_FACE_ELEVATION, LANE_USE_FACE_OFFSET]}
            >
                <mesh>
                    <shapeGeometry
                        args={[
                            createRoundedRectShape(
                                layout.width,
                                layout.height,
                                0.055,
                            ),
                        ]}
                    />
                    <meshBasicMaterial
                        color={presentation.borderColor}
                        side={DoubleSide}
                    />
                </mesh>
                <mesh position={[0, 0, 0.006]}>
                    <shapeGeometry
                        args={[
                            createRoundedRectShape(
                                layout.width - 0.08,
                                layout.height - 0.08,
                                0.045,
                            ),
                        ]}
                    />
                    <meshBasicMaterial
                        color={presentation.faceColor}
                        side={DoubleSide}
                    />
                </mesh>
                {sign.type === 'r3-8'
                    ? layout.arrows.flatMap((laneGraphic, laneIndex) => {
                          const laneWidth: number =
                              (layout.width - 0.1) / layout.arrows.length;
                          const laneCenter: number =
                              (laneIndex - (layout.arrows.length - 1) / 2) *
                              laneWidth;
                          return (
                              <group key={laneIndex}>
                                  {laneIndex > 0 ? (
                                      <mesh
                                          position={[
                                              laneCenter - laneWidth / 2,
                                              0,
                                              0.025,
                                          ]}
                                      >
                                          <planeGeometry
                                              args={[
                                                  0.012,
                                                  layout.height - 0.1,
                                              ]}
                                          />
                                          <meshBasicMaterial
                                              color={presentation.legendColor}
                                              side={DoubleSide}
                                          />
                                      </mesh>
                                  ) : null}
                                  <LaneUseArrowSetMesh
                                      color={presentation.legendColor}
                                      movements={laneGraphic.movements}
                                      position={[
                                          laneCenter,
                                          laneGraphic.only ? 0.12 : -0.015,
                                          0.02,
                                      ]}
                                  />
                                  {laneGraphic.only ? (
                                      <Text
                                          anchorX="center"
                                          anchorY="middle"
                                          color={presentation.legendColor}
                                          depthOffset={-0.02}
                                          fontSize={0.075}
                                          position={[laneCenter, -0.22, 0.03]}
                                      >
                                          ONLY
                                      </Text>
                                  ) : null}
                              </group>
                          );
                      })
                    : layout.legend.map((line, index) => (
                          <group key={line}>
                              {index === 0 ? (
                                  <LaneUseArrowMesh
                                      color={presentation.legendColor}
                                      movement={
                                          sign.type === 'r3-7-left'
                                              ? 'left'
                                              : 'right'
                                      }
                                      position={[0, 0.24, 0.02]}
                                  />
                              ) : null}
                              <Text
                                  anchorX="center"
                                  anchorY="middle"
                                  color={presentation.legendColor}
                                  depthOffset={-0.02}
                                  fontSize={0.105}
                                  position={[0, -0.11 - index * 0.15, 0.02]}
                              >
                                  {line}
                              </Text>
                          </group>
                      ))}
            </group>
        </group>
    );
}

function LaneUseArrowMesh({
    color,
    movement,
    position,
}: {
    readonly color: string;
    readonly movement: LaneMovementType;
    readonly position: readonly [number, number, number];
}): ReactElement {
    return (
        <mesh position={position} scale-x={movement === 'right' ? -1 : 1}>
            <shapeGeometry
                args={[
                    movement === 'straight'
                        ? getStraightLaneUseArrowShape()
                        : getTurnLaneUseArrowShape(),
                ]}
            />
            <meshBasicMaterial color={color} side={DoubleSide} />
        </mesh>
    );
}

function LaneUseArrowSetMesh({
    color,
    movements,
    position,
}: {
    readonly color: string;
    readonly movements: readonly LaneMovementType[];
    readonly position: readonly [number, number, number];
}): ReactElement {
    if (movements.length === 1) {
        const movement = movements[0];
        if (movement === undefined) {
            throw new Error('Expected one lane movement.');
        }

        return (
            <LaneUseArrowMesh
                color={color}
                movement={movement}
                position={position}
            />
        );
    }

    const turnMovement: LaneMovementType | undefined = movements.find(
        (movement) => movement !== 'straight',
    );
    if (movements.includes('straight') && turnMovement !== undefined) {
        return (
            <group position={position}>
                <LaneUseArrowMesh
                    color={color}
                    movement="straight"
                    position={[0.06, 0, 0]}
                />
                <mesh
                    position={[0.06, 0, 0.001]}
                    scale-x={turnMovement === 'right' ? -1 : 1}
                >
                    <shapeGeometry args={[getTurnLaneUseBranchShape()]} />
                    <meshBasicMaterial color={color} side={DoubleSide} />
                </mesh>
            </group>
        );
    }

    return (
        <group position={position}>
            {movements.map((movement, index) => (
                <mesh
                    key={movement}
                    position={[
                        (index - (movements.length - 1) / 2) * 0.1,
                        0,
                        0,
                    ]}
                    scale-x={movement === 'right' ? -1 : 1}
                >
                    <shapeGeometry
                        args={[
                            movement === 'straight'
                                ? getStraightLaneUseArrowShape()
                                : getTurnLaneUseBranchShape(),
                        ]}
                    />
                    <meshBasicMaterial color={color} side={DoubleSide} />
                </mesh>
            ))}
        </group>
    );
}

let straightLaneUseArrowShape: Shape | null = null;
let turnLaneUseArrowShape: Shape | null = null;
let turnLaneUseBranchShape: Shape | null = null;

function getStraightLaneUseArrowShape(): Shape {
    if (straightLaneUseArrowShape !== null) {
        return straightLaneUseArrowShape;
    }

    const shape: Shape = new Shape();
    shape.moveTo(-0.04, -0.14);
    shape.lineTo(0.04, -0.14);
    shape.lineTo(0.04, 0.015);
    shape.lineTo(0.12, 0.015);
    shape.lineTo(0, 0.14);
    shape.lineTo(-0.12, 0.015);
    shape.lineTo(-0.04, 0.015);
    shape.closePath();
    straightLaneUseArrowShape = shape;
    return shape;
}

function getTurnLaneUseArrowShape(): Shape {
    if (turnLaneUseArrowShape !== null) {
        return turnLaneUseArrowShape;
    }

    const shape: Shape = new Shape();
    shape.moveTo(-0.035, -0.14);
    shape.lineTo(0.035, -0.14);
    shape.lineTo(0.035, -0.005);
    shape.bezierCurveTo(0.035, 0.055, 0.005, 0.085, -0.065, 0.105);
    shape.lineTo(-0.04, 0.14);
    shape.lineTo(-0.17, 0.105);
    shape.lineTo(-0.06, 0.035);
    shape.lineTo(-0.05, 0.07);
    shape.bezierCurveTo(-0.01, 0.055, -0.005, 0.04, -0.005, -0.005);
    shape.lineTo(-0.005, -0.14);
    shape.closePath();
    turnLaneUseArrowShape = shape;
    return shape;
}

function getTurnLaneUseBranchShape(): Shape {
    if (turnLaneUseBranchShape !== null) {
        return turnLaneUseBranchShape;
    }

    const shape: Shape = new Shape();
    shape.moveTo(-0.03, -0.1);
    shape.lineTo(0.03, -0.1);
    shape.lineTo(0.03, -0.03);
    shape.bezierCurveTo(0.03, 0.025, -0.005, 0.055, -0.075, 0.075);
    shape.lineTo(-0.035, 0.105);
    shape.lineTo(-0.175, 0.13);
    shape.lineTo(-0.145, -0.01);
    shape.lineTo(-0.105, 0.025);
    shape.bezierCurveTo(-0.055, 0.005, -0.005, -0.02, -0.005, -0.03);
    shape.lineTo(-0.005, -0.1);
    shape.closePath();
    turnLaneUseBranchShape = shape;
    return shape;
}

function resolveLaneUseSignFaceLayout(
    sign: LaneUseControlSign,
): LaneUseSignFaceLayout {
    const semanticKey: string = `${sign.type}:${sign.lanes
        .map((movements) => movements.join(','))
        .join('|')}`;
    const cached: LaneUseSignFaceLayout | undefined =
        LANE_USE_FACE_CACHE.get(semanticKey);
    if (cached !== undefined) {
        return cached;
    }

    const layout: LaneUseSignFaceLayout =
        sign.type === 'r3-8'
            ? Object.freeze({
                  arrows: resolveLaneUseSignLaneGraphics(sign.lanes),
                  height: 0.74,
                  legend: Object.freeze([]),
                  width: sign.lanes.length === 2 ? 0.9 : 1.3,
              })
            : Object.freeze({
                  arrows: Object.freeze([]),
                  height: TRAFFIC_SIGN_DIMENSIONS.laneUseR37FaceHeight,
                  legend: Object.freeze(
                      sign.type === 'r3-7-left'
                          ? ['LEFT LANE', 'MUST TURN', 'LEFT']
                          : ['RIGHT LANE', 'MUST TURN', 'RIGHT'],
                  ),
                  width: 0.94,
              });
    LANE_USE_FACE_CACHE.set(semanticKey, layout);
    return layout;
}

function createRoundedRectShape(
    width: number,
    height: number,
    radius: number,
): Shape {
    const shape: Shape = new Shape();
    const halfWidth: number = width / 2;
    const halfHeight: number = height / 2;
    const cornerRadius: number = Math.min(radius, halfWidth, halfHeight);

    shape.moveTo(-halfWidth + cornerRadius, -halfHeight);
    shape.lineTo(halfWidth - cornerRadius, -halfHeight);
    shape.quadraticCurveTo(
        halfWidth,
        -halfHeight,
        halfWidth,
        -halfHeight + cornerRadius,
    );
    shape.lineTo(halfWidth, halfHeight - cornerRadius);
    shape.quadraticCurveTo(
        halfWidth,
        halfHeight,
        halfWidth - cornerRadius,
        halfHeight,
    );
    shape.lineTo(-halfWidth + cornerRadius, halfHeight);
    shape.quadraticCurveTo(
        -halfWidth,
        halfHeight,
        -halfWidth,
        halfHeight - cornerRadius,
    );
    shape.lineTo(-halfWidth, -halfHeight + cornerRadius);
    shape.quadraticCurveTo(
        -halfWidth,
        -halfHeight,
        -halfWidth + cornerRadius,
        -halfHeight,
    );
    shape.closePath();
    return shape;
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
            scale={TRAFFIC_SIGN_DIMENSIONS.scale}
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
                    <meshBasicMaterial
                        color={sceneColors.pedestrianSignFace}
                        side={DoubleSide}
                    />
                </mesh>
                <Text
                    anchorX="center"
                    anchorY="middle"
                    color={sceneColors.pedestrianSignLegend}
                    depthOffset={-0.02}
                    fontSize={0.12}
                    position={[0, 0, 0.02]}
                >
                    PED
                </Text>
                <mesh position={[0, -0.46, 0]}>
                    <planeGeometry
                        args={[
                            TRAFFIC_SIGN_DIMENSIONS.pedestrianPlateWidth,
                            0.18,
                        ]}
                    />
                    <meshBasicMaterial
                        color={sceneColors.pedestrianSignPlate}
                        side={DoubleSide}
                    />
                </mesh>
                <Text
                    anchorX="center"
                    anchorY="middle"
                    color={sceneColors.pedestrianSignLegend}
                    depthOffset={-0.02}
                    fontSize={0.13}
                    position={[0, -0.28, 0.02]}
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
            scale={TRAFFIC_SIGN_DIMENSIONS.scale}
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
