import { useMemo, useState, type ReactElement } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { BufferGeometry, DoubleSide, Float32BufferAttribute } from 'three';
import type { RoadPoint } from '#/roads/model';
import { SCENE_SURFACE_SIZE } from '#/scene/sceneConstants';
import {
    buildLaneGraph,
    type LaneId,
    type Lane,
    type LaneConnectionTrajectory,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import {
    createLaneInspectionSelection,
    findClosestLane,
    type LaneInspectionSelection,
} from '#/traffic/lanes/laneInspection';
import { sceneColors } from '#/shared/theme/colors';
import { useRoadEditorStore } from '#/state/roadEditorStore';

const LANE_CENTERLINE_ELEVATION: number = 0.1;
const LANE_CONNECTOR_ELEVATION: number = 0.115;
const LANE_DIRECTION_ELEVATION: number = 0.13;
const LANE_DIRECTION_ARROW_LENGTH: number = 0.55;
const LANE_DIRECTION_ARROW_WIDTH: number = 0.28;
const LANE_HOVER_SURFACE_ELEVATION: number = 0.2;
const DIMMED_LANE_OPACITY: number = 0.22;

/** Renders read-only lane centerlines and physical lane connection paths. */
export function LaneOverlay(): ReactElement {
    const network = useRoadEditorStore((state) => state.network);
    const [hoveredLaneId, setHoveredLaneId] = useState<LaneId | null>(null);
    const laneGraph: LaneGraph = useMemo(
        () => buildLaneGraph(network),
        [network],
    );
    const activeHoveredLaneId: LaneId | null =
        hoveredLaneId !== null &&
        laneGraph.lanes.some((lane) => lane.id === hoveredLaneId)
            ? hoveredLaneId
            : null;
    const inspection: LaneInspectionSelection = useMemo(
        () => createLaneInspectionSelection(laneGraph, activeHoveredLaneId),
        [activeHoveredLaneId, laneGraph],
    );
    const destinationLaneIds: ReadonlySet<LaneId> = useMemo(
        () => new Set(inspection.destinationLaneIds),
        [inspection.destinationLaneIds],
    );
    const outgoingTrajectoryIds: ReadonlySet<string> = useMemo(
        () => new Set(inspection.outgoingTrajectoryIds),
        [inspection.outgoingTrajectoryIds],
    );

    function onPointerMove(event: ThreeEvent<PointerEvent>): void {
        const nextHoveredLaneId: LaneId | null = findClosestLane(
            laneGraph.lanes,
            { x: event.point.x, z: event.point.z },
        );

        setHoveredLaneId((currentHoveredLaneId) =>
            currentHoveredLaneId === nextHoveredLaneId
                ? currentHoveredLaneId
                : nextHoveredLaneId,
        );
    }

    return (
        <>
            <mesh
                position-y={LANE_HOVER_SURFACE_ELEVATION}
                rotation-x={-Math.PI / 2}
                onPointerLeave={() => setHoveredLaneId(null)}
                onPointerMove={onPointerMove}
            >
                <planeGeometry
                    args={[SCENE_SURFACE_SIZE, SCENE_SURFACE_SIZE]}
                />
                <meshBasicMaterial depthWrite={false} transparent opacity={0} />
            </mesh>
            <group raycast={ignoreRaycast}>
                {laneGraph.lanes.map((lane: Lane) => {
                    const visualState: LaneVisualState = getLaneVisualState(
                        lane.id,
                        inspection.hoveredLaneId,
                        destinationLaneIds,
                    );
                    const visualStyle: LaneVisualStyle =
                        getLaneVisualStyle(visualState);

                    return (
                        <LanePathLine
                            key={lane.id}
                            color={visualStyle.color}
                            elevation={LANE_CENTERLINE_ELEVATION}
                            opacity={visualStyle.opacity}
                            points={lane.centerline}
                        />
                    );
                })}
                {laneGraph.lanes.map((lane: Lane) => {
                    const visualState: LaneVisualState = getLaneVisualState(
                        lane.id,
                        inspection.hoveredLaneId,
                        destinationLaneIds,
                    );
                    const visualStyle: LaneVisualStyle =
                        getLaneVisualStyle(visualState);

                    return (
                        <LaneDirectionArrow
                            key={lane.id}
                            color={visualStyle.color}
                            lane={lane}
                            opacity={visualStyle.opacity}
                        />
                    );
                })}
                {laneGraph.trajectories
                    .filter((trajectory) =>
                        outgoingTrajectoryIds.has(trajectory.connectionId),
                    )
                    .map((trajectory: LaneConnectionTrajectory) => (
                        <LanePathLine
                            key={trajectory.connectionId}
                            color={sceneColors.laneConnector}
                            elevation={LANE_CONNECTOR_ELEVATION}
                            opacity={1}
                            points={trajectory.points}
                        />
                    ))}
            </group>
        </>
    );
}

type LaneVisualState = 'default' | 'dimmed' | 'hovered' | 'destination';

interface LaneVisualStyle {
    readonly color: string;
    readonly opacity: number;
}

function getLaneVisualState(
    laneId: LaneId,
    hoveredLaneId: LaneId | null,
    destinationLaneIds: ReadonlySet<LaneId>,
): LaneVisualState {
    if (hoveredLaneId === null) {
        return 'default';
    }

    if (laneId === hoveredLaneId) {
        return 'hovered';
    }

    return destinationLaneIds.has(laneId) ? 'destination' : 'dimmed';
}

function getLaneVisualStyle(state: LaneVisualState): LaneVisualStyle {
    switch (state) {
        case 'hovered':
            return { color: sceneColors.laneHover, opacity: 1 };
        case 'destination':
            return { color: sceneColors.laneDestination, opacity: 1 };
        case 'dimmed':
            return {
                color: sceneColors.laneCenterline,
                opacity: DIMMED_LANE_OPACITY,
            };
        case 'default':
            return { color: sceneColors.laneCenterline, opacity: 1 };
    }
}

interface LanePathLineProps {
    readonly color: string;
    readonly elevation: number;
    readonly opacity: number;
    readonly points: readonly RoadPoint[];
}

function LanePathLine({
    color,
    elevation,
    opacity,
    points,
}: LanePathLineProps): ReactElement | null {
    const geometry: BufferGeometry | null = useMemo(
        () => createLineGeometry(points, elevation),
        [elevation, points],
    );

    if (geometry === null) {
        return null;
    }

    return (
        <lineSegments geometry={geometry}>
            <lineBasicMaterial
                color={color}
                opacity={opacity}
                transparent={opacity < 1}
            />
        </lineSegments>
    );
}

interface LaneDirectionArrowProps {
    readonly color: string;
    readonly lane: Lane;
    readonly opacity: number;
}

function LaneDirectionArrow({
    color,
    lane,
    opacity,
}: LaneDirectionArrowProps): ReactElement | null {
    const geometry: BufferGeometry | null = useMemo(
        () => createArrowGeometry(lane.centerline),
        [lane.centerline],
    );

    if (geometry === null) {
        return null;
    }

    return (
        <mesh geometry={geometry}>
            <meshBasicMaterial
                color={
                    color === sceneColors.laneCenterline
                        ? sceneColors.laneDirection
                        : color
                }
                opacity={opacity}
                side={DoubleSide}
                transparent={opacity < 1}
            />
        </mesh>
    );
}

function createLineGeometry(
    points: readonly RoadPoint[],
    elevation: number,
): BufferGeometry | null {
    if (points.length < 2) {
        return null;
    }

    const positions: number[] = [];

    for (let index: number = 1; index < points.length; index += 1) {
        appendLineSegmentPositions(
            positions,
            points[index - 1],
            points[index],
            elevation,
        );
    }

    const geometry: BufferGeometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));

    return geometry;
}

