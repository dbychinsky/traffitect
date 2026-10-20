import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import {
    useEffect,
    useMemo,
    useRef,
    useState,
    type ElementRef,
    type ReactElement,
} from 'react';
import * as THREE from 'three';
import { registerRoadEditorKeyboardShortcuts } from '#/editor/roadEditorKeyboard';
import { registerRoadEditorFocusSurface } from '#/editor/roadEditorFocus';
import type { RoadAngleAssistance } from '#/editor/roadEditorTransaction';
import {
    findNearestRoadEndpointSnap,
    ROAD_ENDPOINT_SNAP_RADIUS_PX,
    type RoadSnapTarget,
} from '#/editor/roadEndpointSnapping';
import {
    nodeSelectionTolerance,
    pickRouteNode,
    pickRoadNode,
    pickRoadSegment,
    selectionTolerance,
} from '#/editor/roadSelection';
import { REGION_01 } from '#/region/regionDefinition';
import { sceneColors } from '#/shared/theme/colors';
import {
    PAVEMENT_HEIGHT,
    createCompiledPavementGeometry,
} from '#/scene/compiledPavementGeometry';
import { RoadLaneMarkings } from '#/scene/RoadLaneMarkings';
import { LaneDebugOverlay } from '#/scene/LaneDebugOverlay';
import { TrafficFlowOverlay } from '#/scene/TrafficFlowOverlay';
import { TrafficSignalOverlay } from '#/scene/TrafficSignalOverlay';
import { ROAD_EDITOR_MOUSE_BUTTONS } from '#/scene/roadEditorCameraControls';
import {
    hasExceededRightClickDragThreshold,
    preventContextMenu,
    LEFT_CLICK_DRAG_THRESHOLD,
    shouldBeginConstructionOnLeftPointerDown,
    shouldFinishRouteOnGroundClick,
    shouldHandleGroundClick,
    type PointerScreenPosition,
    registerRightClickConstructionCancellation,
} from '#/scene/roadEditorPointerInput';
import type { CompiledRoadGeometry } from '#/geometry/roadGeometryTypes';
import { recordRoadEditorKeyboardTrace } from '#/state/roadEditorDebug';
import {
    useRoadEditorStore,
    type RouteNodeSelection,
    type RouteInteractionMode,
} from '#/state/roadEditorStore';
import { useViewStore } from '#/state/viewStore';
import { useRoadEditorCameraKeyboard } from '#/scene/roadEditorCameraKeyboard';
import {
    evaluateCubicBezierTangent,
    flattenCubicBezier,
    type CubicBezierCurve,
} from '#/geometry/cubicBezier';
import { createCurveRoadPreviewGeometry } from '#/scene/curveRoadPreviewGeometry';
import { RoadExteriorBorders } from '#/scene/RoadExteriorBorders';
import {
    createRoutePolyline,
    createSourceSegmentPolyline,
} from '#/scene/routeOverlayGeometry';
import type { FoundRoute } from '#/routing/roadRouter';

const ROAD_PREVIEW_HEIGHT = 0.12;
const ROUTE_OVERLAY_HEIGHT = 0.14;
const UNAVAILABLE_OVERLAY_HEIGHT = 0.1;
const ROUTE_MARKER_HEIGHT = 0.3;

interface RouteHoverState {
    readonly selection: RouteNodeSelection;
    readonly mode: RouteInteractionMode;
    readonly nodeId?: string;
    readonly segmentId?: string;
}

