import { useMemo, type ReactElement } from 'react';
import { Html } from '@react-three/drei';
import {
    BufferGeometry,
    DataTexture,
    DoubleSide,
    Float32BufferAttribute,
    LinearFilter,
    RepeatWrapping,
    RGBAFormat,
    SRGBColorSpace,
} from 'three';
import {
    calculateRoadPathLength,
    calculatePathOffsetPoint,
    createCurvedRoadPath,
    createRoadCurveGuide,
    createRoadRenderLayout,
    createRoundedRoadPath,
    getRoadWidth,
    triangulateRoadPolygon,
    type RoadCurveGuide,
    type RoadJunctionPolygon,
    type RoadRenderLayout,
    type RoadRenderSection,
} from '#/roads/roadGeometry';
import type { RoadConnection, RoadSegmentHit } from '#/roads/network';
import {
    isOneWayRoadProfile,
    isWideRoadProfile,
    type Road,
    type RoadDraft,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import { sceneColors } from '#/shared/theme/colors';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './RoadNetwork.module.css';

const ROAD_ELEVATION: number = 0.04;
const ROAD_MARKING_ELEVATION: number = 0.012;
const ROAD_MARKING_WIDTH: number = 0.035;
const ROAD_MARKING_DASH_LENGTH: number = 0.38;
const ROAD_MARKING_GAP_LENGTH: number = 0.32;
const ROAD_MARKING_DOUBLE_LINE_GAP: number = 0.11;
const ROAD_MARKING_JUNCTION_INSET: number = 0.18;
const ROAD_MARKING_JOIN_SEGMENTS: number = 8;
const ROAD_DIRECTION_ARROW_LENGTH: number = 0.72;
const ROAD_DIRECTION_ARROW_HEAD_LENGTH: number = 0.28;
const ROAD_DIRECTION_ARROW_WIDTH: number = 0.18;
const ROAD_DIRECTION_ARROW_SHAFT_WIDTH: number = 0.055;
const ROAD_DIRECTION_ARROW_PROGRESS: number = 0.5;
const ROAD_DIRECTION_ARROW_MINIMUM_PATH_LENGTH: number = 1.2;
const END_CAP_SEGMENTS: number = 24;
const TRAJECTORY_DASH_LENGTH: number = 0.32;
const TRAJECTORY_GAP_LENGTH: number = 0.42;
const TRAJECTORY_WIDTH: number = 0.06;
const TRAJECTORY_ELEVATION: number = ROAD_ELEVATION + 0.08;
const GUIDE_LABEL_ELEVATION: number = ROAD_ELEVATION + 0.16;
const MAGNET_MARKER_ELEVATION: number = ROAD_ELEVATION + 0.28;
const MAGNET_MARKER_OFFSET: number = 0.42;
const GUIDE_LABEL_GROUND_OFFSET: RoadPoint = { x: -2, z: -2 };
const ANGLE_LABEL_GROUND_OFFSET: RoadPoint = { x: 0, z: 0 };
const ROAD_LENGTH_LABEL_PROGRESS: number = 1;
const ROAD_BLUEPRINT_OPACITY: number = 0.48;
const ROAD_BLUEPRINT_MARKING_OPACITY: number = 0.9;
const ASPHALT_TEXTURE_SIZE: number = 64;
const ASPHALT_TEXTURE_SCALE: number = 1.6;
const asphaltTexture: DataTexture = createAsphaltTexture();

/** Renders committed roads, intersections, and the active construction draft. */
export function RoadNetwork(): ReactElement {
    const draft: RoadDraft | null = useRoadEditorStore((state) => state.draft);
    const isRoadToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const isRoadRemovalToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadRemovalToolActive,
    );
    const network = useRoadEditorStore((state) => state.network);
    const selectedRoadShape = useRoadEditorStore(
        (state) => state.selectedRoadShape,
    );
    const selectedRoadProfile = useRoadEditorStore(
        (state) => state.selectedRoadProfile,
    );
    const hoveredRoadConnection = useRoadEditorStore(
        (state) => state.hoveredRoadConnection,
    );
    const hoveredRoadSegment: RoadSegmentHit | null = useRoadEditorStore(
        (state) => state.hoveredRoadSegment,
    );
    const layout: RoadRenderLayout = useMemo(
        () => createRoadRenderLayout(network),
        [network],
    );
    const previewRoad: Road | null = createPreviewRoad(
        draft,
        selectedRoadShape,
    );
    const curveGuide: RoadCurveGuide | null =
        draft !== null &&
        selectedRoadShape === 'curved' &&
        draft.previewPoint !== null
            ? createRoadCurveGuide(draft.points, draft.previewPoint)
            : null;
    const draftStartPoint: RoadPoint | null = getDraftStartPoint(draft);

    return (
        <group>
            {layout.sections.map((section) => (
                <CommittedRoadSection key={section.id} section={section} />
            ))}
            {layout.junctions.map((junction) => (
                <RoadJunction key={junction.nodeId} junction={junction} />
            ))}
            {previewRoad === null ? null : (
                <>
                    <RoadPathSurface
                        mode="blueprint"
                        isCurved={selectedRoadShape === 'curved'}
                        points={previewRoad.points}
                        profile={previewRoad.profile}
                        color={
                            draft?.isPreviewAngleSnapped
                                ? sceneColors.roadAngleSnap
                                : sceneColors.roadPreview
                        }
                    />
                    <RoadLengthIndicator
                        isCurved={selectedRoadShape === 'curved'}
                        points={previewRoad.points}
                    />
                </>
            )}
            {curveGuide === null ? null : (
                <CurvedRoadTrajectory guide={curveGuide} />
            )}
            {draftStartPoint === null ? null : (
                <RoadDraftStartMarker
                    point={draftStartPoint}
                    profile={selectedRoadProfile}
                />
            )}
            <RoadConnectionMarker
                connection={hoveredRoadConnection}
                draft={draft}
                isRoadToolActive={isRoadToolActive}
                profile={selectedRoadProfile}
            />
            {draft?.magnetAngle !== undefined &&
            draft.magnetPoint !== undefined ? (
                <RoadMagnetMarker
                    angle={draft.magnetAngle}
                    point={draft.magnetPoint}
                    profile={selectedRoadProfile}
                />
            ) : null}
            {isRoadRemovalToolActive && hoveredRoadSegment !== null ? (
                <RoadRemovalMarker hit={hoveredRoadSegment} />
            ) : null}
        </group>
    );
}

