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
import {
    buildRoadMarkings,
    getRoadMarkingDashRanges,
    type RoadMarkingColor,
    type DirectionalArrowRoadMarking,
    type RoadMarking,
    type RoadMarkingLayout,
    type RoadMarkingPath,
} from '#/roads/markings/roadMarkings';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import type { RoadConnection, RoadSegmentHit } from '#/roads/network';
import {
    type Road,
    type RoadDraft,
    type RoadMagnetSide,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import { sceneColors } from '#/shared/theme/colors';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './RoadNetwork.module.css';

const ROAD_ELEVATION: number = 0.04;
const ROAD_MARKING_ELEVATION: number = 0.012;
const ROAD_MARKING_JOIN_SEGMENTS: number = 8;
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
const EMPTY_ROAD_MARKINGS: readonly RoadMarking[] = Object.freeze([]);
const ROAD_MARKING_COLORS: readonly RoadMarkingColor[] = ['white', 'yellow'];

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
    const markingLayout: RoadMarkingLayout = useMemo(
        () => buildRoadMarkings(layout),
        [layout],
    );
    const markingsByParentId: ReadonlyMap<string, readonly RoadMarking[]> =
        useMemo(
            () => createRoadMarkingsByParentId(markingLayout),
            [markingLayout],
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
                <CommittedRoadSection
                    key={section.id}
                    markings={
                        markingsByParentId.get(`section:${section.id}`) ??
                        EMPTY_ROAD_MARKINGS
                    }
                    section={section}
                    standard={markingLayout.standard}
                />
            ))}
            {layout.junctions.map((junction) => (
                <RoadJunction
                    key={junction.nodeId}
                    junction={junction}
                    markings={
                        markingsByParentId.get(`junction:${junction.nodeId}`) ??
                        EMPTY_ROAD_MARKINGS
                    }
                    standard={markingLayout.standard}
                />
            ))}
            {previewRoad === null ? null : (
                <>
                    <RoadPathSurface
                        mode="blueprint"
                        isCurved={selectedRoadShape === 'curved'}
                        points={previewRoad.points}
                        profile={previewRoad.profile}
                        color={
                            draft?.previewValidation?.isValid === false
                                ? sceneColors.roadPreviewInvalid
                                : sceneColors.roadPreviewValid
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
                    profile={draft.magnetProfile ?? selectedRoadProfile}
                    side={draft.magnetSide}
                />
            ) : null}
            {isRoadRemovalToolActive && hoveredRoadSegment !== null ? (
                <RoadRemovalMarker hit={hoveredRoadSegment} />
            ) : null}
        </group>
    );
}

function createRoadMarkingsByParentId(
    layout: RoadMarkingLayout,
): ReadonlyMap<string, readonly RoadMarking[]> {
    const markingsByParentId: Map<string, RoadMarking[]> = new Map();

    for (const marking of layout.markings) {
        const parentId: string = `${marking.parent.type}:${marking.parent.id}`;
        const markings: RoadMarking[] = markingsByParentId.get(parentId) ?? [];

        markings.push(marking);
        markingsByParentId.set(parentId, markings);
    }

    return markingsByParentId;
}

interface CommittedRoadSectionProps {
    readonly markings: readonly RoadMarking[];
    readonly section: RoadRenderSection;
    readonly standard: RoadMarkingStandard;
}

