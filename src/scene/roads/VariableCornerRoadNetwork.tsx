import { useMemo, type ReactElement } from 'react';
import { BufferGeometry, DoubleSide, Float32BufferAttribute } from 'three';
import {
    resolveStableVariableRoadNetworkGeometry,
    resolveVariableRoadPreview,
    type ValidVariableRoadConnectionPlan,
    type VariableRoadSurface as StableVariableRoadSurface,
} from '#/experiments/road-geometry/networkGeometry';
import {
    buildStraightRoadSurfaceGeometry,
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
 * Renders stable committed surfaces and local variable-curvature previews.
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
        () => resolveStableVariableRoadNetworkGeometry(network),
        [network],
    );
    const previewNetwork = useMemo(
        () => resolveVariableRoadPreview(network, draft),
        [network, draft],
    );
    const hasPreview = draft !== null && draft.previewPoint !== null;
    const proposedSegmentId =
        previewNetwork.candidateNetwork?.segments.at(-1)?.id;
    const previewConnection =
        hasPreview && draft !== null && draft.startNodeId !== null
            ? (previewNetwork.stableGeometry?.connections.find(
                  (connection) =>
                      connection.sharedNodeId === draft.startNodeId &&
                      connection.outgoingSegmentId === proposedSegmentId,
              ) ?? null)
            : null;
    const proposedSurface = useMemo(
        () => createProposedSurface(draft, previewConnection),
        [draft, previewConnection],
    );
    const invalidPreview =
        hasPreview && previewNetwork.rejection !== null && draft !== null
            ? {
                  rejection: previewNetwork.rejection,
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
            {committedGeometry.surfaces.map((surface) => (
                <VariableRoadSurface
                    key={`committed-${surface.id}`}
                    surface={surface}
                    variant="committed"
                />
            ))}
            {committedGeometry.invalidConnections.map((connection) =>
                getRoadNode(network, connection.sharedNodeId) ===
                null ? null : (
                    <InvalidGeometryMarker
                        key={`invalid-${connection.id}`}
                        point={
                            getRoadNode(network, connection.sharedNodeId)!.point
                        }
                    />
                ),
            )}
            {proposedSurface === null ? null : (
                <VariableRoadSurface
                    surface={proposedSurface}
                    variant={
                        previewNetwork.rejection === null
                            ? 'preview'
                            : 'invalid'
                    }
                />
            )}
            {previewConnection === null ? null : (
                <VariableRoadSurface
                    surface={createTransitionSurface(previewConnection)}
                    variant="preview-transition"
                />
            )}
            {startPoint === null ? null : (
                <DraftStartMarker point={startPoint} />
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
    readonly surface: StableVariableRoadSurface;
    readonly variant:
        'committed' | 'preview' | 'preview-transition' | 'invalid';
}

function VariableRoadSurface({
    surface,
    variant,
}: VariableRoadSurfaceProps): ReactElement {
    const pavementGeometry: BufferGeometry = useMemo(
        () => createRibbonGeometry(surface.geometry.pavement),
        [surface.geometry.pavement],
    );
    const markingGeometry: BufferGeometry = useMemo(
        () => createRibbonGeometry(surface.geometry.marking),
        [surface.geometry.marking],
    );
    const firstPoint: RoadPoint = surface.geometry.centerline[0].point;
    const lastPoint: RoadPoint = surface.geometry.centerline.at(-1)!.point;
    const color: string =
        variant === 'invalid'
            ? sceneColors.roadInvalid
            : variant === 'committed'
              ? sceneColors.road
              : sceneColors.roadPreview;
    const opacity: number = variant === 'committed' ? 1 : 0.58;
    const surfaceElevation: number =
        variant === 'preview-transition'
            ? ROAD_ELEVATION + ROAD_MARKING_ELEVATION
            : ROAD_ELEVATION;

    return (
        <group>
            <mesh geometry={pavementGeometry} position-y={surfaceElevation}>
                <meshBasicMaterial
                    color={color}
                    opacity={opacity}
                    side={DoubleSide}
                    transparent={opacity < 1}
                />
            </mesh>
            <mesh
                geometry={markingGeometry}
                position-y={surfaceElevation + ROAD_MARKING_ELEVATION}
            >
                <meshBasicMaterial
                    color={
                        variant === 'invalid'
                            ? sceneColors.roadInvalid
                            : sceneColors.roadMarking
                    }
                    opacity={opacity}
                    side={DoubleSide}
                    transparent={opacity < 1}
                />
            </mesh>
            {surface.hasStartCap ? (
                <RoadEndCap color={color} point={firstPoint} />
            ) : null}
            {surface.hasEndCap ? (
                <RoadEndCap color={color} point={lastPoint} />
            ) : null}
        </group>
    );
}

interface RoadEndCapProps {
    readonly color: string;
    readonly point: RoadPoint;
}

function RoadEndCap({ color, point }: RoadEndCapProps): ReactElement {
    return (
        <mesh
            position={[point.x, ROAD_ELEVATION, point.z]}
            rotation-x={-Math.PI / 2}
        >
            <circleGeometry
                args={[EXPERIMENT_ROAD_WIDTH / 2, END_CAP_SEGMENTS]}
            />
            <meshBasicMaterial color={color} side={DoubleSide} />
        </mesh>
    );
}

function createProposedSurface(
    draft: RoadDraft | null,
    connection: ValidVariableRoadConnectionPlan | null,
): StableVariableRoadSurface | null {
    if (draft === null || draft.previewPoint === null) {
        return null;
    }

    const startPoint: RoadPoint =
        connection?.transition.endPoint ?? draft.points.at(-1)!;
    const geometry = buildStraightRoadSurfaceGeometry(
        startPoint,
        draft.previewPoint,
    );

    if (geometry === null) {
        return null;
    }

    return {
        id: 'road-preview-segment',
        kind: 'segment',
        segmentId: null,
        connectionNodeId: null,
        geometry,
        hasStartCap: false,
        hasEndCap: false,
    };
}

function createTransitionSurface(
    connection: ValidVariableRoadConnectionPlan,
): StableVariableRoadSurface {
    return {
        id: `road-preview-transition-${connection.id}`,
        kind: 'transition',
        segmentId: null,
        connectionNodeId: connection.sharedNodeId,
        geometry: {
            centerline: connection.transition.centerline,
            pavement: connection.transition.pavement,
            marking: connection.transition.marking,
        },
        hasStartCap: false,
        hasEndCap: false,
    };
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

function isFiniteRoadPoint(point: RoadPoint): boolean {
    return Number.isFinite(point.x) && Number.isFinite(point.z);
}