interface SceneIntersectionPoint {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

type PointerEventWithIntersectionPoint = PointerEvent & {
    readonly point?: SceneIntersectionPoint;
};

function getIntersectionPoint(
    event: ThreeEvent<PointerEvent>,
): SceneIntersectionPoint | undefined {
    return (
        event.point ??
        (event.nativeEvent as PointerEventWithIntersectionPoint).point
    );
}

function SceneContent(): ReactElement {
    const compiledGeometry = useRoadEditorStore(
        (state) => state.compiledGeometry,
    );
    const previewStart = useRoadEditorStore(
        (state) => state.constructionStart?.position,
    );
    const previewEnd = useRoadEditorStore((state) => state.previewEnd);
    const curveDraft = useRoadEditorStore((state) => state.curveDraft);
    const curveControlPoint = useRoadEditorStore(
        (state) => state.curveControlPoint,
    );
    const angleAssist = useRoadEditorStore((state) => state.angleAssist);
    const sourceProfileId = useRoadEditorStore(
        (state) => state.sourceProfileId,
    );
    const sourceGeometryKind = useRoadEditorStore(
        (state) => state.sourceGeometryKind,
    );
    const beginConstruction = useRoadEditorStore(
        (state) => state.beginConstruction,
    );
    const updatePreview = useRoadEditorStore((state) => state.updatePreview);
    const commitConstruction = useRoadEditorStore(
        (state) => state.commitConstruction,
    );
    const activeTool = useRoadEditorStore((state) => state.activeTool);
    const snapToRoadEndpoints = useRoadEditorStore(
        (state) => state.snapToRoadEndpoints,
    );
    const smoothContinuation = useRoadEditorStore(
        (state) => state.smoothContinuation,
    );
    const laneGraphResult = useRoadEditorStore(
        (state) => state.laneGraphResult,
    );
    const laneDebugVisible = useRoadEditorStore(
        (state) => state.laneDebugVisible,
    );
    const snapTarget = useRoadEditorStore((state) => state.snapTarget);
    const setSnapTarget = useRoadEditorStore((state) => state.setSnapTarget);
    const network = useRoadEditorStore((state) => state.network);
    const selectedSegmentId = useRoadEditorStore(
        (state) => state.selectedSegmentId,
    );
    const upgradeTargetSegmentId = useRoadEditorStore(
        (state) => state.upgradeTargetSegmentId,
    );
    const unavailableSegmentIds = useRoadEditorStore(
        (state) => state.unavailableSegmentIds,
    );
    const routeResult = useRoadEditorStore((state) => state.routeResult);
    const routeSelection = useRoadEditorStore((state) => state.routeSelection);
    const routeInteractionMode = useRoadEditorStore(
        (state) => state.routeInteractionMode,
    );
    const routeConstructionStatus = useRoadEditorStore(
        (state) => state.routeConstructionStatus,
    );
    const trafficFlowAssignment = useRoadEditorStore(
        (state) => state.trafficFlowAssignment,
    );
    const trafficFlowVisible = useRoadEditorStore(
        (state) => state.trafficFlowVisible,
    );
    const trafficSignalsVisible = useRoadEditorStore(
        (state) => state.trafficSignalsVisible,
    );
    const selectedTrafficJunctionId = useRoadEditorStore(
        (state) => state.selectedTrafficJunctionId,
    );
    const trafficInspectionTimeSeconds = useRoadEditorStore(
        (state) => state.trafficInspectionTimeSeconds,
    );
    const signalPlans = useRoadEditorStore((state) => state.signalPlans);
    const selectRouteNode = useRoadEditorStore(
        (state) => state.selectRouteNode,
    );
    const finishRouteConstruction = useRoadEditorStore(
        (state) => state.finishRouteConstruction,
    );
    const selectTrafficJunction = useRoadEditorStore(
        (state) => state.selectTrafficJunction,
    );
    const setSegmentAvailability = useRoadEditorStore(
        (state) => state.setSegmentAvailability,
    );
    const selectRoad = useRoadEditorStore((state) => state.selectRoad);
    const upgradeRoad = useRoadEditorStore((state) => state.upgradeRoad);
    const setUpgradeTarget = useRoadEditorStore(
        (state) => state.setUpgradeTarget,
    );
    const cancelConstruction = useRoadEditorStore(
        (state) => state.cancelConstruction,
    );
    const undo = useRoadEditorStore((state) => state.undo);
    const redo = useRoadEditorStore((state) => state.redo);
    const handleEscape = useRoadEditorStore((state) => state.handleEscape);
    const { camera, gl } = useThree();
    const controlsRef = useRef<ElementRef<typeof OrbitControls> | null>(null);
    const leftPointerDragged = useRef(false);
    const leftPointerStartedConstruction = useRef(false);
    const leftPointerDownPosition = useRef<PointerScreenPosition | undefined>(
        undefined,
    );
    const [routeHover, setRouteHover] = useState<RouteHoverState>();
    useRoadEditorCameraKeyboard(controlsRef, REGION_01.bounds);
    const routeHoverNodeId =
        activeTool === 'route' &&
        routeConstructionStatus === 'selecting' &&
        routeHover?.selection === routeSelection &&
        routeHover.mode === 'select'
            ? routeHover.nodeId
            : undefined;
    const routeHoverSegmentId =
        activeTool === 'route' &&
        routeHover?.selection === routeSelection &&
        routeHover.mode === 'close'
            ? routeHover.segmentId
            : undefined;

    useEffect(() => {
        useViewStore.getState().markSceneReady();
    }, []);

    useEffect(() => {
        return registerRoadEditorKeyboardShortcuts(
            window,
            {
                handleEscape,
                redo,
                undo,
            },
            recordRoadEditorKeyboardTrace,
        );
    }, [handleEscape, redo, undo]);

    useEffect(() => {
        return registerRightClickConstructionCancellation(
            gl.domElement,
            window,
            () => {
                const state = useRoadEditorStore.getState();
                return (
                    state.activeTool === 'road' &&
                    state.constructionStart !== undefined
                );
            },
            cancelConstruction,
        );
    }, [cancelConstruction, gl]);

    useEffect(() => {
        const canvas = gl.domElement;
        const unregister = registerRoadEditorFocusSurface(canvas);
        return () => {
            unregister();
        };
    }, [gl]);

    const findSnapTarget = (
        event: ThreeEvent<PointerEvent>,
    ): RoadSnapTarget | undefined => {
        if (activeTool !== 'road') {
            return undefined;
        }
        const isCurveControlStage =
            activeTool === 'road' &&
            sourceGeometryKind === 'cubic-bezier' &&
            previewStart !== undefined &&
            curveControlPoint === undefined;
        if (!snapToRoadEndpoints || isCurveControlStage) {
            return undefined;
        }
        const intersectionPoint = getIntersectionPoint(event);
        if (intersectionPoint === undefined) {
            return undefined;
        }
        const canvasBounds = gl.domElement.getBoundingClientRect();
        return findNearestRoadEndpointSnap(
            network,
            { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY },
            (point) => {
                const projected = new THREE.Vector3(
                    point.x,
                    0,
                    point.z,
                ).project(event.camera);
                return {
                    x:
                        canvasBounds.left +
                        ((projected.x + 1) / 2) * canvasBounds.width,
                    y:
                        canvasBounds.top +
                        ((1 - projected.y) / 2) * canvasBounds.height,
                };
            },
            ROAD_ENDPOINT_SNAP_RADIUS_PX,
            { x: intersectionPoint.x, z: intersectionPoint.z },
        );
    };

    const handleGroundClick = (event: ThreeEvent<PointerEvent>): void => {
        if (
            !shouldHandleGroundClick({
                button: event.nativeEvent.button,
                delta: event.delta,
            })
        ) {
            return;
        }
        event.stopPropagation();
        const intersectionPoint = getIntersectionPoint(event);
        if (intersectionPoint === undefined) {
            return;
        }
        const point = { x: intersectionPoint.x, z: intersectionPoint.z };
        const snapTarget = findSnapTarget(event);
        setSnapTarget(snapTarget);
        const constructionSnapTarget =
            snapTarget?.kind === 'invalid' ? undefined : snapTarget;
        if (activeTool === 'route') {
            handleRouteGroundClick(event, point);
            return;
        }
        if (activeTool === 'traffic') {
            const nodeHit = pickRoadNode(
                network,
                point,
                nodeSelectionTolerance(
                    camera.position.distanceTo(intersectionPoint),
                ),
            );
            selectTrafficJunction(nodeHit?.nodeId);
            return;
        }
        if (activeTool === 'road') {
            if (snapTarget?.kind === 'invalid') {
                return;
            }
            if (previewStart === undefined) {
                beginConstruction(point, constructionSnapTarget);
                return;
            }
            commitConstruction(point, constructionSnapTarget);
            return;
        }
        const hit = pickRoadSegment(
            network,
            point,
            selectionTolerance(camera.position.distanceTo(intersectionPoint)),
        );
        if (activeTool === 'upgrade') {
            if (hit !== undefined) {
                upgradeRoad(hit.segmentId);
            }
            return;
        }
        selectRoad(hit?.segmentId);
    };

    const handleRouteGroundClick = (
        event: ThreeEvent<PointerEvent>,
        point: { readonly x: number; readonly z: number },
    ): void => {
        const intersectionPoint = getIntersectionPoint(event);
        if (intersectionPoint === undefined) {
            return;
        }
        const distance = camera.position.distanceTo(intersectionPoint);
        const segmentHit = pickRoadSegment(
            network,
            point,
            selectionTolerance(distance),
        );
        if (routeInteractionMode === 'close') {
            if (segmentHit !== undefined) {
                setSegmentAvailability(
                    segmentHit.segmentId,
                    useRoadEditorStore
                        .getState()
                        .unavailableSegmentIds.includes(segmentHit.segmentId),
                );
            }
            return;
        }
        const nodeHit = pickRouteNode(
            network,
            point,
            nodeSelectionTolerance(distance),
            selectionTolerance(distance),
        );
        if (nodeHit !== undefined) {
            selectRouteNode(nodeHit.nodeId);
            return;
        }
        if (
            shouldFinishRouteOnGroundClick({
                activeTool,
                routeInteractionMode,
                routeConstructionStatus,
                hasDestination: routeSelection.destinationNodeId !== undefined,
                hasSuccessfulRoute:
                    routeResult?.kind === 'found' &&
                    routeResult.segmentIds.length > 0,
                overRoad: segmentHit !== undefined,
                button: event.nativeEvent.button,
                delta: event.delta,
            })
        ) {
            finishRouteConstruction();
        }
    };

    const handleGroundPointerDown = (event: ThreeEvent<PointerEvent>): void => {
        if (event.nativeEvent.button === 0) {
            leftPointerDragged.current = false;
            leftPointerDownPosition.current = {
                x: event.nativeEvent.clientX,
                y: event.nativeEvent.clientY,
            };
            leftPointerStartedConstruction.current =
                shouldBeginConstructionOnLeftPointerDown({
                    activeTool,
                    constructionStarted: previewStart !== undefined,
                    button: event.nativeEvent.button,
                });
            if (leftPointerStartedConstruction.current) {
                event.stopPropagation();
                const intersectionPoint = getIntersectionPoint(event);
                if (intersectionPoint === undefined) {
                    return;
                }
                const snapTarget = findSnapTarget(event);
                setSnapTarget(snapTarget);
                if (snapTarget?.kind === 'invalid') {
                    return;
                }
                const constructionSnapTarget = snapTarget;
                beginConstruction(
                    { x: intersectionPoint.x, z: intersectionPoint.z },
                    constructionSnapTarget,
                );
            }
        }
    };

    const handleGroundPointerUp = (event: ThreeEvent<PointerEvent>): void => {
        if (event.nativeEvent.button === 0) {
            const dragged = leftPointerDragged.current;
            const startedConstruction = leftPointerStartedConstruction.current;
            leftPointerDragged.current = false;
            leftPointerDownPosition.current = undefined;
            leftPointerStartedConstruction.current = false;
            if (startedConstruction) {
                return;
            }
            if (
                shouldHandleGroundClick({
                    button: event.nativeEvent.button,
                    delta: dragged
                        ? LEFT_CLICK_DRAG_THRESHOLD + 1
                        : event.delta,
                })
            ) {
                handleGroundClick(event);
            }
            return;
        }
    };

    const handleGroundMove = (event: ThreeEvent<PointerEvent>): void => {
        if ((event.nativeEvent.buttons & 1) !== 0) {
            const start = leftPointerDownPosition.current;
            if (start !== undefined) {
                leftPointerDragged.current = hasExceededRightClickDragThreshold(
                    start,
                    {
                        x: event.nativeEvent.clientX,
                        y: event.nativeEvent.clientY,
                    },
                );
            }
        }
        const intersectionPoint = getIntersectionPoint(event);
        if (intersectionPoint === undefined) {
            return;
        }
        const snapTarget = findSnapTarget(event);
        setSnapTarget(snapTarget);
        if (activeTool === 'road' && previewStart !== undefined) {
            if (snapTarget?.kind === 'invalid') {
                return;
            }
            updatePreview(
                { x: intersectionPoint.x, z: intersectionPoint.z },
                snapTarget,
            );
            return;
        }
        if (activeTool === 'route') {
            const worldPoint = {
                x: intersectionPoint.x,
                z: intersectionPoint.z,
            };
            const distance = camera.position.distanceTo(intersectionPoint);
            const nextHover: RouteHoverState =
                routeInteractionMode === 'close'
                    ? {
                          selection: routeSelection,
                          mode: 'close',
                          segmentId: pickRoadSegment(
                              network,
                              worldPoint,
                              selectionTolerance(distance),
                          )?.segmentId,
                      }
                    : {
                          selection: routeSelection,
                          mode: 'select',
                          nodeId: pickRouteNode(
                              network,
                              worldPoint,
                              nodeSelectionTolerance(distance),
                              selectionTolerance(distance),
                          )?.nodeId,
                      };
            setRouteHover((previous) =>
                previous !== undefined &&
                previous.selection === nextHover.selection &&
                previous.mode === nextHover.mode &&
                previous.nodeId === nextHover.nodeId &&
                previous.segmentId === nextHover.segmentId
                    ? previous
                    : nextHover,
            );
            return;
        }
        if (activeTool === 'upgrade') {
            const hit = pickRoadSegment(
                network,
                { x: intersectionPoint.x, z: intersectionPoint.z },
                selectionTolerance(
                    camera.position.distanceTo(intersectionPoint),
                ),
            );
            setUpgradeTarget(hit?.segmentId);
        }
    };

    return (
        <>
            <color attach="background" args={[sceneColors.background]} />
            <ambientLight intensity={0.65} />
            <directionalLight intensity={1.5} position={[8, 14, 6]} />
            <CompiledPavement compiledGeometry={compiledGeometry} />
            <RoadExteriorBorders compiledGeometry={compiledGeometry} />
            {laneGraphResult.status === 'valid' && (
                <LaneDebugOverlay
                    graph={laneGraphResult.graph}
                    unavailableSegmentIds={unavailableSegmentIds}
                    visible={laneDebugVisible}
                />
            )}
            {laneGraphResult.status === 'valid' && (
                <TrafficFlowOverlay
                    graph={laneGraphResult.graph}
                    assignment={trafficFlowAssignment}
                    unavailableSegmentIds={unavailableSegmentIds}
                    visible={trafficFlowVisible}
                />
            )}
            {laneGraphResult.status === 'valid' && (
                <TrafficSignalOverlay
                    graph={laneGraphResult.graph}
                    plan={signalPlans[selectedTrafficJunctionId ?? '']}
                    junctionNodeId={selectedTrafficJunctionId}
                    timeSeconds={trafficInspectionTimeSeconds}
                    visible={trafficSignalsVisible}
                />
            )}
            <RoadLaneMarkings
                network={network}
                compiledGeometry={compiledGeometry}
            />
            <UnavailableRoadHighlights
                network={network}
                segmentIds={unavailableSegmentIds}
            />
            {activeTool === 'route' && (
                <RouteInteractionMarkers
                    network={network}
                    routeSelection={routeSelection}
                    hoverNodeId={routeHoverNodeId}
                    hoverSegmentId={routeHoverSegmentId}
                    routeInteractionMode={routeInteractionMode}
                    onNodeClick={selectRouteNode}
                />
            )}
            <RouteHighlight network={network} route={routeResult} />
            <SelectedRoadHighlight
                network={network}
                segmentId={
                    activeTool === 'upgrade'
                        ? upgradeTargetSegmentId
                        : selectedSegmentId
                }
                color={
                    activeTool === 'upgrade'
                        ? sceneColors.upgrade
                        : sceneColors.selection
                }
            />
            {snapTarget?.kind !== 'invalid' && (
                <PreviewRoad
                    start={previewStart}
                    end={previewEnd}
                    curve={curveDraft}
                    width={network.profiles[sourceProfileId]?.width ?? 0}
                />
            )}
            {snapTarget?.kind !== 'invalid' && (
                <TangentPreviewCue
                    curve={curveDraft}
                    enabled={smoothContinuation}
                />
            )}
            {snapTarget?.kind !== 'invalid' && (
                <AnglePreviewCue assistance={angleAssist} />
            )}
            {activeTool === 'road' &&
                snapToRoadEndpoints &&
                snapTarget !== undefined && (
                    <SnapEndpointMarker
                        position={snapTarget.position}
                        color={
                            snapTarget.kind === 'endpoint'
                                ? sceneColors.preview
                                : snapTarget.kind === 'interior'
                                  ? sceneColors.routeHover
                                  : sceneColors.unavailable
                        }
                    />
                )}
            <mesh
                name="road-editor-ground"
                position={[
                    REGION_01.ground.center.x,
                    0,
                    REGION_01.ground.center.z,
                ]}
                rotation-x={-Math.PI / 2}
                onContextMenu={preventContextMenu}
                onPointerDown={handleGroundPointerDown}
                onPointerUp={handleGroundPointerUp}
                onPointerMove={handleGroundMove}
                onPointerLeave={() => {
                    setSnapTarget(undefined);
                    setRouteHover(undefined);
                }}
            >
                <planeGeometry
                    args={[REGION_01.ground.width, REGION_01.ground.depth]}
                />
                <meshStandardMaterial
                    color={sceneColors.ground}
                    roughness={0.9}
                />
            </mesh>
            <OrbitControls
                ref={controlsRef}
                makeDefault
                enableDamping
                maxDistance={REGION_01.camera.maxDistance}
                maxPolarAngle={REGION_01.camera.maxPolarAngle}
                minDistance={REGION_01.camera.minDistance}
                minPolarAngle={REGION_01.camera.minPolarAngle}
                minAzimuthAngle={-Infinity}
                maxAzimuthAngle={Infinity}
                screenSpacePanning={false}
                mouseButtons={ROAD_EDITOR_MOUSE_BUTTONS}
                target={[
                    REGION_01.camera.target.x,
                    REGION_01.camera.target.y,
                    REGION_01.camera.target.z,
                ]}
            />
        </>
    );
}

interface CompiledPavementProps {
    readonly compiledGeometry?: CompiledRoadGeometry;
}

function CompiledPavement({
    compiledGeometry,
}: CompiledPavementProps): ReactElement | null {
    const geometry = useMemo(
        () =>
            compiledGeometry === undefined ||
            compiledGeometry.triangles.length === 0
                ? undefined
                : createCompiledPavementGeometry(compiledGeometry),
        [compiledGeometry],
    );
    useEffect(() => {
        return () => geometry?.dispose();
    }, [geometry]);
    if (geometry === undefined) {
        return null;
    }
    return (
        <mesh
            geometry={geometry}
            position-y={PAVEMENT_HEIGHT}
            raycast={ignoreRaycast}
        >
            <meshStandardMaterial
                color={sceneColors.pavement}
                roughness={0.82}
            />
        </mesh>
    );
}

interface SelectedRoadHighlightProps {
    readonly network: ReturnType<typeof useRoadEditorStore.getState>['network'];
    readonly segmentId?: string;
    readonly color: string;
}

interface UnavailableRoadHighlightsProps {
    readonly network: ReturnType<typeof useRoadEditorStore.getState>['network'];
    readonly segmentIds: readonly string[];
}

function UnavailableRoadHighlights({
    network,
    segmentIds,
}: UnavailableRoadHighlightsProps): ReactElement {
    return (
        <>
            {segmentIds.map((segmentId) => (
                <CenterlineHighlight
                    key={segmentId}
                    network={network}
                    segmentId={segmentId}
                    color={sceneColors.unavailable}
                    height={UNAVAILABLE_OVERLAY_HEIGHT}
                />
            ))}
        </>
    );
}

interface RouteInteractionMarkersProps {
    readonly network: ReturnType<typeof useRoadEditorStore.getState>['network'];
    readonly routeSelection: RouteNodeSelection;
    readonly hoverNodeId?: string;
    readonly hoverSegmentId?: string;
    readonly routeInteractionMode: RouteInteractionMode;
    readonly onNodeClick: (nodeId: string) => void;
}

interface RouteMarker {
    readonly nodeId: string;
    readonly color: string;
    readonly label: string;
}

function RouteInteractionMarkers({
    network,
    routeSelection,
    hoverNodeId,
    hoverSegmentId,
    routeInteractionMode,
    onNodeClick,
}: RouteInteractionMarkersProps): ReactElement {
    const selectedMarkers: RouteMarker[] = [];
    if (routeSelection.originNodeId !== undefined) {
        selectedMarkers.push({
            nodeId: routeSelection.originNodeId,
            color: sceneColors.routeStart,
            label: 'Route start',
        });
    }
    if (routeSelection.destinationNodeId !== undefined) {
        selectedMarkers.push({
            nodeId: routeSelection.destinationNodeId,
            color: sceneColors.routeEnd,
            label: 'Route destination',
        });
    }
    routeSelection.waypointNodeIds.forEach((nodeId, index) => {
        selectedMarkers.push({
            nodeId,
            color: sceneColors.routeWaypoint,
            label: `Route waypoint ${index + 1}`,
        });
    });

    return (
        <>
            {selectedMarkers.map((marker, index) => (
                <RouteNodeMarker
                    key={`${marker.label}-${marker.nodeId}-${index}`}
                    network={network}
                    nodeId={marker.nodeId}
                    color={marker.color}
                    size={0.24}
                    onNodeClick={onNodeClick}
                />
            ))}
            {routeInteractionMode === 'select' &&
                hoverNodeId !== undefined &&
                !selectedMarkers.some(
                    (marker) => marker.nodeId === hoverNodeId,
                ) && (
                    <RouteNodeMarker
                        network={network}
                        nodeId={hoverNodeId}
                        color={sceneColors.routeHover}
                        size={0.3}
                        onNodeClick={onNodeClick}
                    />
                )}
            {routeInteractionMode === 'close' &&
                hoverSegmentId !== undefined && (
                    <CenterlineHighlight
                        network={network}
                        segmentId={hoverSegmentId}
                        color={sceneColors.routeHover}
                        height={ROUTE_OVERLAY_HEIGHT + 0.01}
                    />
                )}
        </>
    );
}

interface RouteNodeMarkerProps {
    readonly network: ReturnType<typeof useRoadEditorStore.getState>['network'];
    readonly nodeId: string;
    readonly color: string;
    readonly size: number;
    readonly onNodeClick: (nodeId: string) => void;
}

function RouteNodeMarker({
    network,
    nodeId,
    color,
    size,
    onNodeClick,
}: RouteNodeMarkerProps): ReactElement | null {
    const node = network.nodes[nodeId];
    if (node === undefined) {
        return null;
    }
    return (
        <mesh
            name="route-node-marker"
            position={[node.position.x, ROUTE_MARKER_HEIGHT, node.position.z]}
            onPointerDown={stopOverlayPointer}
            onPointerUp={stopOverlayPointer}
            onClick={(event) => {
                event.stopPropagation();
                onNodeClick(nodeId);
            }}
        >
            <sphereGeometry args={[size, 16, 16]} />
            <meshBasicMaterial color={color} />
        </mesh>
    );
}

interface RouteHighlightProps {
    readonly network: ReturnType<typeof useRoadEditorStore.getState>['network'];
    readonly route?: ReturnType<
        typeof useRoadEditorStore.getState
    >['routeResult'];
}

function RouteHighlight({
    network,
    route,
}: RouteHighlightProps): ReactElement | null {
    if (route?.kind !== 'found') {
        return null;
    }
    return <FoundRouteHighlight network={network} route={route} />;
}

interface FoundRouteHighlightProps {
    readonly network: ReturnType<typeof useRoadEditorStore.getState>['network'];
    readonly route: FoundRoute;
}

function FoundRouteHighlight({
    network,
    route,
}: FoundRouteHighlightProps): ReactElement | null {
    const geometry = useMemo(() => {
        const points = createRoutePolyline(
            network,
            route.nodeIds,
            route.segmentIds,
        );
        return createPolylineGeometry(points, ROUTE_OVERLAY_HEIGHT);
    }, [network, route]);
    useEffect(() => () => geometry?.dispose(), [geometry]);
    if (geometry === undefined) {
        return null;
    }
    return (
        <lineSegments geometry={geometry} raycast={ignoreRaycast}>
            <lineBasicMaterial color={sceneColors.route} linewidth={4} />
        </lineSegments>
    );
}

interface CenterlineHighlightProps {
    readonly network: ReturnType<typeof useRoadEditorStore.getState>['network'];
    readonly segmentId: string;
    readonly color: string;
    readonly height: number;
}

function CenterlineHighlight({
    network,
    segmentId,
    color,
    height,
}: CenterlineHighlightProps): ReactElement | null {
    const geometry = useMemo(() => {
        const points = createSourceSegmentPolyline(network, segmentId);
        return createPolylineGeometry(points, height);
    }, [height, network, segmentId]);
    useEffect(() => () => geometry?.dispose(), [geometry]);
    if (geometry === undefined) {
        return null;
    }
    return (
        <lineSegments geometry={geometry} raycast={ignoreRaycast}>
            <lineBasicMaterial color={color} linewidth={2} />
        </lineSegments>
    );
}

function stopOverlayPointer(event: ThreeEvent<PointerEvent>): void {
    event.stopPropagation();
}

function createPolylineGeometry(
    points: readonly { readonly x: number; readonly z: number }[],
    height: number,
): THREE.BufferGeometry | undefined {
    if (points.length < 2) {
        return undefined;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
            points.slice(1).flatMap((point, index) => {
                const previous = points[index]!;
                return [
                    previous.x,
                    height,
                    previous.z,
                    point.x,
                    height,
                    point.z,
                ];
            }),
            3,
        ),
    );
    return geometry;
}

