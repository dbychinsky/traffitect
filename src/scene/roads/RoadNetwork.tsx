import type { TurnLaneEdit } from '#/roads/turnLanes';
import { createPavementWordMarking } from '#/roads/markings/pavementWordMarking';
import { Suspense, useMemo, type ReactElement } from 'react';
import { Html } from '@react-three/drei';
import { BufferGeometry, DoubleSide } from 'three';
import {
    resolveRegionPreset,
    type MapSettings,
    type RegionPreset,
} from '#/config/regions/regionConfig';
import { CURRENT_MAP_ROADSIDE_TREATMENT } from '#/config/roadsideTreatmentConfig';
import {
    createCurvedRoadPath,
    createRoadCurveGuide,
    createRoadRenderLayout,
    createRoundedRoadPath,
    getRoadWidth,
    type RoadCurveGuide,
    type RoadJunctionPolygon,
    type RoadRenderLayout,
    type RoadRenderSection,
} from '#/roads/roadGeometry';
import {
    buildRoadMarkings,
    type RoadMarking,
    type RoadMarkingLayout,
} from '#/roads/markings/roadMarkings';
import {
    createCrosswalkStripeMarkings,
    type RoadCrosswalk,
    type CrosswalkStripeMarking,
} from '#/roads/markings/crosswalkMarkings';
import {
    getCrosswalkMarkingOverride,
    getLaneUseControlSignOverrides,
    getLaneMovementConfigurations,
    getTrafficControlMarkingOverrides,
} from '#/roads/markings/roadMarkingConfiguration';
import {
    buildMapCrosswalks,
    createCrossingStops,
} from '#/scene/roads/mapCrosswalks';
import {
    calculateCurveGuideLabelPoint,
    createPreviewRoad,
    createRoadMarkingsByParentId,
    getStandaloneRoadMarkings,
    getDraftStartPoint,
    getPointAtPathProgress,
    toGuideLabelPosition,
} from '#/scene/roads/roadNetworkSceneHelpers';
import {
    getRoadMarkingStandard,
    type RoadMarkingStandard,
    type RoadMarkingStandardId,
} from '#/roads/markings/roadMarkingStandards';
import {
    createRoadChangePath,
    resolveRoadSegmentPoints,
    type RoadConnection,
    type RoadNetwork as RoadNetworkData,
    type RoadSegmentHit,
} from '#/roads/network';
import { getTrafficSigns, type TrafficSign } from '#/roads/trafficSigns';
import type { TrafficControlMarkingSelection } from '#/roads/markings/trafficControlMarkingPlacement';
import { resolveSectionLongitudinalOverrides } from '#/roads/markings/longitudinalMarkingResolution';
import type { LongitudinalMarkingSelection } from '#/roads/markings/longitudinalMarkingPlacement';
import {
    createPavementWordPlacementContext,
    resolvePavementWordPlacements,
    type PavementWordRenderPlacement,
} from '#/roads/markings/pavementWordPlacement';
import {
    getLongitudinalMarkingEditError,
    getLongitudinalMarkingInterval,
    type LongitudinalMarkingToolSettings,
} from '#/state/longitudinalMarkingEditing';
import {
    createSegmentPath,
    distanceToPathPoint,
} from '#/roads/markings/roadMarkingResolution';
import {
    createMarkingPath,
    offsetRoadPath,
} from '#/roads/markings/roadMarkingPathGeometry';
import type { TrafficControlMarkingEditMode } from '#/state/trafficControlMarkingEditing';
import { buildPedestrianCrossingSignAssemblies } from '#/roads/pedestrianCrossingSigns';
import { buildLaneUseControlSigns } from '#/roads/laneUseControlSigns';
import { getServedCrosswalks } from '#/roads/markings/servedCrosswalks';
import { buildSpeedLimitSigns } from '#/roads/speedLimitSigns';
import { resolveParkingPlaces } from '#/scenery/parking';
import { createLaneUseControlSignContext } from '#/scene/roads/laneUseControlSignResolution';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { ScenarioTrafficLocations } from '#/scene/ScenarioTrafficLocations';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import {
    getRoadMaximumPavementOffset,
    type Road,
    type RoadDraft,
    type RoadMagnetSide,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import { sceneColors } from '#/shared/theme/colors';
import {
    getRoadEndCap,
    ROAD_END_CAP_SEGMENTS,
    type RoadEndCap,
} from '#/roads/roadEndCaps';
import type { TurningCircle } from '#/roads/turningCircles';
import { AsphaltMaterial } from '#/scene/roads/AsphaltMaterial';
import {
    createCrosswalkMarkingGeometry,
    createDashedTrajectoryGeometry,
    getRoadJunctionSurfaceRendering,
    createPolygonGeometry,
    createRoadMarkingGeometries,
    createPreviewRoadStripGeometry,
    createProfileRoadStripGeometry,
    createRoadJoinGeometry,
    disposeRoadMarkingGeometries,
    getPreviewRoadMarkingLayout,
    ROAD_ELEVATION,
    ROAD_MARKING_ELEVATION,
    ROAD_SECTION_RENDER_ORDER,
    type RoadMarkingGeometry,
} from '#/scene/roads/roadRenderGeometry';
import { RoadsideSurfaceMesh } from '#/scene/roads/RoadsideSurfaceMesh';
import {
    disposeResource,
    useResourceDisposal,
} from '#/scene/useResourceDisposal';
import { TrafficFlowOverlay } from '#/scene/roads/TrafficFlowOverlay';
import { TrafficSelectionOverlay } from '#/scene/roads/TrafficSelectionOverlay';
import { TrafficSignMeshes } from '#/scene/roads/TrafficSignMeshes';
import { TrafficSignalMeshes } from '#/scene/roads/TrafficSignalMeshes';
import { TrafficSignalMovementOverlay } from '#/scene/roads/TrafficSignalMovementOverlay';
import {
    selectRoadEditPreview,
    useRoadEditorStore,
    type CrosswalkEditMode,
    type RoadShape,
    type RoadEditPreview,
} from '#/state/roadEditorStore';
import type { CrosswalkApproachSelection } from '#/roads/markings/crosswalkPlacement';
import styles from './RoadNetwork.module.css';
import { getEffectiveTrafficSignalControllers } from '#/traffic/signals/trafficSignalProgram';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';

const END_CAP_SEGMENTS: number = ROAD_END_CAP_SEGMENTS;
/** Width of the editor stroke that marks the selected longitudinal line. */
const LONGITUDINAL_HIGHLIGHT_WIDTH: number = 0.08;
const MAGNET_MARKER_ELEVATION: number = ROAD_ELEVATION + 0.28;
const MAGNET_MARKER_OFFSET: number = 0.42;
const GUIDE_LABEL_GROUND_OFFSET: RoadPoint = { x: -2, z: -2 };
const ANGLE_LABEL_GROUND_OFFSET: RoadPoint = { x: 0, z: 0 };
const ROAD_LENGTH_LABEL_PROGRESS: number = 1;
const ROAD_BLUEPRINT_OPACITY: number = 0.7;
const ROAD_BLUEPRINT_MARKING_OPACITY: number = 0.9;
const EMPTY_ROAD_MARKINGS: readonly RoadMarking[] = Object.freeze([]);

/**
 * Renders committed roads, intersections, and the active construction draft.
 */
export function RoadNetwork({
    isTrafficLocationsVisible,
}: {
    readonly isTrafficLocationsVisible: boolean;
}): ReactElement {
    const draft: RoadDraft | null = useRoadEditorStore((state) => state.draft);
    const isRoadToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive,
    );
    const isSidewalkEdit: boolean = useRoadEditorStore(
        (state) => state.sidewalkEdit !== null,
    );
    const turnLaneEdit: TurnLaneEdit | null = useRoadEditorStore(
        (state) => state.turnLaneEdit,
    );
    const isRoadUpgradeActive: boolean = useRoadEditorStore(
        (state) => state.isRoadToolActive && state.isRoadUpgradeMode,
    );
    const isRoadRemovalToolActive: boolean = useRoadEditorStore(
        (state) => state.isRoadRemovalToolActive,
    );
    const network: RoadNetworkData = useRoadEditorStore(
        (state) => state.network,
    );
    const isScenarioMode: boolean = useGameModeStore(
        (state) => state.mode === 'scenario',
    );
    const selectedRoadShape: RoadShape = useRoadEditorStore(
        (state) => state.selectedRoadShape,
    );
    const selectedRoadProfile: RoadProfile = useRoadEditorStore(
        (state) => state.selectedRoadProfile,
    );
    const hoveredRoadConnection: RoadConnection | null = useRoadEditorStore(
        (state) => state.hoveredRoadConnection,
    );
    const hoveredRoadSegment: RoadSegmentHit | null = useRoadEditorStore(
        (state) => state.hoveredRoadSegment,
    );
    const hoveredTrafficSignApproach = useRoadEditorStore(
        (state) => state.hoveredTrafficSignApproach,
    );
    const isSpeedLimitToolActive: boolean = useRoadEditorStore(
        (state) => state.isSpeedLimitToolActive,
    );
    const crosswalkEditMode: CrosswalkEditMode | null = useRoadEditorStore(
        (state) => state.crosswalkEditMode,
    );
    const hoveredCrosswalkApproach: CrosswalkApproachSelection | null =
        useRoadEditorStore((state) => state.hoveredCrosswalkApproach);
    const selectedSegmentCrosswalkId: string | null = useRoadEditorStore(
        (state) => state.selectedSegmentCrosswalkId,
    );
    const mapSettings: MapSettings = useRoadEditorStore(
        (state) => state.mapSettings,
    );
    const activeRegion: RegionPreset = useMemo(
        () => resolveRegionPreset(mapSettings.regionId),
        [mapSettings.regionId],
    );
    const layout: RoadRenderLayout = useMemo(
        () => createRoadRenderLayout(network),
        [network],
    );
    const laneGraph: LaneGraph = useMemo(
        () => buildLaneGraph(network),
        [network],
    );
    const markingStandard: RoadMarkingStandard = useMemo(
        () => getRoadMarkingStandard(activeRegion.roadMarkingStandardId),
        [activeRegion.roadMarkingStandardId],
    );
    const signalizedNodeIds: ReadonlySet<string> = useMemo(
        () =>
            new Set(
                getEffectiveTrafficSignalControllers(
                    laneGraph,
                    network.trafficSignalControllers,
                ).map((controller) => controller.nodeId),
            ),
        [laneGraph, network.trafficSignalControllers],
    );
    const displayedTrafficSigns: readonly TrafficSign[] = useMemo(
        () =>
            getTrafficSigns(network).filter(
                (sign) => !signalizedNodeIds.has(sign.nodeId),
            ),
        [network, signalizedNodeIds],
    );
    const crosswalks: readonly RoadCrosswalk[] = useMemo(
        () => buildMapCrosswalks(network, layout, laneGraph, markingStandard),
        [laneGraph, layout, markingStandard, network],
    );
    const signalCrossingStops = useMemo(
        () =>
            createCrossingStops(
                crosswalks,
                laneGraph,
                getTrafficSigns(network),
                markingStandard,
                getTrafficControlMarkingOverrides(network),
            ),
        [crosswalks, laneGraph, network, markingStandard],
    );
    const pavementWordPlacements = useMemo(
        () =>
            resolvePavementWordPlacements(
                createPavementWordPlacementContext(
                    network,
                    layout,
                    markingStandard,
                    crosswalks,
                ),
            ),
        [crosswalks, layout, markingStandard, network],
    );
    const markingLayout: RoadMarkingLayout = useMemo(
        () =>
            buildRoadMarkings(layout, {
                crosswalks,
                laneGraph,
                laneMovementConfigurations:
                    getLaneMovementConfigurations(network),
                longitudinalOverrides: resolveSectionLongitudinalOverrides(
                    network,
                    layout,
                    markingStandard,
                ),
                pavementWordPlacements,
                standardId: activeRegion.roadMarkingStandardId,
                trafficControlOverrides:
                    getTrafficControlMarkingOverrides(network),
                trafficSigns: getTrafficSigns(network),
            }),
        [
            activeRegion.roadMarkingStandardId,
            crosswalks,
            laneGraph,
            layout,
            markingStandard,
            network,
            pavementWordPlacements,
        ],
    );
    const servedCrosswalks: readonly RoadCrosswalk[] = useMemo(
        () => getServedCrosswalks(crosswalks, network),
        [crosswalks, network],
    );
    const crosswalkStripes: readonly CrosswalkStripeMarking[] = useMemo(
        () =>
            createCrosswalkStripeMarkings(
                servedCrosswalks,
                markingLayout.standard,
            ),
        [markingLayout.standard, servedCrosswalks],
    );
    const pedestrianSignAssemblies = useMemo(
        () =>
            buildPedestrianCrossingSignAssemblies(
                servedCrosswalks,
                new Map(
                    network.segments.map((segment) => [
                        segment.id,
                        segment.profile,
                    ]),
                ),
                activeRegion.trafficSignStandardId,
                getTrafficSigns(network).map((sign) => sign.position),
            ),
        [activeRegion.trafficSignStandardId, network, servedCrosswalks],
    );
    const laneUseControlSignResolution = useMemo(
        () =>
            buildLaneUseControlSigns(
                network,
                laneGraph,
                createLaneUseControlSignContext(
                    network,
                    pedestrianSignAssemblies.map((sign) => sign.position),
                ),
            ),
        [laneGraph, network, pedestrianSignAssemblies],
    );
    const hiddenLaneUseSignApproaches = useMemo(
        () =>
            new Set(
                getLaneUseControlSignOverrides(network).map(
                    (override) => `${override.nodeId}|${override.segmentId}`,
                ),
            ),
        [network],
    );
    const displayedLaneUseControlSigns = useMemo(
        () =>
            laneUseControlSignResolution.signs.filter(
                (sign) =>
                    !hiddenLaneUseSignApproaches.has(
                        `${sign.nodeId}|${sign.segmentId}`,
                    ),
            ),
        [hiddenLaneUseSignApproaches, laneUseControlSignResolution],
    );
    const signalSignPositions = useMemo(
        () => [
            ...pedestrianSignAssemblies.map((sign) => sign.position),
            ...displayedLaneUseControlSigns.map((sign) => sign.position),
        ],
        [pedestrianSignAssemblies, displayedLaneUseControlSigns],
    );
    const scenery = useRoadEditorStore((state) => state.scenery);
    const speedLimitSigns = useMemo(
        () =>
            buildSpeedLimitSigns(
                network,
                layout,
                activeRegion.trafficSignStandardId,
                [
                    ...getTrafficSigns(network).map((sign) => sign.position),
                    ...signalSignPositions,
                    ...[...resolveParkingPlaces(scenery).values()].map(
                        ({ entrance }) => entrance.position,
                    ),
                ],
            ),
        [
            activeRegion.trafficSignStandardId,
            layout,
            network,
            scenery,
            signalSignPositions,
        ],
    );
    const crosswalkGeometry: BufferGeometry = useMemo(
        () => createCrosswalkMarkingGeometry(crosswalkStripes),
        [crosswalkStripes],
    );
    useResourceDisposal(crosswalkGeometry, disposeResource);
    const previewCrosswalk: RoadCrosswalk | null = shouldPreviewCrosswalk(
        network,
        crosswalkEditMode,
        hoveredCrosswalkApproach,
        selectedSegmentCrosswalkId,
    )
        ? (hoveredCrosswalkApproach?.crosswalk ?? null)
        : null;
    const standaloneMarkingGeometries: readonly RoadMarkingGeometry[] = useMemo(
        () =>
            createRoadMarkingGeometries(
                getStandaloneRoadMarkings(markingLayout, signalizedNodeIds),
            ),
        [markingLayout, signalizedNodeIds],
    );
    useResourceDisposal(
        standaloneMarkingGeometries,
        disposeRoadMarkingGeometries,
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
    const highlightedSection: RoadRenderSection | undefined =
        isSpeedLimitToolActive || (isRoadUpgradeActive && isSidewalkEdit)
            ? layout.sections.find(
                  ({ id }) => id === hoveredRoadSegment?.segmentId,
              )
            : undefined;
    const editPreview: RoadEditPreview | null = useRoadEditorStore(
        selectRoadEditPreview,
    );
    // The upgrade of a road type and of turn lanes draw their own highlight.
    const rejectedSection: RoadRenderSection | undefined =
        (isRoadRemovalToolActive || isSidewalkEdit) &&
        editPreview?.rejection != null
            ? layout.sections.find(({ id }) => id === editPreview.segmentId)
            : undefined;

    return (
        <group>
            {isScenarioMode ? (
                <ScenarioTrafficLocations
                    graph={laneGraph}
                    isVisible={isTrafficLocationsVisible}
                    network={network}
                />
            ) : null}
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
            {(layout.turningCircles ?? []).map((circle) => (
                <TurningCircleSurface
                    key={[...circle.segmentIds].join()}
                    points={circle.points}
                />
            ))}
            <TrafficFlowOverlay layout={layout} />
            <TrafficSelectionOverlay graph={laneGraph} layout={layout} />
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
            <RoadMarkingMeshes
                markingGeometries={standaloneMarkingGeometries}
                standard={markingLayout.standard}
            />
            <CrosswalkMarkingsMesh
                geometry={crosswalkGeometry}
                standard={markingLayout.standard}
            />
            <CrosswalkPreview
                crosswalk={previewCrosswalk}
                standard={markingLayout.standard}
            />
            <RoadsideSurfaceMesh
                crosswalks={servedCrosswalks}
                layout={layout}
                scenery={scenery}
                treatment={CURRENT_MAP_ROADSIDE_TREATMENT}
            />
            <TrafficSignalMeshes
                graph={laneGraph}
                network={network}
                crossingStops={signalCrossingStops}
                signPositions={signalSignPositions}
                crosswalkStripes={crosswalkStripes}
            />
            <TrafficSignalMovementOverlay graph={laneGraph} network={network} />
            <Suspense fallback={null}>
                <TrafficSignMeshes
                    hoveredApproach={hoveredTrafficSignApproach}
                    laneUseControlSigns={displayedLaneUseControlSigns}
                    pedestrianSigns={pedestrianSignAssemblies}
                    signs={displayedTrafficSigns}
                    speedLimitSigns={speedLimitSigns}
                    standardId={activeRegion.trafficSignStandardId}
                />
            </Suspense>
            {previewRoad === null ? null : (
                <>
                    <RoadPathSurface
                        mode="blueprint"
                        isCurved={selectedRoadShape === 'curved'}
                        points={previewRoad.points}
                        profile={previewRoad.profile}
                        standardId={activeRegion.roadMarkingStandardId}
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
            {rejectedSection === undefined ? null : (
                <RoadHighlight section={rejectedSection} isValid={false} />
            )}
            {isRoadUpgradeActive &&
            turnLaneEdit === null &&
            !isSidewalkEdit &&
            hoveredRoadSegment !== null &&
            editPreview?.hint == null ? (
                <RoadUpgradeHighlight
                    isValid={editPreview?.rejection == null}
                    path={createRoadChangePath(network, hoveredRoadSegment)}
                    profile={selectedRoadProfile}
                />
            ) : null}
            {isRoadUpgradeActive ? <TurnLaneHighlight /> : null}
            {highlightedSection === undefined ||
            rejectedSection !== undefined ? null : (
                <RoadHighlight section={highlightedSection} />
            )}
            <TrafficControlMarkingEditorPreview
                standard={markingLayout.standard}
            />
            <PavementWordPreview standard={markingLayout.standard} />
            <LongitudinalMarkingEditorPreview
                layout={layout}
                network={network}
                standard={markingLayout.standard}
            />
            {crosswalkEditMode !== null && hoveredCrosswalkApproach !== null ? (
                <CrosswalkApproachMarker
                    editMode={crosswalkEditMode}
                    approach={hoveredCrosswalkApproach}
                />
            ) : null}
        </group>
    );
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
            createProfileRoadStripGeometry(
                section.pathPoints,
                section.profile,
                ROAD_ELEVATION,
            ),
        [section],
    );
    useResourceDisposal(geometry, disposeResource);
    const markingGeometries: readonly RoadMarkingGeometry[] = useMemo(
        () => createRoadMarkingGeometries(markings),
        [markings],
    );
    useResourceDisposal(markingGeometries, disposeRoadMarkingGeometries);

    return (
        <group>
            <mesh
                geometry={geometry}
                receiveShadow
                renderOrder={ROAD_SECTION_RENDER_ORDER}
            >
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

/** Paves the middle of a turning circle. */
function TurningCircleSurface({
    points,
}: Pick<TurningCircle, 'points'>): ReactElement {
    const geometry: BufferGeometry = useMemo(
        () => createPolygonGeometry(points, ROAD_ELEVATION),
        [points],
    );
    useResourceDisposal(geometry, disposeResource);

    return (
        <mesh
            geometry={geometry}
            receiveShadow
            renderOrder={ROAD_SECTION_RENDER_ORDER}
        >
            <AsphaltMaterial />
        </mesh>
    );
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
    const surfaceRendering = getRoadJunctionSurfaceRendering(isCurvedJoin);
    const geometry: BufferGeometry = useMemo(
        () =>
            junction.pathPoints === null
                ? createPolygonGeometry(junction.points, ROAD_ELEVATION)
                : createRoadJoinGeometry(
                      junction.pathPoints,
                      [pathStartProfile, pathEndProfile],
                      junction.transition,
                      ROAD_ELEVATION,
                  ),
        [junction, pathEndProfile, pathStartProfile],
    );
    useResourceDisposal(geometry, disposeResource);
    const markingGeometries: readonly RoadMarkingGeometry[] = useMemo(
        () => createRoadMarkingGeometries(markings),
        [markings],
    );
    useResourceDisposal(markingGeometries, disposeRoadMarkingGeometries);

    return (
        <group>
            <mesh
                geometry={geometry}
                receiveShadow
                renderOrder={surfaceRendering.renderOrder}
            >
                <AsphaltMaterial
                    shouldDisableDepthWrite={
                        surfaceRendering.shouldDisableDepthWrite
                    }
                    shouldUsePolygonOffset={
                        surfaceRendering.shouldUsePolygonOffset
                    }
                />
            </mesh>
            <RoadMarkingMeshes
                isDepthTestEnabled={!isCurvedJoin}
                markingGeometries={markingGeometries}
                {...(isCurvedJoin ? { renderOrder: 2 } : {})}
                standard={standard}
            />
        </group>
    );
}

interface RoadMarkingMeshesProps {
    /** Paints every marking in one editor highlight colour. */
    readonly color?: string;
    readonly isDepthTestEnabled?: boolean;
    readonly markingGeometries: readonly RoadMarkingGeometry[];
    readonly opacity?: number;
    readonly renderOrder?: number;
    readonly standard: RoadMarkingStandard;
    readonly isTransparent?: boolean;
}

/** Renders one mesh for each paint colour of prepared road markings. */
function RoadMarkingMeshes({
    color,
    isDepthTestEnabled: depthTest = true,
    markingGeometries,
    opacity = 1,
    renderOrder,
    standard,
    isTransparent: transparent = false,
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
                        color={color ?? standard[markingGeometry.color]}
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

interface CrosswalkMarkingsMeshProps {
    readonly geometry: BufferGeometry;
    readonly standard: RoadMarkingStandard;
}

function CrosswalkMarkingsMesh({
    geometry,
    standard,
}: CrosswalkMarkingsMeshProps): ReactElement {
    return (
        <mesh geometry={geometry} renderOrder={2}>
            <meshBasicMaterial color={standard.white} side={DoubleSide} />
        </mesh>
    );
}

interface CrosswalkPreviewProps {
    readonly crosswalk: RoadCrosswalk | null;
    readonly standard: RoadMarkingStandard;
}

function CrosswalkPreview({
    crosswalk,
    standard,
}: CrosswalkPreviewProps): ReactElement | null {
    const stripes: readonly CrosswalkStripeMarking[] = useMemo(
        () =>
            crosswalk === null
                ? []
                : createCrosswalkStripeMarkings([crosswalk], standard),
        [crosswalk, standard],
    );
    const geometry: BufferGeometry = useMemo(
        () => createCrosswalkMarkingGeometry(stripes),
        [stripes],
    );
    useResourceDisposal(geometry, disposeResource);

    return crosswalk === null ? null : (
        <mesh geometry={geometry} renderOrder={3}>
            <meshBasicMaterial
                color={standard.white}
                opacity={0.5}
                side={DoubleSide}
                transparent
            />
        </mesh>
    );
}

interface RoadPathSurfaceProps {
    readonly color?: string;
    readonly isCurved?: boolean;
    readonly mode: 'blueprint' | 'built';
    readonly points: readonly RoadPoint[];
    readonly profile: RoadProfile;
    readonly standardId: RoadMarkingStandardId;
}

function RoadPathSurface({
    color = sceneColors.road,
    isCurved = false,
    mode,
    points,
    profile,
    standardId,
}: RoadPathSurfaceProps): ReactElement {
    const renderPoints: readonly RoadPoint[] = useMemo(
        () =>
            isCurved
                ? createCurvedRoadPath(points)
                : createRoundedRoadPath(points),
        [isCurved, points],
    );
    const geometry: BufferGeometry | null = useMemo(
        () =>
            createPreviewRoadStripGeometry(
                renderPoints,
                profile,
                ROAD_ELEVATION,
            ),
        [profile, renderPoints],
    );
    useResourceDisposal(geometry, disposeResource);
    const markingLayout: RoadMarkingLayout = useMemo(
        () => getPreviewRoadMarkingLayout(renderPoints, profile, standardId),
        [profile, renderPoints, standardId],
    );
    const markingGeometries: readonly RoadMarkingGeometry[] = useMemo(
        () => createRoadMarkingGeometries(markingLayout.markings),
        [markingLayout],
    );
    useResourceDisposal(markingGeometries, disposeRoadMarkingGeometries);

    if (points.length < 2) {
        return <></>;
    }

    return (
        <group>
            {geometry === null ? null : (
                <mesh
                    geometry={geometry}
                    receiveShadow
                    renderOrder={ROAD_SECTION_RENDER_ORDER}
                >
                    {mode === 'built' ? (
                        <AsphaltMaterial />
                    ) : (
                        <meshLambertMaterial
                            color={color}
                            opacity={
                                mode === 'blueprint'
                                    ? ROAD_BLUEPRINT_OPACITY
                                    : 1
                            }
                            side={DoubleSide}
                            transparent={mode === 'blueprint'}
                        />
                    )}
                </mesh>
            )}
            <RoadMarkingMeshes
                markingGeometries={markingGeometries}
                opacity={
                    mode === 'blueprint' ? ROAD_BLUEPRINT_MARKING_OPACITY : 1
                }
                standard={markingLayout.standard}
                isTransparent={mode === 'blueprint'}
            />
            {geometry === null ? null : (
                <LegacyRoadEndCaps
                    color={color}
                    mode={mode}
                    points={renderPoints}
                    profile={profile}
                />
            )}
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
                    pathPoints={section.pathPoints}
                    point={section.startPoint}
                    profile={section.profile}
                    endpoint="start"
                />
            ) : null}
            {section.hasEndCap ? (
                <BuiltRoadEndCap
                    pathPoints={section.pathPoints}
                    point={section.endPoint}
                    profile={section.profile}
                    endpoint="end"
                />
            ) : null}
        </>
    );
}

interface BuiltRoadEndCapProps {
    readonly pathPoints: readonly RoadPoint[];
    readonly point: RoadPoint;
    readonly profile: RoadProfile;
    readonly endpoint: 'start' | 'end';
}

function BuiltRoadEndCap({
    pathPoints,
    point,
    profile,
    endpoint,
}: BuiltRoadEndCapProps): ReactElement {
    const cap = getRoadEndCap(pathPoints, profile, endpoint);
    const center: RoadPoint = cap?.center ?? point;

    return (
        <mesh
            position={[center.x, ROAD_ELEVATION, center.z]}
            renderOrder={ROAD_SECTION_RENDER_ORDER}
            rotation-x={-Math.PI / 2}
        >
            <circleGeometry
                args={[
                    cap?.radius ?? getRoadWidth(profile) / 2,
                    END_CAP_SEGMENTS,
                ]}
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
    const startCap: RoadEndCap | null = getRoadEndCap(points, profile, 'start');
    const endCap: RoadEndCap | null = getRoadEndCap(points, profile, 'end');

    return (
        <>
            <LegacyRoadEndCap
                cap={startCap}
                color={color}
                mode={mode}
                point={points[0]}
                profile={profile}
            />
            <LegacyRoadEndCap
                cap={endCap}
                color={color}
                mode={mode}
                point={points.at(-1)!}
                profile={profile}
            />
        </>
    );
}

interface LegacyRoadEndCapProps {
    readonly cap: RoadEndCap | null;
    readonly color: string;
    readonly mode: 'blueprint' | 'built';
    readonly point: RoadPoint;
    readonly profile: RoadProfile;
}

function LegacyRoadEndCap({
    cap,
    color,
    mode,
    point,
    profile,
}: LegacyRoadEndCapProps): ReactElement {
    const center: RoadPoint = cap?.center ?? point;

    return (
        <mesh
            position={[center.x, ROAD_ELEVATION, center.z]}
            rotation-x={-Math.PI / 2}
        >
            <circleGeometry
                args={[
                    cap?.radius ?? getRoadWidth(profile) / 2,
                    END_CAP_SEGMENTS,
                ]}
            />
            {mode === 'built' ? (
                <AsphaltMaterial />
            ) : (
                <meshLambertMaterial
                    color={color}
                    opacity={mode === 'blueprint' ? ROAD_BLUEPRINT_OPACITY : 1}
                    side={DoubleSide}
                    transparent={mode === 'blueprint'}
                />
            )}
        </mesh>
    );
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
    useResourceDisposal(trajectoryGeometry, disposeResource);
    const labelPoint: RoadPoint = calculateCurveGuideLabelPoint(guide);

    return (
        <>
            <mesh geometry={trajectoryGeometry} renderOrder={4}>
                <meshBasicMaterial
                    color={sceneColors.roadCurveGuide}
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
                args={[
                    0.16,
                    getRoadMaximumPavementOffset(profile),
                    END_CAP_SEGMENTS,
                ]}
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

interface LongitudinalMarkingEditorPreviewProps {
    readonly layout: RoadRenderLayout;
    readonly network: RoadNetworkData;
    readonly standard: RoadMarkingStandard;
}

/**
 * Highlights only the selected longitudinal line over the interval that a
 * click would edit, clipped to the visible road section.
 *
 * The committed network is not changed while the pointer moves.
 */
function LongitudinalMarkingEditorPreview({
    layout,
    network,
    standard,
}: LongitudinalMarkingEditorPreviewProps): ReactElement | null {
    const isActive: boolean = useRoadEditorStore(
        (state) => state.isLongitudinalMarkingToolActive,
    );
    const selection: LongitudinalMarkingSelection | null = useRoadEditorStore(
        (state) => state.hoveredLongitudinalMarking,
    );
    const anchor: LongitudinalMarkingSelection | null = useRoadEditorStore(
        (state) => state.longitudinalMarkingAnchor,
    );
    const settings: LongitudinalMarkingToolSettings = useRoadEditorStore(
        (state) => state.longitudinalMarkingSettings,
    );
    const highlight: RoadMarking | null = useMemo(
        () =>
            !isActive || selection === null
                ? null
                : createLongitudinalHighlight(
                      network,
                      layout,
                      selection,
                      getLongitudinalMarkingInterval(
                          settings,
                          selection,
                          anchor,
                      ),
                  ),
        [anchor, isActive, layout, network, selection, settings],
    );
    const geometries: readonly RoadMarkingGeometry[] = useMemo(
        () =>
            createRoadMarkingGeometries(highlight === null ? [] : [highlight]),
        [highlight],
    );
    useResourceDisposal(geometries, disposeRoadMarkingGeometries);

    if (!isActive || selection === null) {
        return null;
    }

    const isValid: boolean =
        getLongitudinalMarkingEditError(
            standard,
            settings,
            selection,
            anchor,
        ) === null;
    const color: string = isValid
        ? sceneColors.roadPreviewValid
        : sceneColors.roadRemoval;

    return (
        <group>
            <RoadMarkingMeshes
                color={color}
                isDepthTestEnabled={false}
                isTransparent
                markingGeometries={geometries}
                opacity={0.75}
                renderOrder={4}
                standard={standard}
            />
            {[anchor, selection].map((point, index) =>
                point === null ? null : (
                    <mesh
                        key={index}
                        position={[
                            point.position.x,
                            ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
                            point.position.z,
                        ]}
                        rotation-x={-Math.PI / 2}
                    >
                        <ringGeometry args={[0.08, 0.14, END_CAP_SEGMENTS]} />
                        <meshBasicMaterial color={color} side={DoubleSide} />
                    </mesh>
                ),
            )}
        </group>
    );
}

/**
 * Creates a wide stroke along one longitudinal line of a rendered section.
 */
function createLongitudinalHighlight(
    network: RoadNetworkData,
    layout: RoadRenderLayout,
    selection: LongitudinalMarkingSelection,
    interval: { readonly endDistance: number; readonly startDistance: number },
): RoadMarking | null {
    const section = layout.sections.find(
        (candidate) => candidate.id === selection.segmentId,
    );
    const segment = network.segments.find(
        (candidate) => candidate.id === selection.segmentId,
    );
    const endpoints =
        segment === undefined
            ? null
            : resolveRoadSegmentPoints(network, segment);

    if (section === undefined || segment === undefined || endpoints === null) {
        return null;
    }

    const sectionStart: number = distanceToPathPoint(
        createSegmentPath(segment, endpoints),
        section.startPoint,
    );
    const linePoints = offsetRoadPath(section.pathPoints, selection.offset);
    const lineLength: number = calculateRoadPathLength(linePoints);
    const scale: number =
        calculateRoadPathLength(section.pathPoints) <= 0
            ? 1
            : lineLength / calculateRoadPathLength(section.pathPoints);
    const path = createMarkingPath(
        linePoints,
        Math.max(0, (interval.startDistance - sectionStart) * scale),
        Math.min(lineLength, (interval.endDistance - sectionStart) * scale),
    );

    return path === null
        ? null
        : {
              color: 'white',
              id: 'longitudinal-highlight',
              kind: 'solid-line',
              parent: { id: section.id, type: 'section' },
              path,
              role: selection.role,
              width: LONGITUDINAL_HIGHLIGHT_WIDTH,
          };
}

interface TrafficControlMarkingEditorPreviewProps {
    readonly standard: RoadMarkingStandard;
}

/**
 * Shows the STOP or YIELD marking tool feedback under the pointer.
 *
 * Place and the second step of move show a translucent candidate marking, or
 * a red ring where the marking is not allowed.
 * Remove, restore, and the first step of move highlight the current marking
 * of the tool type.
 */
function TrafficControlMarkingEditorPreview({
    standard,
}: TrafficControlMarkingEditorPreviewProps): ReactElement | null {
    const mode: TrafficControlMarkingEditMode | null = useRoadEditorStore(
        (state) => state.trafficControlMarkingEditMode,
    );
    const selection: TrafficControlMarkingSelection | null = useRoadEditorStore(
        (state) => state.hoveredTrafficControlMarking,
    );
    const hasPickedUpMarking: boolean = useRoadEditorStore(
        (state) => state.selectedTrafficControlMarkingApproach !== null,
    );
    const showsCandidate: boolean =
        mode !== null &&
        (mode.action === 'place' ||
            (mode.action === 'move' && hasPickedUpMarking));
    const candidate: RoadMarking | null =
        selection !== null && showsCandidate && selection.placement.success
            ? selection.placement.marking.marking
            : null;
    const highlighted: RoadMarking | null =
        selection !== null &&
        mode !== null &&
        !showsCandidate &&
        selection.effectiveMarking?.type === mode.type
            ? selection.effectiveMarking.marking
            : null;
    const candidateGeometries: readonly RoadMarkingGeometry[] = useMemo(
        () =>
            createRoadMarkingGeometries(candidate === null ? [] : [candidate]),
        [candidate],
    );
    useResourceDisposal(candidateGeometries, disposeRoadMarkingGeometries);
    const highlightedGeometries: readonly RoadMarkingGeometry[] = useMemo(
        () =>
            createRoadMarkingGeometries(
                highlighted === null ? [] : [highlighted],
            ),
        [highlighted],
    );
    useResourceDisposal(highlightedGeometries, disposeRoadMarkingGeometries);

    if (mode === null || selection === null) {
        return null;
    }

    const isInvalidCandidate: boolean =
        showsCandidate && !selection.placement.success;
    const ringColor: string =
        isInvalidCandidate || mode.action === 'remove'
            ? sceneColors.roadRemoval
            : sceneColors.roadPreviewValid;

    return (
        <group>
            <RoadMarkingMeshes
                isDepthTestEnabled={false}
                isTransparent
                markingGeometries={candidateGeometries}
                opacity={0.6}
                renderOrder={4}
                standard={standard}
            />
            <RoadMarkingMeshes
                color={ringColor}
                isDepthTestEnabled={false}
                isTransparent
                markingGeometries={highlightedGeometries}
                opacity={0.85}
                renderOrder={4}
                standard={standard}
            />
            {candidate === null && highlighted === null ? (
                <mesh
                    position={[
                        selection.position.x,
                        ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
                        selection.position.z,
                    ]}
                    rotation-x={-Math.PI / 2}
                >
                    <ringGeometry args={[0.16, 0.28, END_CAP_SEGMENTS]} />
                    <meshBasicMaterial color={ringColor} side={DoubleSide} />
                </mesh>
            ) : null}
        </group>
    );
}

interface PavementWordPreviewProps {
    readonly standard: RoadMarkingStandard;
}

/**
 * Shows the word message at the pointer before it is painted.
 *
 * It is separate from the committed markings, so pointer movement does not
 * rebuild the markings of the whole map.
 */
function PavementWordPreview({
    standard,
}: PavementWordPreviewProps): ReactElement | null {
    const placement: PavementWordRenderPlacement | null = useRoadEditorStore(
        ({ hoveredPavementWord }) =>
            hoveredPavementWord === null || hoveredPavementWord.isExisting
                ? null
                : hoveredPavementWord.placement,
    );
    const geometries: readonly RoadMarkingGeometry[] = useMemo(
        () =>
            createRoadMarkingGeometries(
                placement === null
                    ? []
                    : [createPavementWordMarking(placement)],
            ),
        [placement],
    );
    useResourceDisposal(geometries, disposeRoadMarkingGeometries);

    return placement === null ? null : (
        <RoadMarkingMeshes markingGeometries={geometries} standard={standard} />
    );
}

interface CrosswalkApproachMarkerProps {
    readonly approach: CrosswalkApproachSelection;
    readonly editMode: CrosswalkEditMode;
}

function CrosswalkApproachMarker({
    approach,
    editMode,
}: CrosswalkApproachMarkerProps): ReactElement {
    const isRemoval: boolean = editMode === 'remove-crosswalk';
    const color: string =
        isRemoval || !approach.isEligible
            ? sceneColors.roadRemoval
            : sceneColors.roadPreviewValid;

    return (
        <mesh
            position={[
                approach.position.x,
                ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
                approach.position.z,
            ]}
            rotation-x={-Math.PI / 2}
        >
            <ringGeometry args={[0.24, 0.36, END_CAP_SEGMENTS]} />
            <meshBasicMaterial color={color} side={DoubleSide} />
        </mesh>
    );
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

/**
 * Shows every part of the roads that a click with a turn-lane tool would change,
 * or the road that the click cannot change.
 */
function TurnLaneHighlight(): ReactElement | null {
    const preview: RoadEditPreview | null = useRoadEditorStore((state) =>
        state.turnLaneEdit === null ? null : selectRoadEditPreview(state),
    );
    const hit: RoadSegmentHit | null = useRoadEditorStore(
        (state) => state.hoveredRoadSegment,
    );
    const rejectedRoad = useMemo(() => {
        const segment = preview?.network.segments.find(
            ({ id }) => id === hit?.segmentId,
        );

        return hit === null ||
            preview === null ||
            preview.rejection === null ||
            segment === undefined
            ? null
            : {
                  path: createRoadChangePath(preview.network, hit),
                  profile: segment.profile,
              };
    }, [hit, preview]);

    if (rejectedRoad !== null) {
        return <RoadUpgradeHighlight {...rejectedRoad} isValid={false} />;
    }

    return (
        <>
            {preview?.sections.map(({ path, profile }, index) => (
                <RoadUpgradeHighlight
                    key={index}
                    path={path}
                    profile={profile}
                />
            ))}
        </>
    );
}

/** Shows the section that an upgrade would change, with its new width. */
function RoadUpgradeHighlight({
    isValid = true,
    path,
    profile,
}: {
    readonly isValid?: boolean;
    readonly path: readonly RoadPoint[] | null;
    readonly profile: RoadProfile;
}): ReactElement | null {
    const geometry: BufferGeometry | null = useMemo(
        () =>
            path === null
                ? null
                : createPreviewRoadStripGeometry(
                      path,
                      profile,
                      ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
                  ),
        [path, profile],
    );
    useResourceDisposal(geometry, disposeResource);

    return geometry === null ? null : (
        <mesh geometry={geometry} renderOrder={3}>
            <meshBasicMaterial
                color={
                    isValid
                        ? sceneColors.roadPreviewValid
                        : sceneColors.roadPreviewInvalid
                }
                depthWrite={false}
                opacity={0.5}
                side={DoubleSide}
                transparent
            />
        </mesh>
    );
}

/** Marks the complete road that a tool would change. */
function RoadHighlight({
    isValid = true,
    section,
}: Pick<CommittedRoadSectionProps, 'section'> & {
    readonly isValid?: boolean;
}): ReactElement {
    const geometry: BufferGeometry = useMemo(
        () =>
            createProfileRoadStripGeometry(
                section.pathPoints,
                section.profile,
                ROAD_ELEVATION + ROAD_MARKING_ELEVATION,
            ),
        [section],
    );
    useResourceDisposal(geometry, disposeResource);

    return (
        <mesh geometry={geometry} renderOrder={3}>
            <meshBasicMaterial
                color={
                    isValid
                        ? sceneColors.roadSignSelection
                        : sceneColors.roadPreviewInvalid
                }
                depthWrite={false}
                opacity={isValid ? 0.4 : 0.6}
                side={DoubleSide}
                transparent
            />
        </mesh>
    );
}

function shouldPreviewCrosswalk(
    network: RoadNetworkData,
    editMode: CrosswalkEditMode | null,
    approach: CrosswalkApproachSelection | null,
    selectedSegmentCrosswalkId: string | null,
): boolean {
    if (
        approach?.crosswalk === null ||
        approach === null ||
        approach.persistedSegmentCrosswalkId !== undefined
    ) {
        return false;
    }

    if (approach.kind === 'segment') {
        return (
            editMode === 'place-crosswalk' ||
            (editMode === 'move-crosswalk' &&
                selectedSegmentCrosswalkId !== null)
        );
    }

    return (
        editMode === 'place-crosswalk' &&
        getCrosswalkMarkingOverride(network, approach)?.mode === 'disabled'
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
                    getRoadMaximumPavementOffset(profile) * 0.84,
                    getRoadMaximumPavementOffset(profile),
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
        (getRoadMaximumPavementOffset(profile) + MAGNET_MARKER_OFFSET);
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