interface CommittedRoadSectionProps {
    readonly section: RoadRenderSection;
}

function CommittedRoadSection({
    section,
}: CommittedRoadSectionProps): ReactElement {
    const geometry: BufferGeometry = useMemo(
        () =>
            createRoadStripGeometry(
                section.pathPoints,
                getRoadWidth(section.profile),
                ROAD_ELEVATION,
            ),
        [section],
    );
    const markingGeometry: BufferGeometry = useMemo(
        () => createSectionMarkingGeometry(section),
        [section],
    );
    const directionalArrowGeometries: readonly BufferGeometry[] = useMemo(
        () =>
            createRoadDirectionalArrowGeometries(
                section.pathPoints,
                section.profile,
            ),
        [section],
    );

    return (
        <group>
            <mesh geometry={geometry} receiveShadow>
                <AsphaltMaterial />
            </mesh>
            <mesh geometry={markingGeometry}>
                <meshBasicMaterial
                    color={sceneColors.roadMarking}
                    side={DoubleSide}
                />
            </mesh>
            {directionalArrowGeometries.map((arrowGeometry, index) => (
                <mesh key={index} geometry={arrowGeometry}>
                    <meshBasicMaterial
                        color={sceneColors.roadMarking}
                        side={DoubleSide}
                    />
                </mesh>
            ))}
            <RoadSectionCaps section={section} />
        </group>
    );
}

interface RoadJunctionProps {
    readonly junction: RoadJunctionPolygon;
}

function RoadJunction({ junction }: RoadJunctionProps): ReactElement {
    const isCurvedJoin: boolean = junction.pathPoints !== null;
    const pathStartProfile: RoadProfile =
        junction.pathProfiles?.[0] ?? junction.profile;
    const pathEndProfile: RoadProfile =
        junction.pathProfiles?.[1] ?? junction.profile;
    const geometry: BufferGeometry = useMemo(
        () =>
            junction.pathPoints === null
                ? createPolygonGeometry(junction.points, ROAD_ELEVATION)
                : createRoadStripGeometry(
                      junction.pathPoints,
                      getRoadWidth(pathStartProfile),
                      ROAD_ELEVATION,
                      getRoadWidth(pathEndProfile),
                  ),
        [junction, pathEndProfile, pathStartProfile],
    );
    const markingGeometry: BufferGeometry | null = useMemo(
        () =>
            junction.pathPoints === null
                ? null
                : createRoadTransitionMarkingGeometry(
                      junction.pathPoints,
                      pathStartProfile,
                      pathEndProfile,
                  ),
        [junction, pathEndProfile, pathStartProfile],
    );

    return (
        <group>
            <mesh
                geometry={geometry}
                receiveShadow
                renderOrder={isCurvedJoin ? 1 : 0}
            >
                <AsphaltMaterial
                    disableDepthWrite={isCurvedJoin}
                    usePolygonOffset={isCurvedJoin}
                />
            </mesh>
            {markingGeometry === null ? null : (
                <mesh geometry={markingGeometry} renderOrder={2}>
                    <meshBasicMaterial
                        color={sceneColors.roadMarking}
                        depthTest={false}
                        side={DoubleSide}
                    />
                </mesh>
            )}
        </group>
    );
}

interface AsphaltMaterialProps {
    readonly disableDepthWrite?: boolean;
    readonly usePolygonOffset?: boolean;
}

function AsphaltMaterial({
    disableDepthWrite = false,
    usePolygonOffset = false,
}: AsphaltMaterialProps): ReactElement {
    return (
        <meshStandardMaterial
            color={sceneColors.road}
            map={asphaltTexture}
            roughness={0.94}
            side={DoubleSide}
            polygonOffset={usePolygonOffset}
            polygonOffsetFactor={usePolygonOffset ? -1 : 0}
            polygonOffsetUnits={usePolygonOffset ? -1 : 0}
            depthWrite={!disableDepthWrite}
        />
    );
}

interface RoadPathSurfaceProps {
    readonly color?: string;
    readonly isCurved?: boolean;
    readonly mode: 'blueprint' | 'built';
    readonly points: readonly RoadPoint[];
    readonly profile: RoadProfile;
}