function CommittedRoadSection({
    markings,
    section,
    standard,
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
    const markingGeometries: readonly RoadMarkingGeometry[] = useMemo(
        () => createRoadMarkingGeometries(markings),
        [markings],
    );

    return (
        <group>
            <mesh geometry={geometry} receiveShadow>
                <AsphaltMaterial />
            </mesh>
            <RoadMarkingMeshes
                markingGeometries={markingGeometries}
                standard={standard}
            />
            <RoadSectionCaps section={section} />
        </group>
    );
}

interface RoadJunctionProps {
    readonly junction: RoadJunctionPolygon;
    readonly markings: readonly RoadMarking[];
    readonly standard: RoadMarkingStandard;
}

function RoadJunction({
    junction,
    markings,
    standard,
}: RoadJunctionProps): ReactElement {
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
    const markingGeometries: readonly RoadMarkingGeometry[] = useMemo(
        () =>
            junction.pathPoints === null
                ? []
                : createRoadMarkingGeometries(markings),
        [junction.pathPoints, markings],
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
            <RoadMarkingMeshes
                depthTest={false}
                markingGeometries={markingGeometries}
                renderOrder={2}
                standard={standard}
            />
        </group>
    );
}

interface RoadMarkingGeometry {
    readonly color: RoadMarkingColor;
    readonly geometry: BufferGeometry;
}

interface RoadMarkingMeshesProps {
    readonly depthTest?: boolean;
    readonly markingGeometries: readonly RoadMarkingGeometry[];
    readonly opacity?: number;
    readonly renderOrder?: number;
    readonly standard: RoadMarkingStandard;
    readonly transparent?: boolean;
}

function RoadMarkingMeshes({
    depthTest = true,
    markingGeometries,
    opacity = 1,
    renderOrder,
    standard,
    transparent = false,
}: RoadMarkingMeshesProps): ReactElement {
    return (
        <>
            {markingGeometries.map((markingGeometry: RoadMarkingGeometry) => (
                <mesh
                    key={markingGeometry.color}
                    geometry={markingGeometry.geometry}
                    renderOrder={renderOrder}
                >
                    <meshBasicMaterial
                        color={standard[markingGeometry.color]}
                        depthTest={depthTest}
                        opacity={opacity}
                        side={DoubleSide}
                        transparent={transparent}
                    />
                </mesh>
            ))}
        </>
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
    const markingLayout: RoadMarkingLayout = useMemo(
        () => getPreviewRoadMarkingLayout(renderPoints, profile),
        [profile, renderPoints],
    );
    const markingGeometries: readonly RoadMarkingGeometry[] = useMemo(
        () => createRoadMarkingGeometries(markingLayout.markings),
        [markingLayout],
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
            <RoadMarkingMeshes
                markingGeometries={markingGeometries}
                opacity={
                    mode === 'blueprint' ? ROAD_BLUEPRINT_MARKING_OPACITY : 1
                }
                standard={markingLayout.standard}
                transparent={mode === 'blueprint'}
            />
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
                color={sceneColors.roadPreviewValid}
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
    readonly side?: RoadMagnetSide;
}

function RoadMagnetMarker({
    angle,
    point,
    profile,
    side = 'left',
}: RoadMagnetMarkerProps): ReactElement {
    const lateralOffset: number =
        (side === 'left' ? 1 : -1) *
        (getRoadWidth(profile) / 2 + MAGNET_MARKER_OFFSET);
    const markerPoint: RoadPoint = {
        x: point.x - Math.sin(angle) * lateralOffset,
        z: point.z + Math.cos(angle) * lateralOffset,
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

function getPreviewRoadMarkingLayout(
    points: readonly RoadPoint[],
    profile: RoadProfile,
): RoadMarkingLayout {
    if (points.length < 2) {
        return buildRoadMarkings({ junctions: [], sections: [] });
    }

    const layout: RoadMarkingLayout = buildRoadMarkings({
        junctions: [],
        sections: [
            {
                endPoint: points.at(-1)!,
                hasEndCap: true,
                hasEndCurvedJunction: false,
                hasEndJunction: false,
                hasStartCap: true,
                hasStartCurvedJunction: false,
                hasStartJunction: false,
                id: 'preview',
                pathPoints: points,
                profile,
                startPoint: points[0],
            },
        ],
    });

    return layout;
}

function createRoadMarkingGeometries(
    markings: readonly RoadMarking[],
): readonly RoadMarkingGeometry[] {
    return ROAD_MARKING_COLORS.flatMap((color: RoadMarkingColor) => {
        const colorMarkings: readonly RoadMarking[] = markings.filter(
            (marking: RoadMarking) => marking.color === color,
        );

        return colorMarkings.length === 0
            ? []
            : [{ color, geometry: createRoadMarkingGeometry(colorMarkings) }];
    });
}

function createRoadMarkingGeometry(
    markings: readonly RoadMarking[],
): BufferGeometry {
    const geometry: BufferGeometry = new BufferGeometry();
    const positions: number[] = [];
    const textureCoordinates: number[] = [];
    const indices: number[] = [];

    for (const marking of markings) {
        appendRoadMarking(positions, textureCoordinates, indices, marking);
    }

    setGeometryAttributes(geometry, positions, textureCoordinates, indices);

    return geometry;
}

function appendRoadMarking(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    marking: RoadMarking,
): void {
    if (marking.kind === 'solid-line') {
        appendMarkingPath(
            positions,
            textureCoordinates,
            indices,
            marking.path,
            marking.width,
        );
        return;
    }

    if (marking.kind === 'dashed-line') {
        appendDashedMarkingPath(
            positions,
            textureCoordinates,
            indices,
            marking,
        );
        return;
    }

    if (marking.kind === 'double-solid-line') {
        for (const path of marking.paths) {
            appendMarkingPath(
                positions,
                textureCoordinates,
                indices,
                path,
                marking.width,
            );
        }
        return;
    }

    appendDirectionalArrow(positions, textureCoordinates, indices, marking);
}

function appendDashedMarkingPath(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    marking: Extract<RoadMarking, { readonly kind: 'dashed-line' }>,
): void {
    for (const dashRange of getRoadMarkingDashRanges(
        marking.path,
        marking.dashLength,
        marking.gapLength,
    )) {
        appendPathMarking(
            positions,
            textureCoordinates,
            indices,
            marking.path.points,
            dashRange.startDistance,
            dashRange.endDistance,
            marking.width,
        );
    }
}

function appendMarkingPath(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    path: RoadMarkingPath,
    width: number,
): void {
    appendPathMarking(
        positions,
        textureCoordinates,
        indices,
        path.points,
        path.startDistance,
        path.endDistance,
        width,
    );
}

function appendDirectionalArrow(
    positions: number[],
    textureCoordinates: number[],
    indices: number[],
    marking: DirectionalArrowRoadMarking,
): void {
    const normal: RoadPoint = {
        x: -marking.direction.z,
        z: marking.direction.x,
    };
    const shaftStart: RoadPoint = movePoint(
        marking.position,
        marking.direction,
        -marking.length / 2,
    );
    const headBase: RoadPoint = movePoint(
        marking.position,
        marking.direction,
        marking.length / 2 - marking.headLength,
    );
    const tip: RoadPoint = movePoint(
        marking.position,
        marking.direction,
        marking.length / 2,
    );

    appendMarkingQuad(
        positions,
        textureCoordinates,
        indices,
        shaftStart,
        headBase,
        marking.shaftWidth,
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
        offsetPoint(headBase, normal, marking.width / 2),
        ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
    );
    appendVertex(
        positions,
        textureCoordinates,
        offsetPoint(headBase, normal, -marking.width / 2),
        ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
    );
    indices.push(firstVertexIndex, firstVertexIndex + 1, firstVertexIndex + 2);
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
    width: number,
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
                width,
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
                width,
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
    width: number,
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
            x: centrePoint.x + Math.cos(angle) * (width / 2),
            z: centrePoint.z + Math.sin(angle) * (width / 2),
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
    width: number,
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