function SelectedRoadHighlight({
    network,
    segmentId,
    color,
}: SelectedRoadHighlightProps): ReactElement | null {
    const segment =
        segmentId === undefined ? undefined : network.segments[segmentId];
    const start =
        segment === undefined ? undefined : network.nodes[segment.startNodeId];
    const end =
        segment === undefined ? undefined : network.nodes[segment.endNodeId];
    const geometry = useMemo(() => {
        if (start === undefined || end === undefined) {
            return undefined;
        }
        const points =
            segment?.geometry?.kind === 'cubic-bezier'
                ? flattenCubicBezier(
                      {
                          start: start.position,
                          startControl: segment.geometry.startControl,
                          endControl: segment.geometry.endControl,
                          end: end.position,
                      },
                      {
                          flatteningError: 0.02,
                          maxSubdivisionDepth: 10,
                      },
                  ).map(({ position }) => position)
                : [start.position, end.position];
        return createPolylineGeometry(points, 0.09);
    }, [end, segment, start]);
    useEffect(() => {
        return () => geometry?.dispose();
    }, [geometry]);
    if (geometry === undefined) {
        return null;
    }
    return (
        <lineSegments geometry={geometry} raycast={ignoreRaycast}>
            <lineBasicMaterial color={color} linewidth={3} />
        </lineSegments>
    );
}