function RoadPathSurface({
    color = sceneColors.road,
    isCurved = false,
    mode,
    points,
    profile,
}: RoadPathSurfaceProps): ReactElement {
    const renderPoints: readonly RoadPoint[] = useMemo(
        () =>
            isCurved
                ? createCurvedRoadPath(points)
                : createRoundedRoadPath(points),
        [isCurved, points],
    );
    const geometry: BufferGeometry = useMemo(
        () =>
            createRoadStripGeometry(
                renderPoints,
                getRoadWidth(profile),
                ROAD_ELEVATION,
            ),
        [profile, renderPoints],
    );
    const markingGeometries: readonly BufferGeometry[] = useMemo(
        () =>
            mode === 'built'
                ? [createRoadMarkingGeometry(renderPoints, profile, 0, 0)]
                : isCurved
                  ? []
                  : createRoadPreviewMarkingGeometries(renderPoints, profile),
        [isCurved, mode, profile, renderPoints],
    );
    const directionalArrowGeometries: readonly BufferGeometry[] = useMemo(
        () => createRoadDirectionalArrowGeometries(renderPoints, profile),
        [profile, renderPoints],
    );

    if (points.length < 2) {
        return <></>;
    }

    return (
        <group>
            <mesh geometry={geometry} receiveShadow>
                <meshStandardMaterial
                    color={color}
                    map={mode === 'built' ? asphaltTexture : null}
                    opacity={mode === 'blueprint' ? ROAD_BLUEPRINT_OPACITY : 1}
                    roughness={0.94}
                    side={DoubleSide}
                    transparent={mode === 'blueprint'}
                />
            </mesh>
            {markingGeometries.map((markingGeometry, index) => (
                <mesh key={index} geometry={markingGeometry}>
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
            ))}
            {directionalArrowGeometries.map((arrowGeometry, index) => (
                <mesh key={`arrow-${index}`} geometry={arrowGeometry}>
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
            ))}
            <LegacyRoadEndCaps
                color={color}
                mode={mode}
                points={renderPoints}
                profile={profile}
            />
        </group>
    );
}

interface RoadSectionCapsProps {
    readonly section: RoadRenderSection;
}

function RoadSectionCaps({ section }: RoadSectionCapsProps): ReactElement {
    return (
        <>
            {section.hasStartCap ? (
                <BuiltRoadEndCap
                    point={section.startPoint}
                    profile={section.profile}
                />
            ) : null}
            {section.hasEndCap ? (
                <BuiltRoadEndCap
                    point={section.endPoint}
                    profile={section.profile}
                />
            ) : null}
        </>
    );
}

interface BuiltRoadEndCapProps {
    readonly point: RoadPoint;
    readonly profile: RoadProfile;
}

function BuiltRoadEndCap({
    point,
    profile,
}: BuiltRoadEndCapProps): ReactElement {
    return (
        <mesh
            position={[point.x, ROAD_ELEVATION, point.z]}
            rotation-x={-Math.PI / 2}
        >
            <circleGeometry
                args={[getRoadWidth(profile) / 2, END_CAP_SEGMENTS]}
            />
            <AsphaltMaterial />
        </mesh>
    );
}

interface LegacyRoadEndCapsProps {
    readonly color: string;
    readonly mode: 'blueprint' | 'built';
    readonly points: readonly RoadPoint[];
    readonly profile: RoadProfile;
}

function LegacyRoadEndCaps({
    color,
    mode,
    points,
    profile,
}: LegacyRoadEndCapsProps): ReactElement {
    const firstPoint: RoadPoint = points[0];
    const lastPoint: RoadPoint = points.at(-1)!;

    return (
        <>
            <LegacyRoadEndCap
                color={color}
                mode={mode}
                point={firstPoint}
                profile={profile}
            />
            <LegacyRoadEndCap
                color={color}
                mode={mode}
                point={lastPoint}
                profile={profile}
            />
        </>
    );
}

interface LegacyRoadEndCapProps {
    readonly color: string;
    readonly mode: 'blueprint' | 'built';
    readonly point: RoadPoint;
    readonly profile: RoadProfile;
}

function LegacyRoadEndCap({
    color,
    mode,
    point,
    profile,
}: LegacyRoadEndCapProps): ReactElement {
    return (
        <mesh
            position={[point.x, ROAD_ELEVATION, point.z]}
            rotation-x={-Math.PI / 2}
        >
            <circleGeometry
                args={[getRoadWidth(profile) / 2, END_CAP_SEGMENTS]}
            />
            <meshStandardMaterial
                color={color}
                map={mode === 'built' ? asphaltTexture : null}
                opacity={mode === 'blueprint' ? ROAD_BLUEPRINT_OPACITY : 1}
                roughness={0.94}
                side={DoubleSide}
                transparent={mode === 'blueprint'}
            />
        </mesh>
    );
}

function createPreviewRoad(
    draft: RoadDraft | null,
    selectedRoadShape: 'straight' | 'curved',
): Road | null {
    if (draft === null || draft.previewPoint === null) {
        return null;
    }

    return {
        id: 'road-preview',
        profile: draft.profile,
        points:
            selectedRoadShape === 'curved'
                ? [...draft.points, draft.previewPoint]
                : [draft.points.at(-1)!, draft.previewPoint],
    };
}

interface RoadLengthIndicatorProps {
    readonly isCurved: boolean;
    readonly points: readonly RoadPoint[];
}

function RoadLengthIndicator({
    isCurved,
    points,
}: RoadLengthIndicatorProps): ReactElement | null {
    const renderPoints: readonly RoadPoint[] = useMemo(
        () =>
            isCurved
                ? createCurvedRoadPath(points)
                : createRoundedRoadPath(points),
        [isCurved, points],
    );

    if (renderPoints.length < 2) {
        return null;
    }

    const labelPoint: RoadPoint = getPointAtPathProgress(
        renderPoints,
        ROAD_LENGTH_LABEL_PROGRESS,
    );
    const length: number = calculateRoadPathLength(renderPoints);

    return (
        <Html
            center
            className={styles.guideLabel}
            pointerEvents="none"
            position={toGuideLabelPosition(
                labelPoint,
                GUIDE_LABEL_GROUND_OFFSET,
            )}
        >
            <div className={`${styles.guidePanel} ${styles.lengthPanel}`}>
                <strong className={styles.lengthValue}>
                    {length.toFixed(1)} m
                </strong>
            </div>
        </Html>
    );
}

