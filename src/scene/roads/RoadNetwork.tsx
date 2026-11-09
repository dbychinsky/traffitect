import { useMemo, type ReactElement } from 'react';
import { BufferGeometry, DoubleSide, Float32BufferAttribute } from 'three';
import {
    getRoadNode,
    resolveRoadSegmentPoints,
    type RoadNetwork as RoadNetworkModel,
    type RoadNode,
} from '#/roads/network';
import {
    createRoadNodeConnectionPath,
    createRoundedRoadPath,
    ROAD_WIDTH,
} from '#/roads/roadGeometry';
import { type Road, type RoadDraft, type RoadPoint } from '#/roads/model';
import { sceneColors } from '#/shared/theme/colors';
import { useRoadEditorStore } from '#/state/roadEditorStore';

const ROAD_ELEVATION: number = 0.04;
const ROAD_MARKING_ELEVATION: number = 0.01;
const ROAD_MARKING_WIDTH: number = 0.08;
const END_CAP_SEGMENTS: number = 24;
const ROAD_BLUEPRINT_OPACITY: number = 0.48;
const ROAD_BLUEPRINT_MARKING_OPACITY: number = 0.9;

export function RoadNetwork(): ReactElement {
    const draft = useRoadEditorStore((state) => state.draft);
    const isRoadToolActive = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const network = useRoadEditorStore((state) => state.network);
    const legacyRoads = useRoadEditorStore((state) => state.roads);
    const hoveredRoadNodeId = useRoadEditorStore(
        (state) => state.hoveredRoadNodeId,
    );
    const confirmedDraftRoad = createConfirmedDraftRoad(draft);
    const previewRoad = createPreviewRoad(draft);
    const draftStartPoint = getDraftStartPoint(draft);

    return (
        <group>
            {legacyRoads.map((road) => (
                <RoadSurface key={road.id} mode="built" points={road.points} />
            ))}
            {network.segments.map((segment) => {
                const segmentPoints = resolveRoadSegmentPoints(
                    network,
                    segment,
                );

                return segmentPoints === null ? null : (
                    <RoadSurface
                        key={segment.id}
                        mode="built"
                        points={segmentPoints}
                        showEndCap={
                            getNodeDegree(network, segment.endNodeId) === 1
                        }
                        showStartCap={
                            getNodeDegree(network, segment.startNodeId) === 1
                        }
                    />
                );
            })}
            {network.nodes.map((node) => {
                const connectionPath = createNodeConnectionPath(network, node);

                return connectionPath === null ? null : (
                    <RoadNodeConnectionSurface
                        key={`connection-${node.id}`}
                        points={connectionPath}
                    />
                );
            })}
            {confirmedDraftRoad === null ? null : (
                <RoadSurface mode="built" points={confirmedDraftRoad.points} />
            )}
            {previewRoad === null ? null : (
                <RoadSurface
                    mode="blueprint"
                    points={previewRoad.points}
                    color={
                        draft?.isPreviewAngleSnapped
                            ? sceneColors.roadAngleSnap
                            : sceneColors.roadPreview
                    }
                />
            )}
            {draftStartPoint === null ? null : (
                <RoadDraftStartMarker point={draftStartPoint} />
            )}
            <EndpointHoverMarker
                draft={draft}
                isRoadToolActive={isRoadToolActive}
                node={
                    hoveredRoadNodeId === null
                        ? null
                        : getRoadNode(network, hoveredRoadNodeId)
                }
            />
        </group>
    );
}

interface RoadSurfaceProps {
    readonly color?: string;
    readonly mode: 'blueprint' | 'built';
    readonly points: readonly RoadPoint[];
    readonly showEndCap?: boolean;
    readonly showStartCap?: boolean;
}

