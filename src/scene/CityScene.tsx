import { Canvas } from '@react-three/fiber';
import { useEffect, type ReactElement } from 'react';
import { MapCameraControls } from '#/scene/camera/MapCameraControls';
import { RoadEditorInput } from '#/scene/roads/RoadEditorInput';
import { RoadNetwork } from '#/scene/roads/RoadNetwork';
import { sceneColors } from '#/shared/theme/colors';
import { useViewStore } from '#/state/viewStore';

interface SceneContentProps {
    readonly useVariableCorners: boolean;
}

function SceneContent({ useVariableCorners }: SceneContentProps): ReactElement {
    useEffect(() => {
        useViewStore.getState().markSceneReady();
    }, []);

    return (
        <>
            <color attach="background" args={[sceneColors.background]} />
            <ambientLight intensity={0.65} />
            <directionalLight intensity={1.5} position={[8, 14, 6]} />
            <mesh rotation-x={-Math.PI / 2}>
                <planeGeometry args={[40, 40]} />
                <meshStandardMaterial
                    color={sceneColors.ground}
                    roughness={0.9}
                />
            </mesh>
            <RoadNetwork useVariableCorners={useVariableCorners} />
            <RoadEditorInput useVariableCorners={useVariableCorners} />
            <MapCameraControls />
        </>
    );
}

interface CitySceneProps {
    readonly useVariableCorners?: boolean;
}

export function CityScene({
    useVariableCorners = false,
}: CitySceneProps): ReactElement {
    return (
        <Canvas
            camera={{ far: 100, fov: 45, near: 0.1, position: [12, 10, 12] }}
        >
            <SceneContent useVariableCorners={useVariableCorners} />
        </Canvas>
    );
}
