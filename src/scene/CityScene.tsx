import { OrbitControls } from '@react-three/drei';
import { Canvas, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, type ReactElement } from 'react';
import * as THREE from 'three';
import { sceneColors } from '#/shared/theme/colors';
import {
    PAVEMENT_HEIGHT,
    createCompiledPavementGeometry,
} from '#/scene/compiledPavementGeometry';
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
    const beginConstruction = useRoadEditorStore(
        (state) => state.beginConstruction,
    );
    const updatePreview = useRoadEditorStore((state) => state.updatePreview);
    const commitConstruction = useRoadEditorStore(
        (state) => state.commitConstruction,
    );
    const activeTool = useRoadEditorStore((state) => state.activeTool);

    useEffect(() => {
        useViewStore.getState().markSceneReady();
    }, []);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent): void => {
            if (event.key === 'Escape') {
                useRoadEditorStore.getState().cancelConstruction();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    const handleGroundClick = (event: ThreeEvent<MouseEvent>): void => {
        if (
            activeTool !== 'road' ||
            event.nativeEvent.button !== 0 ||
            event.delta > 4
        ) {
            return;
        }
        event.stopPropagation();
        const point = { x: event.point.x, z: event.point.z };
        if (previewStart === undefined) {
            beginConstruction(point);
            return;
        }
        commitConstruction(point);
    };

    const handleGroundMove = (event: ThreeEvent<PointerEvent>): void => {
        if (activeTool === 'road' && previewStart !== undefined) {
            updatePreview({ x: event.point.x, z: event.point.z });
        }
    };

    return (
        <>
            <color attach="background" args={[sceneColors.background]} />
            <ambientLight intensity={0.65} />
            <directionalLight intensity={1.5} position={[8, 14, 6]} />
            <CompiledPavement compiledGeometry={compiledGeometry} />
            <PreviewRoad start={previewStart} end={previewEnd} />
            <mesh
                rotation-x={-Math.PI / 2}
                onClick={handleGroundClick}
                onPointerMove={handleGroundMove}
            >
                <planeGeometry args={[40, 40]} />
                <meshStandardMaterial
                    color={sceneColors.ground}
                    roughness={0.9}
                />
            </mesh>
            <OrbitControls
                makeDefault
                enableDamping
                maxDistance={35}
                maxPolarAngle={Math.PI / 2 - 0.05}
                minDistance={4}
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
            compiledGeometry === undefined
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

interface PreviewRoadProps {
    readonly start?: { readonly x: number; readonly z: number };
    readonly end?: { readonly x: number; readonly z: number };
}

function PreviewRoad({ start, end }: PreviewRoadProps): ReactElement | null {
    if (start === undefined || end === undefined) {
        return null;
    }
    const directionX = end.x - start.x;
    const directionZ = end.z - start.z;
    const length = Math.hypot(directionX, directionZ);
    if (length < 0.01) {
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
            <boxGeometry args={[length, 0.035, 2]} />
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
            camera={{ far: 100, fov: 45, near: 0.1, position: [12, 10, 12] }}
        >
            <SceneContent />
        </Canvas>
    );
}