function getPointAtPathProgress(
    points: readonly RoadPoint[],
    progress: number,
): RoadPoint {
    const targetDistance: number = calculateRoadPathLength(points) * progress;
    let travelledDistance: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        const startPoint: RoadPoint = points[index];
        const endPoint: RoadPoint = points[index + 1];
        const segmentDistance: number = calculateDistance(startPoint, endPoint);

        if (travelledDistance + segmentDistance >= targetDistance) {
            const segmentProgress: number =
                segmentDistance === 0
                    ? 0
                    : (targetDistance - travelledDistance) / segmentDistance;

            return {
                x: startPoint.x + (endPoint.x - startPoint.x) * segmentProgress,
                z: startPoint.z + (endPoint.z - startPoint.z) * segmentProgress,
            };
        }

        travelledDistance += segmentDistance;
    }

    return points.at(-1)!;
}

interface CurvedRoadTrajectoryProps {
    readonly guide: RoadCurveGuide;
}

function CurvedRoadTrajectory({
    guide,
}: CurvedRoadTrajectoryProps): ReactElement {
    const trajectoryGeometry: BufferGeometry = useMemo(
        () =>
            createDashedTrajectoryGeometry([
                guide.startPoint,
                guide.controlPoint,
                guide.targetPoint,
            ]),
        [guide],
    );
    const labelPoint: RoadPoint = calculateCurveGuideLabelPoint(guide);

    return (
        <>
            <mesh geometry={trajectoryGeometry} renderOrder={4}>
                <meshBasicMaterial
                    color="#ffffff"
                    depthTest={false}
                    side={DoubleSide}
                    toneMapped={false}
                />
            </mesh>
            <Html
                center
                className={styles.guideLabel}
                pointerEvents="none"
                position={toGuideLabelPosition(
                    labelPoint,
                    ANGLE_LABEL_GROUND_OFFSET,
                )}
            >
                <div className={`${styles.guidePanel} ${styles.anglePanel}`}>
                    <strong className={styles.angleValue}>
                        {guide.angleDegrees}°
                    </strong>
                </div>
            </Html>
        </>
    );
}

function calculateCurveGuideLabelPoint(guide: RoadCurveGuide): RoadPoint {
    return {
        x: guide.controlPoint.x,
        z: guide.controlPoint.z,
    };
}

function toGuideLabelPosition(
    point: RoadPoint,
    groundOffset: RoadPoint,
): [number, number, number] {
    return [
        point.x + groundOffset.x,
        GUIDE_LABEL_ELEVATION,
        point.z + groundOffset.z,
    ];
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
    readonly profile: RoadProfile;
}

function RoadDraftStartMarker({
    point,
    profile,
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
            <ringGeometry
                args={[0.16, getRoadWidth(profile) / 2, END_CAP_SEGMENTS]}
            />
            <meshBasicMaterial
                color={sceneColors.roadPreview}
                side={DoubleSide}
            />
        </mesh>
    );
}

interface RoadConnectionMarkerProps {
    readonly connection: RoadConnection | null;
    readonly draft: RoadDraft | null;
    readonly isRoadToolActive: boolean;
    readonly profile: RoadProfile;
}

interface RoadRemovalMarkerProps {
    readonly hit: RoadSegmentHit;
}

function RoadRemovalMarker({ hit }: RoadRemovalMarkerProps): ReactElement {
    return (
        <mesh
            position={[
                hit.point.x,
                ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
                hit.point.z,
            ]}
            rotation-x={-Math.PI / 2}
        >
            <ringGeometry args={[0.16, 0.28, END_CAP_SEGMENTS]} />
            <meshBasicMaterial color={sceneColors.roadRemoval} />
        </mesh>
    );
}

function RoadConnectionMarker({
    connection,
    draft,
    isRoadToolActive,
    profile,
}: RoadConnectionMarkerProps): ReactElement | null {
    if (!isRoadToolActive || draft !== null || connection === null) {
        return null;
    }

    const isEndpoint: boolean = connection.nodeId !== null;
    const markerColor: string = !isEndpoint
        ? sceneColors.roadConnectionMidpoint
        : sceneColors.roadConnection;
    const markerOpacity: number = isEndpoint ? 1 : 0.72;

    return (
        <mesh
            position={[
                connection.point.x,
                ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
                connection.point.z,
            ]}
            rotation-x={-Math.PI / 2}
        >
            <ringGeometry
                args={[
                    getRoadWidth(profile) * 0.42,
                    getRoadWidth(profile) * 0.5,
                    END_CAP_SEGMENTS,
                ]}
            />
            <meshBasicMaterial
                color={markerColor}
                opacity={markerOpacity}
                side={DoubleSide}
                transparent
            />
        </mesh>
    );
}

interface RoadMagnetMarkerProps {
    readonly angle: number;
    readonly point: RoadPoint;
    readonly profile: RoadProfile;
}

function RoadMagnetMarker({
    angle,
    point,
    profile,
}: RoadMagnetMarkerProps): ReactElement {
    const markerPoint: RoadPoint = {
        x:
            point.x -
            Math.sin(angle) *
                (getRoadWidth(profile) / 2 + MAGNET_MARKER_OFFSET),
        z:
            point.z +
            Math.cos(angle) *
                (getRoadWidth(profile) / 2 + MAGNET_MARKER_OFFSET),
    };

    return (
        <Html
            center
            className={styles.magnetMarker}
            pointerEvents="none"
            position={[markerPoint.x, MAGNET_MARKER_ELEVATION, markerPoint.z]}
        >
            <svg
                aria-label="Road direction magnet"
                role="img"
                viewBox="0 0 24 24"
            >
                <path
                    d="M6 3v8a6 6 0 0 0 12 0V3h-4v8a2 2 0 0 1-4 0V3H6Z"
                    fill={sceneColors.roadMagnet}
                />
                <path
                    d="M6 3h4v4H6zM14 3h4v4h-4z"
                    fill={sceneColors.roadMagnet}
                />
            </svg>
        </Html>
    );
}

