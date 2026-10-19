import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactElement } from 'react';
import * as THREE from 'three';
import { registerRoadEditorKeyboardShortcuts } from '#/editor/roadEditorKeyboard';
import { pickRoadSegment, selectionTolerance } from '#/editor/roadSelection';
import { REGION_01 } from '#/region/regionDefinition';
import { sceneColors } from '#/shared/theme/colors';
import {
    PAVEMENT_HEIGHT,
    createCompiledPavementGeometry,
} from '#/scene/compiledPavementGeometry';
import { RegionSceneryLayer } from '#/scene/RegionSceneryLayer';
import { RoadLaneMarkings } from '#/scene/RoadLaneMarkings';
import { ROAD_EDITOR_MOUSE_BUTTONS } from '#/scene/roadEditorCameraControls';
import {
    hasExceededRightClickDragThreshold,
    isRightPointerPressed,
    preventContextMenu,
    LEFT_CLICK_DRAG_THRESHOLD,
    shouldBeginConstructionOnLeftPointerDown,
    shouldHandleGroundClick,
    type PointerScreenPosition,
    RIGHT_MOUSE_BUTTON,
    shouldCancelConstructionOnRightClick,
} from '#/scene/roadEditorPointerInput';
import type { CompiledRoadGeometry } from '#/geometry/roadGeometryTypes';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useViewStore } from '#/state/viewStore';

const ROAD_PREVIEW_HEIGHT = 0.12;