function appendLineSegmentPositions(
    positions: number[],
    startPoint: RoadPoint,
    endPoint: RoadPoint,
    elevation: number,
): void {
    positions.push(
        startPoint.x,
        elevation,
        startPoint.z,
        endPoint.x,
        elevation,
        endPoint.z,
    );
}

function createArrowGeometry(
    points: readonly RoadPoint[],
): BufferGeometry | null {
    const centerSegmentIndex: number = Math.floor((points.length - 1) / 2);
    const previous: RoadPoint | undefined = points[centerSegmentIndex];
    const next: RoadPoint | undefined = points[centerSegmentIndex + 1];

    if (previous === undefined || next === undefined) {
        return null;
    }

    const direction: RoadPoint | null = getNormalizedDirection(previous, next);

    if (direction === null) {
        return null;
    }

    const center: RoadPoint = calculateMidpoint(previous, next);
    const normal: RoadPoint = { x: -direction.z, z: direction.x };
    const tip: RoadPoint = offsetPoint(
        center,
        direction,
        LANE_DIRECTION_ARROW_LENGTH / 2,
    );
    const tailCenter: RoadPoint = offsetPoint(
        center,
        direction,
        -LANE_DIRECTION_ARROW_LENGTH / 2,
    );
    const left: RoadPoint = offsetPoint(
        tailCenter,
        normal,
        LANE_DIRECTION_ARROW_WIDTH / 2,
    );
    const right: RoadPoint = offsetPoint(
        tailCenter,
        normal,
        -LANE_DIRECTION_ARROW_WIDTH / 2,
    );
    const geometry: BufferGeometry = new BufferGeometry();

    geometry.setAttribute(
        'position',
        new Float32BufferAttribute(
            [
                tip.x,
                LANE_DIRECTION_ELEVATION,
                tip.z,
                left.x,
                LANE_DIRECTION_ELEVATION,
                left.z,
                right.x,
                LANE_DIRECTION_ELEVATION,
                right.z,
            ],
            3,
        ),
    );

    return geometry;
}

function calculateMidpoint(first: RoadPoint, second: RoadPoint): RoadPoint {
    return {
        x: (first.x + second.x) / 2,
        z: (first.z + second.z) / 2,
    };
}

function getNormalizedDirection(
    from: RoadPoint,
    to: RoadPoint,
): RoadPoint | null {
    const x: number = to.x - from.x;
    const z: number = to.z - from.z;
    const length: number = Math.hypot(x, z);

    return length === 0 ? null : { x: x / length, z: z / length };
}

function offsetPoint(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}

function ignoreRaycast(): void {}