function createRoadStripGeometry(
    points: readonly RoadPoint[],
    startWidth: number,
    elevation: number,
    endWidth: number = startWidth,
): BufferGeometry {
    const geometry = new BufferGeometry();

    if (points.length < 2) {
        return geometry;
    }

    const positions: number[] = [];
    const textureCoordinates: number[] = [];
    const indices: number[] = [];

    appendRoadStripVertices(
        positions,
        textureCoordinates,
        points,
        startWidth,
        endWidth,
        elevation,
    );
    appendRoadStripIndices(indices, points.length);
    setGeometryAttributes(geometry, positions, textureCoordinates, indices);

    return geometry;
}

function appendRoadStripVertices(
    positions: number[],
    textureCoordinates: number[],
    points: readonly RoadPoint[],
    startWidth: number,
    endWidth: number,
    elevation: number,
): void {
    const pathProgresses: readonly number[] = calculatePathProgresses(points);

    points.forEach((point, pointIndex) => {
        const width: number = interpolateNumber(
            startWidth,
            endWidth,
            smoothStep(pathProgresses[pointIndex]),
        );
        const halfWidth: number = width / 2;
        const leftPoint: RoadPoint = calculatePathOffsetPoint(
            points,
            pointIndex,
            halfWidth,
        );
        const rightPoint: RoadPoint = calculatePathOffsetPoint(
            points,
            pointIndex,
            -halfWidth,
        );

        appendVertex(positions, textureCoordinates, leftPoint, elevation);
        appendVertex(positions, textureCoordinates, rightPoint, elevation);
    });
}

function calculatePathProgresses(
    points: readonly RoadPoint[],
): readonly number[] {
    const distances: number[] = [0];

    for (let index: number = 1; index < points.length; index += 1) {
        distances.push(
            distances[index - 1] +
                calculateDistance(points[index - 1], points[index]),
        );
    }

    const pathLength: number = distances.at(-1) ?? 0;

    return pathLength === 0
        ? distances.map(() => 0)
        : distances.map((distance) => distance / pathLength);
}

function interpolateNumber(
    start: number,
    end: number,
    progress: number,
): number {
    return start + (end - start) * progress;
}

function smoothStep(progress: number): number {
    return progress * progress * (3 - 2 * progress);
}

