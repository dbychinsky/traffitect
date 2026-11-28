import { Canvas } from '@react-three/fiber';
import { useEffect, type ReactElement } from 'react';
import { BuildAreaBoundary } from '#/scene/BuildAreaBoundary';
import { MapCameraControls } from '#/scene/camera/MapCameraControls';
import { LaneOverlay } from '#/scene/lanes/LaneOverlay';
import { RoadEditorInput } from '#/scene/roads/RoadEditorInput';
import { RoadNetwork } from '#/scene/roads/RoadNetwork';
import { RouteOverlay } from '#/scene/routing/RouteOverlay';
import { VehicleSystem } from '#/scene/vehicles/VehicleSystem';
import {
    CAMERA_FAR_CLIP,
    CAMERA_FIELD_OF_VIEW,
    CAMERA_INITIAL_POSITION,
} from '#/scene/camera/cameraConstants';
import { SCENE_VISUAL_SURFACE_SIZE } from '#/scene/sceneConstants';
import { sceneColors } from '#/shared/theme/colors';
import { useViewStore } from '#/state/viewStore';
import { TouchConstructionInput } from '#/scene/input/TouchConstructionInput';
import styles from './CityScene.module.css';

interface SceneContentProps {
    readonly isLaneOverlayVisible: boolean;
}

function SceneContent({
    isLaneOverlayVisible,
}: SceneContentProps): ReactElement {
    useEffect(() => {
        useViewStore.getState().markSceneReady();
    }, []);

    return (
        <>
            <color attach="background" args={[sceneColors.ground]} />
            <ambientLight intensity={0.65} />
            <directionalLight intensity={1.5} position={[8, 14, 6]} />
            <mesh rotation-x={-Math.PI / 2}>
                <planeGeometry
                    args={[
                        SCENE_VISUAL_SURFACE_SIZE,
                        SCENE_VISUAL_SURFACE_SIZE,
                    ]}
                />
                <meshBasicMaterial color={sceneColors.ground} />
            </mesh>
            <BuildAreaBoundary />
            <RoadNetwork />
            <RouteOverlay />
            <VehicleSystem />
            {import.meta.env.DEV && isLaneOverlayVisible ? (
                <LaneOverlay />
            ) : null}
            <RoadEditorInput />
            <TouchConstructionInput />
            <MapCameraControls />
        </>
    );
}

interface CitySceneProps {
    readonly isLaneOverlayVisible: boolean;
}

/**
 * Renders the 3D city scene in a canvas.
 */
export function CityScene({
    isLaneOverlayVisible,
}: CitySceneProps): ReactElement {
    return (
        <Canvas
            className={styles.canvas}
            camera={{
                far: CAMERA_FAR_CLIP,
                fov: CAMERA_FIELD_OF_VIEW,
                near: 0.1,
                position: CAMERA_INITIAL_POSITION,
            }}
        >
            <SceneContent isLaneOverlayVisible={isLaneOverlayVisible} />
        </Canvas>
    );
}