interface PreviewRoadProps {
    readonly start?: { readonly x: number; readonly z: number };
    readonly end?: { readonly x: number; readonly z: number };
    readonly curve?: CubicBezierCurve;
    readonly width: number;
}

function PreviewRoad({
    start,
    end,
    curve,
    width,
}: PreviewRoadProps): ReactElement | null {
    if (curve !== undefined && width > 0) {
        return <CurvePreviewRoad curve={curve} width={width} />;
    }
    if (start === undefined || end === undefined) {
        return null;
    }
    const directionX = end.x - start.x;
    const directionZ = end.z - start.z;
    const length = Math.hypot(directionX, directionZ);
    if (length < 0.01 || width <= 0) {
        return null;
    }
    return (
        <mesh
            position={[
                (start.x + end.x) / 2,
                ROAD_PREVIEW_HEIGHT,
                (start.z + end.z) / 2,
            ]}
            rotation-y={-Math.atan2(directionZ, directionX)}
            raycast={ignoreRaycast}
        >
            <boxGeometry args={[length, 0.035, width]} />
            <meshStandardMaterial
                color={sceneColors.preview}
                emissive={sceneColors.preview}
                emissiveIntensity={0.35}
                roughness={0.62}
                transparent
                opacity={0.72}
            />
        </mesh>
    );
}