function appendRoadStripIndices(indices: number[], pointCount: number): void {
    for (
        let pointIndex: number = 0;
        pointIndex < pointCount - 1;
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
}

function createPolygonGeometry(
    points: readonly RoadPoint[],
    elevation: number,
): BufferGeometry {
    const geometry = new BufferGeometry();
    const positions: number[] = [];
    const textureCoordinates: number[] = [];
    const indices: number[] = [...triangulateRoadPolygon(points)];

    points.forEach((point) =>
        appendVertex(positions, textureCoordinates, point, elevation),
    );

    setGeometryAttributes(geometry, positions, textureCoordinates, indices);

    return geometry;
}

function createSectionMarkingGeometry(
    section: RoadRenderSection,
): BufferGeometry {
    const startInset: number =
        section.hasStartJunction && !section.hasStartCurvedJunction
            ? ROAD_MARKING_JUNCTION_INSET
            : 0;
    const endInset: number =
        section.hasEndJunction && !section.hasEndCurvedJunction
            ? ROAD_MARKING_JUNCTION_INSET
            : 0;

    return createRoadMarkingGeometry(
        section.pathPoints,
        section.profile,
        startInset,
        endInset,
    );
}

function createRoadMarkingGeometry(
    points: readonly RoadPoint[],
    profile: RoadProfile,
    startInset: number,
    endInset: number,
): BufferGeometry {
    const markingLayout: RoadMarkingLayout = getRoadMarkingLayout(profile);

    return createPathMarkingGeometry(
        points,
        startInset,
        endInset,
        markingLayout.dashedOffsets,
        markingLayout.solidOffsets,
    );
}

function createRoadTransitionMarkingGeometry(
    points: readonly RoadPoint[],
    startProfile: RoadProfile,
    endProfile: RoadProfile,
): BufferGeometry {
    if (startProfile === endProfile) {
        return createRoadMarkingGeometry(points, startProfile, 0, 0);
    }

    const geometry = new BufferGeometry();
    const positions: number[] = [];
    const textureCoordinates: number[] = [];
    const indices: number[] = [];
    const wideAtStart: boolean = isWideRoadProfile(startProfile);

    const centerLineOffsets: readonly number[] =
        isWideRoadProfile(startProfile) || isWideRoadProfile(endProfile)
            ? [
                  -ROAD_MARKING_DOUBLE_LINE_GAP / 2,
                  ROAD_MARKING_DOUBLE_LINE_GAP / 2,
              ]
            : [0];

    for (const offset of centerLineOffsets) {
        appendPathMarking(
            positions,
            textureCoordinates,
            indices,
            offsetRoadPath(points, offset),
            0,
            calculateRoadPathLength(points),
        );
    }

    for (const side of [-1, 1] as const) {
        const dividerPath: readonly RoadPoint[] = createTransitionDividerPath(
            points,
            wideAtStart,
            side,
        );
        const dividerLength: number = calculateRoadPathLength(dividerPath);
        const markingStart: number = wideAtStart ? 0 : dividerLength * 0.42;
        const markingEnd: number = wideAtStart
            ? dividerLength * 0.58
            : dividerLength;

        appendDashedMarkingRange(
            positions,
            textureCoordinates,
            indices,
            dividerPath,
            markingStart,
            markingEnd,
        );
    }

    setGeometryAttributes(geometry, positions, textureCoordinates, indices);

    return geometry;
}

function createTransitionDividerPath(
    points: readonly RoadPoint[],
    wideAtStart: boolean,
    side: -1 | 1,
): readonly RoadPoint[] {
    const progresses: readonly number[] = calculatePathProgresses(points);
    const dividerOffset: number = getRoadWidth('four-lane') / 4;

    return points.map((point, index) => {
        const direction: RoadPoint = calculatePathDirection(points, index);
        const wideProgress: number = wideAtStart
            ? 1 - progresses[index]
            : progresses[index];
        const offset: number = dividerOffset * smoothStep(wideProgress) * side;

        return offsetPoint(point, { x: -direction.z, z: direction.x }, offset);
    });
}

function appendDashedMarkingRange(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    points: readonly RoadPoint[],
    markingStart: number,
    markingEnd: number,
): void {
    for (
        let dashStart: number = markingStart;
        dashStart < markingEnd;
        dashStart += ROAD_MARKING_DASH_LENGTH + ROAD_MARKING_GAP_LENGTH
    ) {
        appendPathMarking(
            positions,
            textureCoordinates,
            indices,
            points,
            dashStart,
            Math.min(dashStart + ROAD_MARKING_DASH_LENGTH, markingEnd),
        );
    }
}

function createRoadPreviewMarkingGeometries(
    points: readonly RoadPoint[],
    profile: RoadProfile,
): readonly BufferGeometry[] {
    const markingLayout: RoadMarkingLayout = getRoadMarkingLayout(profile);

    return [...markingLayout.dashedOffsets, ...markingLayout.solidOffsets].map(
        (offset) =>
            createRoadStripGeometry(
                offsetRoadPath(points, offset),
                ROAD_MARKING_WIDTH,
                ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
            ),
    );
}

function createRoadDirectionalArrowGeometries(
    points: readonly RoadPoint[],
    profile: RoadProfile,
): readonly BufferGeometry[] {
    if (
        !isOneWayRoadProfile(profile) ||
        calculateRoadPathLength(points) <
            ROAD_DIRECTION_ARROW_MINIMUM_PATH_LENGTH
    ) {
        return [];
    }

    return getDirectionalArrowOffsets(profile).map((offset) =>
        createDirectionalArrowGeometry(points, offset),
    );
}

function getDirectionalArrowOffsets(profile: RoadProfile): readonly number[] {
    const width: number = getRoadWidth(profile);

    if (profile === 'one-way-one-lane') {
        return [0];
    }

    return profile === 'one-way-four-lane'
        ? [-0.375 * width, -0.125 * width, 0.125 * width, 0.375 * width]
        : [-0.25 * width, 0.25 * width];
}

function createDirectionalArrowGeometry(
    points: readonly RoadPoint[],
    laneOffset: number,
): BufferGeometry {
    const geometry = new BufferGeometry();
    const positions: number[] = [];
    const textureCoordinates: number[] = [];
    const indices: number[] = [];
    const pose: RoadPathPose = getRoadPathPose(
        points,
        ROAD_DIRECTION_ARROW_PROGRESS,
    );
    const centrePoint: RoadPoint = offsetPoint(
        pose.point,
        { x: -pose.direction.z, z: pose.direction.x },
        laneOffset,
    );

    appendDirectionalArrow(
        positions,
        textureCoordinates,
        indices,
        centrePoint,
        pose.direction,
    );
    setGeometryAttributes(geometry, positions, textureCoordinates, indices);

    return geometry;
}

interface RoadPathPose {
    readonly point: RoadPoint;
    readonly direction: RoadPoint;
}

function getRoadPathPose(
    points: readonly RoadPoint[],
    progress: number,
): RoadPathPose {
    const pathLength: number = calculateRoadPathLength(points);
    const targetDistance: number = pathLength * progress;
    let travelledDistance: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        const startPoint: RoadPoint = points[index];
        const endPoint: RoadPoint = points[index + 1];
        const segmentLength: number = calculateDistance(startPoint, endPoint);

        if (travelledDistance + segmentLength >= targetDistance) {
            const segmentProgress: number =
                segmentLength === 0
                    ? 0
                    : (targetDistance - travelledDistance) / segmentLength;

            return {
                point: {
                    x:
                        startPoint.x +
                        (endPoint.x - startPoint.x) * segmentProgress,
                    z:
                        startPoint.z +
                        (endPoint.z - startPoint.z) * segmentProgress,
                },
                direction: calculateUnitDirection(startPoint, endPoint),
            };
        }

        travelledDistance += segmentLength;
    }

    const endPoint: RoadPoint = points.at(-1)!;
    return {
        point: endPoint,
        direction: calculateUnitDirection(points.at(-2)!, endPoint),
    };
}

function appendDirectionalArrow(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    centrePoint: RoadPoint,
    direction: RoadPoint,
): void {
    const normal: RoadPoint = { x: -direction.z, z: direction.x };
    const shaftStart: RoadPoint = movePoint(
        centrePoint,
        direction,
        -ROAD_DIRECTION_ARROW_LENGTH / 2,
    );
    const headBase: RoadPoint = movePoint(
        centrePoint,
        direction,
        ROAD_DIRECTION_ARROW_LENGTH / 2 - ROAD_DIRECTION_ARROW_HEAD_LENGTH,
    );
    const tip: RoadPoint = movePoint(
        centrePoint,
        direction,
        ROAD_DIRECTION_ARROW_LENGTH / 2,
    );

    appendMarkingQuad(
        positions,
        textureCoordinates,
        indices,
        shaftStart,
        headBase,
        ROAD_DIRECTION_ARROW_SHAFT_WIDTH,
    );

    const firstVertexIndex: number = positions.length / 3;
    appendVertex(
        positions,
        textureCoordinates,
        tip,
        ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
    );
    appendVertex(
        positions,
        textureCoordinates,
        offsetPoint(headBase, normal, ROAD_DIRECTION_ARROW_WIDTH / 2),
        ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
    );
    appendVertex(
        positions,
        textureCoordinates,
        offsetPoint(headBase, normal, -ROAD_DIRECTION_ARROW_WIDTH / 2),
        ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
    );
    indices.push(firstVertexIndex, firstVertexIndex + 1, firstVertexIndex + 2);
}