function SceneContent(): ReactElement {
    const compiledGeometry = useRoadEditorStore(
        (state) => state.compiledGeometry,
    );
    const previewStart = useRoadEditorStore(
        (state) => state.constructionStart?.position,
    );
    const previewEnd = useRoadEditorStore((state) => state.previewEnd);
    const sourceProfileId = useRoadEditorStore(
        (state) => state.sourceProfileId,
    );
    const beginConstruction = useRoadEditorStore(
        (state) => state.beginConstruction,
    );
    const updatePreview = useRoadEditorStore((state) => state.updatePreview);
    const commitConstruction = useRoadEditorStore(
        (state) => state.commitConstruction,
    );
    const activeTool = useRoadEditorStore((state) => state.activeTool);
    const network = useRoadEditorStore((state) => state.network);
    const selectedSegmentId = useRoadEditorStore(
        (state) => state.selectedSegmentId,
    );
    const upgradeTargetSegmentId = useRoadEditorStore(
        (state) => state.upgradeTargetSegmentId,
    );
    const selectRoad = useRoadEditorStore((state) => state.selectRoad);
    const upgradeRoad = useRoadEditorStore((state) => state.upgradeRoad);
    const setUpgradeTarget = useRoadEditorStore(
        (state) => state.setUpgradeTarget,
    );
    const initializeRegion = useRoadEditorStore(
        (state) => state.initializeRegion,
    );
    const cancelConstruction = useRoadEditorStore(
        (state) => state.cancelConstruction,
    );
    const undo = useRoadEditorStore((state) => state.undo);
    const redo = useRoadEditorStore((state) => state.redo);
    const handleEscape = useRoadEditorStore((state) => state.handleEscape);
    const { camera } = useThree();
    const leftPointerDragged = useRef(false);
    const leftPointerStartedConstruction = useRef(false);
    const leftPointerDownPosition = useRef<PointerScreenPosition | undefined>(
        undefined,
    );
    const rightPointerDragged = useRef(false);
    const rightPointerDownPosition = useRef<PointerScreenPosition | undefined>(
        undefined,
    );

    useEffect(() => {
        initializeRegion(REGION_01);
        useViewStore.getState().markSceneReady();
    }, [initializeRegion]);

    useEffect(() => {
        return registerRoadEditorKeyboardShortcuts(window, {
            handleEscape,
            redo,
            undo,
        });
    }, [handleEscape, redo, undo]);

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
        const point = { x: event.point.x, z: event.point.z };
        if (activeTool === 'road') {
            if (previewStart === undefined) {
                beginConstruction(point);
                return;
            }
            commitConstruction(point);
            return;
        }
        const hit = pickRoadSegment(
            network,
            point,
            selectionTolerance(camera.position.distanceTo(event.point)),
        );
        if (activeTool === 'upgrade') {
            if (hit !== undefined) {
                upgradeRoad(hit.segmentId);
            }
            return;
        }
        selectRoad(hit?.segmentId);
    };

    const handleGroundContextMenu = (event: ThreeEvent<MouseEvent>): void => {
        event.stopPropagation();
        event.nativeEvent.preventDefault();
        const shouldCancel = shouldCancelConstructionOnRightClick({
            activeTool,
            constructionStarted: previewStart !== undefined,
            button: event.nativeEvent.button,
            delta: event.delta,
            dragged: rightPointerDragged.current,
        });
        rightPointerDragged.current = false;
        rightPointerDownPosition.current = undefined;
        if (shouldCancel) {
            cancelConstruction();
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
                beginConstruction({ x: event.point.x, z: event.point.z });
            }
        }
        if (event.nativeEvent.button === RIGHT_MOUSE_BUTTON) {
            rightPointerDragged.current = false;
            rightPointerDownPosition.current = {
                x: event.nativeEvent.clientX,
                y: event.nativeEvent.clientY,
            };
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
        if (event.nativeEvent.button !== RIGHT_MOUSE_BUTTON) {
            return;
        }
        const shouldCancel = shouldCancelConstructionOnRightClick({
            activeTool,
            constructionStarted: previewStart !== undefined,
            button: event.nativeEvent.button,
            delta: event.delta,
            dragged: rightPointerDragged.current,
        });
        rightPointerDragged.current = false;
        rightPointerDownPosition.current = undefined;
        if (shouldCancel) {
            cancelConstruction();
        }
    };

    const handleGroundMove = (event: ThreeEvent<PointerEvent>): void => {
        if (isRightPointerPressed(event.nativeEvent.buttons)) {
            const start = rightPointerDownPosition.current;
            if (start !== undefined) {
                rightPointerDragged.current =
                    hasExceededRightClickDragThreshold(start, {
                        x: event.nativeEvent.clientX,
                        y: event.nativeEvent.clientY,
                    });
            }
            return;
        }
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
        if (activeTool === 'road' && previewStart !== undefined) {
            updatePreview({ x: event.point.x, z: event.point.z });
            return;
        }
        if (activeTool === 'upgrade') {
            const hit = pickRoadSegment(
                network,
                { x: event.point.x, z: event.point.z },
                selectionTolerance(camera.position.distanceTo(event.point)),
            );
            setUpgradeTarget(hit?.segmentId);
        }
    };

    return (
        <>
            <color attach="background" args={[sceneColors.background]} />
            <ambientLight intensity={0.65} />
            <directionalLight intensity={1.5} position={[8, 14, 6]} />
            <RegionSceneryLayer />
            <CompiledPavement compiledGeometry={compiledGeometry} />
            <RoadLaneMarkings
                network={network}
                compiledGeometry={compiledGeometry}
            />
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
            <PreviewRoad
                start={previewStart}
                end={previewEnd}
                width={network.profiles[sourceProfileId]?.width ?? 0}
            />
            <mesh
                position={[
                    REGION_01.ground.center.x,
                    0,
                    REGION_01.ground.center.z,
                ]}
                rotation-x={-Math.PI / 2}
                onContextMenu={handleGroundContextMenu}
                onPointerDown={handleGroundPointerDown}
                onPointerUp={handleGroundPointerUp}
                onPointerMove={handleGroundMove}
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
        const value = new THREE.BufferGeometry();
        value.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(
                [
                    start.position.x,
                    0.09,
                    start.position.z,
                    end.position.x,
                    0.09,
                    end.position.z,
                ],
                3,
            ),
        );
        return value;
    }, [end, start]);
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
    readonly width: number;
}

function PreviewRoad({
    start,
    end,
    width,
}: PreviewRoadProps): ReactElement | null {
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
            onContextMenu={preventContextMenu}
        >
            <SceneContent />
        </Canvas>
    );
}
