import { useMemo, type ReactElement } from 'react';
import { BufferGeometry, DoubleSide, Float32BufferAttribute } from 'three';
import type { RoadPoint } from '#/roads/model';
import {
    buildLaneGraph,
    type Lane,
    type LaneConnectionTrajectory,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { sceneColors } from '#/shared/theme/colors';
import { useRoadEditorStore } from '#/state/roadEditorStore';

const LANE_CENTERLINE_ELEVATION: number = 0.1;
const LANE_CONNECTOR_ELEVATION: number = 0.115;
const LANE_DIRECTION_ELEVATION: number = 0.13;
const LANE_DIRECTION_ARROW_LENGTH: number = 0.55;
const LANE_DIRECTION_ARROW_WIDTH: number = 0.28;

/** Renders read-only lane centerlines and physical lane connection paths. */
export function LaneOverlay(): ReactElement {
    const network = useRoadEditorStore((state) => state.network);
    const laneGraph: LaneGraph = useMemo(
        () => buildLaneGraph(network),
        [network],
    );

    return (
        <group raycast={ignoreRaycast}>
            {laneGraph.lanes.map((lane: Lane) => (
                <LanePathLine
                    key={lane.id}
                    color={sceneColors.laneCenterline}
                    elevation={LANE_CENTERLINE_ELEVATION}
                    points={lane.centerline}
                />
            ))}
            {laneGraph.lanes.map((lane: Lane) => (
                <LaneDirectionArrow key={lane.id} lane={lane} />
            ))}
            {laneGraph.trajectories.map(
                (trajectory: LaneConnectionTrajectory) => (
                    <LanePathLine
                        key={trajectory.connectionId}
                        color={sceneColors.laneConnector}
                        elevation={LANE_CONNECTOR_ELEVATION}
                        points={trajectory.points}
                    />
                ),
            )}
        </group>
    );
}

interface LanePathLineProps {
    readonly color: string;
    readonly elevation: number;
    readonly points: readonly RoadPoint[];
}

function LanePathLine({
    color,
    elevation,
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
            <lineBasicMaterial color={color} />
        </lineSegments>
    );
}

interface LaneDirectionArrowProps {
    readonly lane: Lane;
}

function LaneDirectionArrow({
    lane,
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
                color={sceneColors.laneDirection}
                side={DoubleSide}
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