interface RoadMarkingLayout {
    readonly dashedOffsets: readonly number[];
    readonly solidOffsets: readonly number[];
}

function getRoadMarkingLayout(profile: RoadProfile): RoadMarkingLayout {
    const roadWidth: number = getRoadWidth(profile);

    if (profile === 'one-way-one-lane') {
        return { dashedOffsets: [], solidOffsets: [] };
    }

    return profile === 'four-lane' || profile === 'one-way-four-lane'
        ? {
              dashedOffsets:
                  profile === 'one-way-four-lane'
                      ? [-roadWidth / 4, 0, roadWidth / 4]
                      : [-roadWidth / 4, roadWidth / 4],
              solidOffsets:
                  profile === 'one-way-four-lane'
                      ? []
                      : [
                            -ROAD_MARKING_DOUBLE_LINE_GAP / 2,
                            ROAD_MARKING_DOUBLE_LINE_GAP / 2,
                        ],
          }
        : { dashedOffsets: [0], solidOffsets: [] };
}

function createPathMarkingGeometry(
    points: readonly RoadPoint[],
    startInset: number,
    endInset: number,
    dashedOffsets: readonly number[] = [0],
    solidOffsets: readonly number[] = [],
): BufferGeometry {
    const geometry = new BufferGeometry();
    const positions: number[] = [];
    const textureCoordinates: number[] = [];
    const indices: number[] = [];
    const pathLength: number = calculateRoadPathLength(points);
    const markingEnd: number = Math.max(startInset, pathLength - endInset);

    for (const offset of solidOffsets) {
        appendPathMarking(
            positions,
            textureCoordinates,
            indices,
            offsetRoadPath(points, offset),
            startInset,
            markingEnd,
        );
    }

    for (
        let dashStart: number = startInset;
        dashStart < markingEnd;
        dashStart += ROAD_MARKING_DASH_LENGTH + ROAD_MARKING_GAP_LENGTH
    ) {
        const dashEnd: number = Math.min(
            dashStart + ROAD_MARKING_DASH_LENGTH,
            markingEnd,
        );
        for (const offset of dashedOffsets) {
            appendPathMarking(
                positions,
                textureCoordinates,
                indices,
                offsetRoadPath(points, offset),
                dashStart,
                dashEnd,
            );
        }
    }

    setGeometryAttributes(geometry, positions, textureCoordinates, indices);

    return geometry;
}

function offsetRoadPath(
    points: readonly RoadPoint[],
    offset: number,
): readonly RoadPoint[] {
    if (offset === 0) {
        return points;
    }

    return points.map((_, index) =>
        calculatePathOffsetPoint(points, index, offset),
    );
}

function createDashedTrajectoryGeometry(
    points: readonly RoadPoint[],
): BufferGeometry {
    const geometry = new BufferGeometry();
    const positions: number[] = [];
    const textureCoordinates: number[] = [];
    const indices: number[] = [];

    for (let index: number = 0; index < points.length - 1; index += 1) {
        appendDashedTrajectorySegment(
            positions,
            textureCoordinates,
            indices,
            points[index],
            points[index + 1],
        );
    }

    setGeometryAttributes(geometry, positions, textureCoordinates, indices);

    return geometry;
}

function appendDashedTrajectorySegment(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): void {
    const direction: RoadPoint = calculateUnitDirection(startPoint, endPoint);
    const length: number = calculateDistance(startPoint, endPoint);

    for (
        let dashStart: number = 0;
        dashStart < length;
        dashStart += TRAJECTORY_DASH_LENGTH + TRAJECTORY_GAP_LENGTH
    ) {
        appendMarkingQuad(
            positions,
            textureCoordinates,
            indices,
            movePoint(startPoint, direction, dashStart),
            movePoint(
                startPoint,
                direction,
                Math.min(dashStart + TRAJECTORY_DASH_LENGTH, length),
            ),
            TRAJECTORY_WIDTH,
            TRAJECTORY_ELEVATION,
        );
    }
}

function appendPathMarking(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    points: readonly RoadPoint[],
    markingStart: number,
    markingEnd: number,
): void {
    let segmentStartDistance: number = 0;

    for (let index: number = 0; index < points.length - 1; index += 1) {
        const segmentLength: number = calculateDistance(
            points[index],
            points[index + 1],
        );
        const segmentEndDistance: number = segmentStartDistance + segmentLength;
        const overlapStart: number = Math.max(
            markingStart,
            segmentStartDistance,
        );
        const overlapEnd: number = Math.min(markingEnd, segmentEndDistance);

        if (overlapStart < overlapEnd) {
            const direction: RoadPoint = calculateUnitDirection(
                points[index],
                points[index + 1],
            );
            appendMarkingQuad(
                positions,
                textureCoordinates,
                indices,
                movePoint(
                    points[index],
                    direction,
                    overlapStart - segmentStartDistance,
                ),
                movePoint(
                    points[index],
                    direction,
                    overlapEnd - segmentStartDistance,
                ),
            );
        }

        if (
            markingStart < segmentEndDistance &&
            segmentEndDistance < markingEnd
        ) {
            appendMarkingJoin(
                positions,
                textureCoordinates,
                indices,
                points[index + 1],
            );
        }

        segmentStartDistance = segmentEndDistance;
    }
}

