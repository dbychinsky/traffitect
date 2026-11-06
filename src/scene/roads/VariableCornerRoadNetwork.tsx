import { useMemo, type ReactElement } from 'react';
import { BufferGeometry, DoubleSide, Float32BufferAttribute } from 'three';
import {
    resolveVariableRoadNetworkGeometry,
    resolveVariableRoadPreview,
    type VariableRoadGeometryItem,
} from '#/experiments/road-geometry/networkGeometry';
import {
    EXPERIMENT_ROAD_WIDTH,
    type RoadBoundaryPair,
} from '#/experiments/road-geometry/geometry';
import { getRoadNode } from '#/roads/network';
import type { RoadDraft, RoadPoint } from '#/roads/model';
import { sceneColors } from '#/shared/theme/colors';
import { useRoadEditorStore } from '#/state/roadEditorStore';

const ROAD_ELEVATION: number = 0.04;
const ROAD_MARKING_ELEVATION: number = 0.01;
const END_CAP_SEGMENTS: number = 24;
const INVALID_MARKER_RADIUS: number = 0.42;

/**
 * Renders network chains with the experimental variable-curvature resolver.
 */
export function VariableCornerRoadNetwork(): ReactElement {
    const network = useRoadEditorStore((state) => state.network);
    const draft = useRoadEditorStore((state) => state.draft);
    const isRoadToolActive = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const hoveredRoadNodeId = useRoadEditorStore(
        (state) => state.hoveredRoadNodeId,
    );
    const committedGeometry = useMemo(
        () => resolveVariableRoadNetworkGeometry(network),
        [network],
    );
    const previewNetwork = useMemo(
        () => resolveVariableRoadPreview(network, draft),
        [network, draft],
    );
    const hasPreview = draft !== null && draft.previewPoint !== null;
    const canRenderPreview =
        hasPreview &&
        previewNetwork.geometry !== null &&
        previewNetwork.rejection === null;
    const geometry = canRenderPreview
        ? previewNetwork.geometry
        : committedGeometry;
    const invalidPreview =
        hasPreview && previewNetwork.rejection !== null && draft !== null
            ? {
                  rejection: previewNetwork.rejection,
                  startPoint: draft.points.at(-1)!,
              }
            : null;
    const startPoint: RoadPoint | null = draftStartPoint(draft);
    const hoveredNode =
        hoveredRoadNodeId === null
            ? null
            : getRoadNode(network, hoveredRoadNodeId);
    const previewNode =
        draft === null || draft.previewNodeId === null
            ? null
            : getRoadNode(network, draft.previewNodeId);

    return (
        <group>
            {geometry.items.map((item) => (
                <VariableRoadSurface item={item} key={item.chain.id} />
            ))}
            {geometry.invalidItems.map((item) => (
                <InvalidGeometryMarker
                    key={`invalid-${item.chain.id}`}
                    point={
                        item.chain.points[
                            Math.floor(item.chain.points.length / 2)
                        ]
                    }
                />
            ))}
            {startPoint === null ? null : (
                <DraftStartMarker point={startPoint} />
            )}
            {invalidPreview === null ? null : (
                <InvalidPreviewSegment
                    endPoint={invalidPreview.rejection.point}
                    startPoint={invalidPreview.startPoint}
                />
            )}
            {invalidPreview === null ||
            !isFiniteRoadPoint(invalidPreview.rejection.point) ? null : (
                <InvalidGeometryMarker point={invalidPreview.rejection.point} />
            )}
            {previewNode === null ? null : (
                <EndpointHoverMarker point={previewNode.point} />
            )}
            {!isRoadToolActive ||
            draft !== null ||
            hoveredNode === null ? null : (
                <EndpointHoverMarker point={hoveredNode.point} />
            )}
        </group>
    );
}

interface VariableRoadSurfaceProps {
    readonly item: VariableRoadGeometryItem;
}

function VariableRoadSurface({ item }: VariableRoadSurfaceProps): ReactElement {
    const pavementGeometry: BufferGeometry = useMemo(
        () => createRibbonGeometry(item.geometry.pavement),
        [item.geometry.pavement],
    );
    const markingGeometry: BufferGeometry = useMemo(
        () => createRibbonGeometry(item.geometry.marking),
        [item.geometry.marking],
    );
    const firstPoint: RoadPoint = item.geometry.centerline[0].point;
    const lastPoint: RoadPoint = item.geometry.centerline.at(-1)!.point;

    return (
        <group>
            <mesh geometry={pavementGeometry} position-y={ROAD_ELEVATION}>
                <meshBasicMaterial color={sceneColors.road} side={DoubleSide} />
            </mesh>
            <mesh
                geometry={markingGeometry}
                position-y={ROAD_ELEVATION + ROAD_MARKING_ELEVATION}
            >
                <meshBasicMaterial
                    color={sceneColors.roadMarking}
                    side={DoubleSide}
                />
            </mesh>
            {item.chain.hasStartCap ? <RoadEndCap point={firstPoint} /> : null}
            {item.chain.hasEndCap ? <RoadEndCap point={lastPoint} /> : null}
        </group>
    );
}

interface RoadEndCapProps {
    readonly point: RoadPoint;
}