function SnapEndpointMarker({
    position,
    color,
}: {
    readonly position: { readonly x: number; readonly z: number };
    readonly color: string;
}): ReactElement {
    return (
        <mesh
            name="road-editor-snap-target"
            position={[position.x, ROAD_PREVIEW_HEIGHT + 0.08, position.z]}
            raycast={ignoreRaycast}
        >
            <sphereGeometry args={[0.18, 12, 12]} />
            <meshBasicMaterial color={color} />
        </mesh>
    );
}

function CurvePreviewRoad({
    curve,
    width,
}: {
    readonly curve: CubicBezierCurve;
    readonly width: number;
}): ReactElement | null {
    const geometry = useMemo(
        () => createCurveRoadPreviewGeometry(curve, width),
        [curve, width],
    );
    useEffect(() => () => geometry.dispose(), [geometry]);
    return (
        <mesh
            geometry={geometry}
            position-y={ROAD_PREVIEW_HEIGHT}
            raycast={ignoreRaycast}
        >
            <meshStandardMaterial
                color={sceneColors.preview}
                emissive={sceneColors.preview}
                emissiveIntensity={0.35}
                roughness={0.62}
                transparent
                opacity={0.72}
            />
        </mesh>
    );
}

function TangentPreviewCue({
    curve,
    enabled,
}: {
    readonly curve?: CubicBezierCurve;
    readonly enabled: boolean;
}): ReactElement | null {
    const geometry = useMemo(() => {
        if (!enabled || curve === undefined) {
            return undefined;
        }
        const startTangent = evaluateCubicBezierTangent(curve, 0);
        const endTangent = evaluateCubicBezierTangent(curve, 1);
        if (startTangent === undefined || endTangent === undefined) {
            return undefined;
        }
        const handleLength = 1.2;
        const positions = [
            curve.start.x,
            0,
            curve.start.z,
            curve.start.x + startTangent.x * handleLength,
            0,
            curve.start.z + startTangent.z * handleLength,
            curve.end.x,
            0,
            curve.end.z,
            curve.end.x - endTangent.x * handleLength,
            0,
            curve.end.z - endTangent.z * handleLength,
        ];
        const value = new THREE.BufferGeometry();
        value.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(positions, 3),
        );
        return value;
    }, [curve, enabled]);

    useEffect(() => () => geometry?.dispose(), [geometry]);

    if (geometry === undefined) {
        return null;
    }
    return (
        <lineSegments
            geometry={geometry}
            position-y={ROAD_PREVIEW_HEIGHT + 0.04}
            raycast={ignoreRaycast}
        >
            <lineBasicMaterial color={sceneColors.routeHover} />
        </lineSegments>
    );
}