function appendMarkingJoin(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    centrePoint: RoadPoint,
): void {
    const centreVertexIndex: number = positions.length / 3;
    const elevation: number = ROAD_ELEVATION + ROAD_MARKING_ELEVATION;

    appendVertex(positions, textureCoordinates, centrePoint, elevation);

    for (
        let index: number = 0;
        index < ROAD_MARKING_JOIN_SEGMENTS;
        index += 1
    ) {
        const angle: number =
            (index / ROAD_MARKING_JOIN_SEGMENTS) * Math.PI * 2;
        const point: RoadPoint = {
            x: centrePoint.x + Math.cos(angle) * (ROAD_MARKING_WIDTH / 2),
            z: centrePoint.z + Math.sin(angle) * (ROAD_MARKING_WIDTH / 2),
        };

        appendVertex(positions, textureCoordinates, point, elevation);
    }

    for (
        let index: number = 0;
        index < ROAD_MARKING_JOIN_SEGMENTS;
        index += 1
    ) {
        indices.push(
            centreVertexIndex,
            centreVertexIndex + index + 1,
            centreVertexIndex + ((index + 1) % ROAD_MARKING_JOIN_SEGMENTS) + 1,
        );
    }
}

function appendMarkingQuad(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    startPoint: RoadPoint,
    endPoint: RoadPoint,
    width: number = ROAD_MARKING_WIDTH,
    elevation: number = ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
): void {
    const firstVertexIndex: number = positions.length / 3;
    const direction: RoadPoint = calculateUnitDirection(startPoint, endPoint);
    const normal: RoadPoint = { x: -direction.z, z: direction.x };
    const halfWidth: number = width / 2;

    appendVertex(
        positions,
        textureCoordinates,
        offsetPoint(startPoint, normal, halfWidth),
        elevation,
    );
    appendVertex(
        positions,
        textureCoordinates,
        offsetPoint(startPoint, normal, -halfWidth),
        elevation,
    );
    appendVertex(
        positions,
        textureCoordinates,
        offsetPoint(endPoint, normal, halfWidth),
        elevation,
    );
    appendVertex(
        positions,
        textureCoordinates,
        offsetPoint(endPoint, normal, -halfWidth),
        elevation,
    );
    indices.push(
        firstVertexIndex,
        firstVertexIndex + 1,
        firstVertexIndex + 2,
        firstVertexIndex + 1,
        firstVertexIndex + 3,
        firstVertexIndex + 2,
    );
}

function appendVertex(
    positions: number[],
    textureCoordinates: number[],
    point: RoadPoint,
    elevation: number,
): void {
    positions.push(point.x, elevation, point.z);
    textureCoordinates.push(
        point.x / ASPHALT_TEXTURE_SCALE,
        point.z / ASPHALT_TEXTURE_SCALE,
    );
}

function setGeometryAttributes(
    geometry: BufferGeometry,
    positions: readonly number[],
    textureCoordinates: readonly number[],
    indices: number[],
): void {
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute(
        'uv',
        new Float32BufferAttribute(textureCoordinates, 2),
    );
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
}

function calculatePathDirection(
    points: readonly RoadPoint[],
    pointIndex: number,
): RoadPoint {
    const previousPoint: RoadPoint = points[Math.max(0, pointIndex - 1)];
    const nextPoint: RoadPoint =
        points[Math.min(points.length - 1, pointIndex + 1)];

    return calculateUnitDirection(previousPoint, nextPoint);
}

function calculateUnitDirection(from: RoadPoint, to: RoadPoint): RoadPoint {
    const distance: number = calculateDistance(from, to);

    return { x: (to.x - from.x) / distance, z: (to.z - from.z) / distance };
}

function calculateDistance(from: RoadPoint, to: RoadPoint): number {
    return Math.hypot(to.x - from.x, to.z - from.z);
}

function movePoint(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return {
        x: point.x + direction.x * distance,
        z: point.z + direction.z * distance,
    };
}

function offsetPoint(
    point: RoadPoint,
    direction: RoadPoint,
    distance: number,
): RoadPoint {
    return movePoint(point, direction, distance);
}

function createAsphaltTexture(): DataTexture {
    const pixelCount: number = ASPHALT_TEXTURE_SIZE * ASPHALT_TEXTURE_SIZE;
    const pixels: Uint8Array = new Uint8Array(pixelCount * 4);

    for (let pixelIndex: number = 0; pixelIndex < pixelCount; pixelIndex += 1) {
        const noise: number = calculateAsphaltNoise(pixelIndex);
        const offset: number = pixelIndex * 4;

        pixels[offset] = noise;
        pixels[offset + 1] = noise;
        pixels[offset + 2] = noise;
        pixels[offset + 3] = 255;
    }

    const texture = new DataTexture(
        pixels,
        ASPHALT_TEXTURE_SIZE,
        ASPHALT_TEXTURE_SIZE,
        RGBAFormat,
    );
    texture.colorSpace = SRGBColorSpace;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearFilter;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.needsUpdate = true;

    return texture;
}

function calculateAsphaltNoise(pixelIndex: number): number {
    const x: number = pixelIndex % ASPHALT_TEXTURE_SIZE;
    const y: number = Math.floor(pixelIndex / ASPHALT_TEXTURE_SIZE);
    const positionHash: number =
        Math.imul(x + 1, 374_761_393) + Math.imul(y + 1, 668_265_263);
    const mixedHash: number = Math.imul(
        positionHash ^ (positionHash >>> 13),
        1_274_126_177,
    );
    const hash: number = mixedHash ^ (mixedHash >>> 16);

    return (hash & 31) === 0 ? 118 : 158 + ((hash >>> 16) % 72);
}
