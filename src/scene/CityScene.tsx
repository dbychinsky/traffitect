import { OrbitControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { useEffect, type ReactElement } from 'react';
import { RoadEditorInput } from '#/scene/roads/RoadEditorInput';
import { RoadNetwork } from '#/scene/roads/RoadNetwork';
import { sceneColors } from '#/shared/theme/colors';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useViewStore } from '#/state/viewStore';

function SceneContent(): ReactElement {
    const isRoadToolActive = useRoadEditorStore((state) => state.isRoadToolActive);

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
            <RoadNetwork />
            <RoadEditorInput />
            <OrbitControls
                enabled={!isRoadToolActive}
                makeDefault
                enableDamping
                maxDistance={35}
                maxPolarAngle={Math.PI / 2 - 0.05}
                minDistance={4}
            />
        </>
    );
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