function RoadSurface({
    color = sceneColors.road,
    mode,
    points,
    showEndCap = true,
    showStartCap = true,
}: RoadSurfaceProps): ReactElement {
    const roundedPoints = useMemo(
        () => createRoundedRoadPath(points),
        [points],
    );
    const geometry = useMemo(
        () =>
            createRoadStripGeometry(roundedPoints, ROAD_WIDTH, ROAD_ELEVATION),
        [roundedPoints],
    );
    const markingGeometry = useMemo(
        () =>
            createRoadStripGeometry(
                roundedPoints,
                ROAD_MARKING_WIDTH,
                ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
            ),
        [roundedPoints],
    );

    if (points.length < 2) {
        return <></>;
    }

    return (
        <group>
            <mesh geometry={geometry} receiveShadow>
                <meshStandardMaterial
                    color={color}
                    opacity={mode === 'blueprint' ? ROAD_BLUEPRINT_OPACITY : 1}
                    roughness={0.75}
                    side={DoubleSide}
                    transparent={mode === 'blueprint'}
                />
            </mesh>
            <mesh geometry={markingGeometry}>
                <meshBasicMaterial
                    color={sceneColors.roadMarking}
                    opacity={
                        mode === 'blueprint'
                            ? ROAD_BLUEPRINT_MARKING_OPACITY
                            : 1
                    }
                    side={DoubleSide}
                    transparent={mode === 'blueprint'}
                />
            </mesh>
            <RoadEndCaps
                color={color}
                mode={mode}
                points={roundedPoints}
                showEndCap={showEndCap}
                showStartCap={showStartCap}
            />
        </group>
    );
}

interface RoadEndCapsProps {
    readonly color: string;
    readonly mode: 'blueprint' | 'built';
    readonly points: readonly RoadPoint[];
    readonly showEndCap: boolean;
    readonly showStartCap: boolean;
}

function RoadEndCaps({
    color,
    mode,
    points,
    showEndCap,
    showStartCap,
}: RoadEndCapsProps): ReactElement {
    const firstPoint: RoadPoint = points[0];
    const lastPoint: RoadPoint = points.at(-1)!;
    const radius: number = ROAD_WIDTH / 2;

    return (
        <>
            {showStartCap ? (
                <mesh
                    position={[firstPoint.x, ROAD_ELEVATION, firstPoint.z]}
                    rotation-x={-Math.PI / 2}
                >
                    <circleGeometry args={[radius, END_CAP_SEGMENTS]} />
                    <meshStandardMaterial
                        color={color}
                        opacity={
                            mode === 'blueprint' ? ROAD_BLUEPRINT_OPACITY : 1
                        }
                        roughness={0.75}
                        side={DoubleSide}
                        transparent={mode === 'blueprint'}
                    />
                </mesh>
            ) : null}
            {showEndCap ? (
                <mesh
                    position={[lastPoint.x, ROAD_ELEVATION, lastPoint.z]}
                    rotation-x={-Math.PI / 2}
                >
                    <circleGeometry args={[radius, END_CAP_SEGMENTS]} />
                    <meshStandardMaterial
                        color={color}
                        opacity={
                            mode === 'blueprint' ? ROAD_BLUEPRINT_OPACITY : 1
                        }
                        roughness={0.75}
                        side={DoubleSide}
                        transparent={mode === 'blueprint'}
                    />
                </mesh>
            ) : null}
        </>
    );
}

interface RoadNodeConnectionSurfaceProps {
    readonly points: readonly RoadPoint[];
}

function RoadNodeConnectionSurface({
    points,
}: RoadNodeConnectionSurfaceProps): ReactElement {
    const geometry = useMemo(
        () => createRoadNodePolygonGeometry(points, ROAD_ELEVATION),
        [points],
    );

    return (
        <mesh geometry={geometry} receiveShadow>
            <meshStandardMaterial
                color={sceneColors.road}
                roughness={0.75}
                side={DoubleSide}
            />
        </mesh>
    );
}

function createPreviewRoad(draft: RoadDraft | null): Road | null {
    if (draft === null || draft.previewPoint === null) {
        return null;
    }

    const lastPoint: RoadPoint = draft.points.at(-1)!;

    return {
        id: 'road-preview',
        points: [lastPoint, draft.previewPoint],
    };
}

function createConfirmedDraftRoad(draft: RoadDraft | null): Road | null {
    if (draft === null || draft.points.length < 2) {
        return null;
    }

    return {
        id: 'road-draft-confirmed',
        points: draft.points,
    };
}

function createNodeConnectionPath(
    network: RoadNetworkModel,
    node: RoadNode,
): readonly RoadPoint[] | null {
    const connectedSegments = network.segments.filter(
        (segment) =>
            segment.startNodeId === node.id || segment.endNodeId === node.id,
    );

    if (connectedSegments.length !== 2) {
        return null;
    }

    const endpointPoints: RoadPoint[] = connectedSegments.flatMap((segment) => {
        const endpointNodeId =
            segment.startNodeId === node.id
                ? segment.endNodeId
                : segment.startNodeId;
        const endpointNode = getRoadNode(network, endpointNodeId);

        return endpointNode === null ? [] : [endpointNode.point];
    });

    if (endpointPoints.length !== 2) {
        return null;
    }

    return createRoadNodeConnectionPath(
        node.point,
        endpointPoints[0],
        endpointPoints[1],
    );
}