function RoadEndCap({ point }: RoadEndCapProps): ReactElement {
    return (
        <mesh
            position={[point.x, ROAD_ELEVATION, point.z]}
            rotation-x={-Math.PI / 2}
        >
            <circleGeometry
                args={[EXPERIMENT_ROAD_WIDTH / 2, END_CAP_SEGMENTS]}
            />
            <meshBasicMaterial color={sceneColors.road} side={DoubleSide} />
        </mesh>
    );
}

interface MarkerProps {
    readonly point: RoadPoint;
}

function DraftStartMarker({ point }: MarkerProps): ReactElement {
    return (
        <mesh
            position={[
                point.x,
                ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
                point.z,
            ]}
            rotation-x={-Math.PI / 2}
        >
            <ringGeometry
                args={[0.16, EXPERIMENT_ROAD_WIDTH / 2, END_CAP_SEGMENTS]}
            />
            <meshBasicMaterial
                color={sceneColors.roadPreview}
                side={DoubleSide}
            />
        </mesh>
    );
}

function EndpointHoverMarker({ point }: MarkerProps): ReactElement {
    return (
        <mesh
            position={[
                point.x,
                ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
                point.z,
            ]}
            rotation-x={-Math.PI / 2}
        >
            <ringGeometry
                args={[
                    EXPERIMENT_ROAD_WIDTH * 0.45,
                    EXPERIMENT_ROAD_WIDTH * 0.65,
                    END_CAP_SEGMENTS,
                ]}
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

function InvalidGeometryMarker({ point }: MarkerProps): ReactElement {
    return (
        <mesh
            position={[
                point.x,
                ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
                point.z,
            ]}
            rotation-x={-Math.PI / 2}
        >
            <ringGeometry
                args={[INVALID_MARKER_RADIUS * 0.75, INVALID_MARKER_RADIUS, 4]}
            />
            <meshBasicMaterial
                color={sceneColors.roadInvalid}
                side={DoubleSide}
            />
        </mesh>
    );
}

interface InvalidPreviewSegmentProps {
    readonly endPoint: RoadPoint;
    readonly startPoint: RoadPoint;
}

function InvalidPreviewSegment({
    endPoint,
    startPoint,
}: InvalidPreviewSegmentProps): ReactElement | null {
    const geometry: BufferGeometry | null = useMemo(
        () => createStraightPreviewGeometry(startPoint, endPoint),
        [endPoint, startPoint],
    );

    if (geometry === null) {
        return null;
    }

    return (
        <mesh geometry={geometry} position-y={ROAD_ELEVATION}>
            <meshBasicMaterial
                color={sceneColors.roadInvalid}
                opacity={0.58}
                side={DoubleSide}
                transparent
            />
        </mesh>
    );
}

function draftStartPoint(draft: RoadDraft | null): RoadPoint | null {
    if (
        draft === null ||
        draft.points.length !== 1 ||
        draft.previewPoint !== null
    ) {
        return null;
    }

    return draft.points[0];
}

function createRibbonGeometry(boundaries: RoadBoundaryPair): BufferGeometry {
    const geometry: BufferGeometry = new BufferGeometry();
    const positions: number[] = [];
    const indices: number[] = [];

    for (
        let pointIndex: number = 0;
        pointIndex < boundaries.left.length;
        pointIndex += 1
    ) {
        const leftPoint: RoadPoint = boundaries.left[pointIndex];
        const rightPoint: RoadPoint = boundaries.right[pointIndex];

        positions.push(leftPoint.x, 0, leftPoint.z);
        positions.push(rightPoint.x, 0, rightPoint.z);
    }

    for (
        let pointIndex: number = 0;
        pointIndex < boundaries.left.length - 1;
        pointIndex += 1
    ) {
        const leftCurrent: number = pointIndex * 2;
        const rightCurrent: number = leftCurrent + 1;
        const leftNext: number = leftCurrent + 2;
        const rightNext: number = leftCurrent + 3;

        indices.push(leftCurrent, rightCurrent, leftNext);
        indices.push(rightCurrent, rightNext, leftNext);
    }

    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    return geometry;
}

function createStraightPreviewGeometry(
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): BufferGeometry | null {
    const distance: number = Math.hypot(
        endPoint.x - startPoint.x,
        endPoint.z - startPoint.z,
    );

    if (distance === 0 || !Number.isFinite(distance)) {
        return null;
    }

    if (!isFiniteRoadPoint(startPoint) || !isFiniteRoadPoint(endPoint)) {
        return null;
    }

    const normal: RoadPoint = {
        x: -(endPoint.z - startPoint.z) / distance,
        z: (endPoint.x - startPoint.x) / distance,
    };
    const halfWidth: number = EXPERIMENT_ROAD_WIDTH / 2;

    return createRibbonGeometry({
        left: [
            {
                x: startPoint.x + normal.x * halfWidth,
                z: startPoint.z + normal.z * halfWidth,
            },
            {
                x: endPoint.x + normal.x * halfWidth,
                z: endPoint.z + normal.z * halfWidth,
            },
        ],
        right: [
            {
                x: startPoint.x - normal.x * halfWidth,
                z: startPoint.z - normal.z * halfWidth,
            },
            {
                x: endPoint.x - normal.x * halfWidth,
                z: endPoint.z - normal.z * halfWidth,
            },
        ],
    });
}

function isFiniteRoadPoint(point: RoadPoint): boolean {
    return Number.isFinite(point.x) && Number.isFinite(point.z);
}