function AnglePreviewCue({
    assistance,
}: {
    readonly assistance?: RoadAngleAssistance;
}): ReactElement | null {
    const geometry = useMemo(() => {
        if (assistance === undefined) {
            return undefined;
        }
        return createAnglePreviewGeometry(assistance);
    }, [assistance]);

    useEffect(() => () => geometry?.dispose(), [geometry]);

    if (geometry === undefined || assistance === undefined) {
        return null;
    }
    return (
        <>
            <lineSegments
                name="road-editor-angle-assist"
                geometry={geometry}
                position-y={ROAD_PREVIEW_HEIGHT + 0.05}
                raycast={ignoreRaycast}
            >
                <lineBasicMaterial color={sceneColors.routeHover} />
            </lineSegments>
            <AngleAssistPoint
                name="road-editor-angle-assist-anchor"
                position={assistance.anchor}
            />
            <AngleAssistPoint
                name="road-editor-angle-assist-target"
                position={assistance.position}
            />
        </>
    );
}

function AngleAssistPoint({
    name,
    position,
}: {
    readonly name: string;
    readonly position: { readonly x: number; readonly z: number };
}): ReactElement {
    return (
        <mesh
            name={name}
            position={[position.x, ROAD_PREVIEW_HEIGHT + 0.05, position.z]}
            raycast={ignoreRaycast}
        >
            <sphereGeometry args={[0.1, 10, 10]} />
            <meshBasicMaterial color={sceneColors.routeHover} />
        </mesh>
    );
}

