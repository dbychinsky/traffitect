import { Canvas } from '@react-three/fiber';
import { useEffect, type ReactElement } from 'react';
import { MapCameraControls } from '#/scene/camera/MapCameraControls';
import { RoadEditorInput } from '#/scene/roads/RoadEditorInput';
import { RoadNetwork } from '#/scene/roads/RoadNetwork';
import {
    CAMERA_FAR_CLIP,
    CAMERA_FIELD_OF_VIEW,
    CAMERA_INITIAL_POSITION,
} from '#/scene/camera/cameraConstants';
import { SCENE_VISUAL_SURFACE_SIZE } from '#/scene/sceneConstants';
import { sceneColors } from '#/shared/theme/colors';
import { useViewStore } from '#/state/viewStore';

function SceneContent(): ReactElement {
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
            <RoadNetwork />
            <RoadEditorInput />
            <MapCameraControls />
        </>
    );
}

export function CityScene(): ReactElement {
    return (
        <Canvas
            camera={{
                far: CAMERA_FAR_CLIP,
                fov: CAMERA_FIELD_OF_VIEW,
                near: 0.1,
                position: CAMERA_INITIAL_POSITION,
            }}
        >
            <SceneContent />
        </Canvas>
    );
}