function getNodeDegree(network: RoadNetworkModel, nodeId: string): number {
    return network.segments.filter(
        (segment) =>
            segment.startNodeId === nodeId || segment.endNodeId === nodeId,
    ).length;
}

function getDraftStartPoint(draft: RoadDraft | null): RoadPoint | null {
    if (
        draft === null ||
        draft.points.length !== 1 ||
        draft.previewPoint !== null
    ) {
        return null;
    }

    return draft.points[0];
}

interface RoadDraftStartMarkerProps {
    readonly point: RoadPoint;
}

function RoadDraftStartMarker({
    point,
}: RoadDraftStartMarkerProps): ReactElement {
    return (
        <mesh
            position={[
                point.x,
                ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
                point.z,
            ]}
            rotation-x={-Math.PI / 2}
        >
            <ringGeometry args={[0.16, ROAD_WIDTH / 2, END_CAP_SEGMENTS]} />
            <meshBasicMaterial
                color={sceneColors.roadPreview}
                side={DoubleSide}
            />
        </mesh>
    );
}

interface EndpointHoverMarkerProps {
    readonly draft: RoadDraft | null;
    readonly isRoadToolActive: boolean;
    readonly node: RoadNode | null;
}

function EndpointHoverMarker({
    draft,
    isRoadToolActive,
    node,
}: EndpointHoverMarkerProps): ReactElement | null {
    if (!isRoadToolActive || draft !== null || node === null) {
        return null;
    }

    return (
        <mesh
            position={[
                node.point.x,
                ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
                node.point.z,
            ]}
            rotation-x={-Math.PI / 2}
        >
            <ringGeometry
                args={[ROAD_WIDTH * 0.45, ROAD_WIDTH * 0.65, END_CAP_SEGMENTS]}
            />
            <meshBasicMaterial
                color={sceneColors.roadAngleSnap}
                opacity={0.9}
                side={DoubleSide}
                transparent
            />
        </mesh>
    );
}

function createRoadStripGeometry(
    points: readonly RoadPoint[],
    width: number,
    elevation: number,
): BufferGeometry {
    const geometry = new BufferGeometry();

    if (points.length < 2) {
        return geometry;
    }

    const halfWidth: number = width / 2;
    const positions: number[] = [];
    const indices: number[] = [];

    points.forEach((point, pointIndex) => {
        const direction = calculatePathDirection(points, pointIndex);
        const normal: RoadPoint = { x: -direction.z, z: direction.x };

        positions.push(
            point.x + normal.x * halfWidth,
            elevation,
            point.z + normal.z * halfWidth,
            point.x - normal.x * halfWidth,
            elevation,
            point.z - normal.z * halfWidth,
        );
    });

    for (
        let pointIndex: number = 0;
        pointIndex < points.length - 1;
        pointIndex += 1
    ) {
        const leftCurrent: number = pointIndex * 2;
        const rightCurrent: number = leftCurrent + 1;
        const leftNext: number = leftCurrent + 2;
        const rightNext: number = leftCurrent + 3;

        indices.push(
            leftCurrent,
            rightCurrent,
            leftNext,
            rightCurrent,
            rightNext,
            leftNext,
        );
    }

    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    return geometry;
}

function createRoadNodePolygonGeometry(
    points: readonly RoadPoint[],
    elevation: number,
): BufferGeometry {
    const geometry: BufferGeometry = new BufferGeometry();
    const positions: number[] = points.flatMap((point) => [
        point.x,
        elevation,
        point.z,
    ]);
    const indices: number[] = [];

    for (
        let pointIndex: number = 1;
        pointIndex < points.length - 1;
        pointIndex += 1
    ) {
        indices.push(0, pointIndex, pointIndex + 1);
    }

    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    return geometry;
}

function calculatePathDirection(
    points: readonly RoadPoint[],
    pointIndex: number,
): RoadPoint {
    const previousPoint: RoadPoint = points[Math.max(0, pointIndex - 1)];
    const nextPoint: RoadPoint =
        points[Math.min(points.length - 1, pointIndex + 1)];
    const distance: number = Math.hypot(
        nextPoint.x - previousPoint.x,
        nextPoint.z - previousPoint.z,
    );

    return {
        x: (nextPoint.x - previousPoint.x) / distance,
        z: (nextPoint.z - previousPoint.z) / distance,
    };
}