function createAnglePreviewGeometry(
    assistance: RoadAngleAssistance,
): THREE.BufferGeometry {
    const positions: number[] = [];
    const tangentLength = 1.2;
    appendLine(
        positions,
        assistance.anchor,
        addDirection(assistance.anchor, assistance.tangent, tangentLength),
    );
    if (!samePoint(assistance.anchor, assistance.pivot)) {
        appendLine(positions, assistance.anchor, assistance.pivot);
    }
    appendLine(positions, assistance.pivot, assistance.pointer);
    appendLine(
        positions,
        assistance.pivot,
        addDirection(
            assistance.pivot,
            assistance.currentTangent,
            tangentLength,
        ),
    );
    appendLine(positions, assistance.pivot, assistance.position);

    const currentAngle = Math.atan2(
        assistance.currentTangent.z,
        assistance.currentTangent.x,
    );
    const angleDelta = shortestAngleDelta(currentAngle, assistance.angle);
    const radius = Math.min(
        1.2,
        Math.max(
            0.45,
            distanceBetween(assistance.pivot, assistance.position) * 0.25,
        ),
    );
    const arcPoints = 8;
    for (let index = 1; index <= arcPoints; index += 1) {
        const previousAngle =
            currentAngle + (angleDelta * (index - 1)) / arcPoints;
        const nextAngle = currentAngle + (angleDelta * index) / arcPoints;
        appendLine(
            positions,
            addDirection(
                assistance.pivot,
                directionFromAngle(previousAngle),
                radius,
            ),
            addDirection(
                assistance.pivot,
                directionFromAngle(nextAngle),
                radius,
            ),
        );
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3),
    );
    return geometry;
}

function appendLine(
    positions: number[],
    start: { readonly x: number; readonly z: number },
    end: { readonly x: number; readonly z: number },
): void {
    positions.push(start.x, 0, start.z, end.x, 0, end.z);
}

function addDirection(
    origin: { readonly x: number; readonly z: number },
    direction: { readonly x: number; readonly z: number },
    length: number,
): { readonly x: number; readonly z: number } {
    return {
        x: origin.x + direction.x * length,
        z: origin.z + direction.z * length,
    };
}

function directionFromAngle(angle: number): {
    readonly x: number;
    readonly z: number;
} {
    return { x: Math.cos(angle), z: Math.sin(angle) };
}

function shortestAngleDelta(first: number, second: number): number {
    const difference = (second - first) % (2 * Math.PI);
    return difference > Math.PI
        ? difference - 2 * Math.PI
        : difference < -Math.PI
          ? difference + 2 * Math.PI
          : difference;
}

function distanceBetween(
    first: { readonly x: number; readonly z: number },
    second: { readonly x: number; readonly z: number },
): number {
    return Math.hypot(first.x - second.x, first.z - second.z);
}

function samePoint(
    first: { readonly x: number; readonly z: number },
    second: { readonly x: number; readonly z: number },
): boolean {
    return distanceBetween(first, second) <= 1e-6;
}

function ignoreRaycast(
    raycaster: THREE.Raycaster,
    intersects: THREE.Intersection[],
): void {
    void raycaster;
    void intersects;
    return undefined;
}

export function CityScene(): ReactElement {
    return (
        <Canvas
            camera={{
                far: 100,
                fov: 45,
                near: 0.1,
                position: [
                    REGION_01.camera.position.x,
                    REGION_01.camera.position.y,
                    REGION_01.camera.position.z,
                ],
            }}
            tabIndex={-1}
            onContextMenu={preventContextMenu}
        >
            <SceneContent />
        </Canvas>
    );
}
