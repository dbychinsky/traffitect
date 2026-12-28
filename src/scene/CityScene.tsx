import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, type ReactElement } from 'react';
import { Vector3 } from 'three';
import { BuildAreaBoundary } from '#/scene/BuildAreaBoundary';
import { SceneErrorBoundary } from '#/scene/SceneErrorBoundary';
import { MapCameraControls } from '#/scene/camera/MapCameraControls';
import { LaneOverlay } from '#/scene/lanes/LaneOverlay';
import { RoadServiceDepots } from '#/scene/roadService/RoadServiceDepots';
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
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { useViewStore } from '#/state/viewStore';
import { TouchConstructionInput } from '#/scene/input/TouchConstructionInput';
import { setDevRoadPointProjector } from '#/state/devNetworkExport';
import styles from './CityScene.module.css';

interface SceneContentProps {
    readonly isLaneOverlayVisible: boolean;
    readonly isTrafficLocationsVisible: boolean;
}

function SceneContent({
    isLaneOverlayVisible,
    isTrafficLocationsVisible,
}: SceneContentProps): ReactElement {
    const depots = useRoadEditorStore((state) => state.depots);
    const network = useRoadEditorStore((state) => state.network);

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
            <SceneErrorBoundary label="Road network" resetKey={network}>
                <RoadNetwork
                    isTrafficLocationsVisible={isTrafficLocationsVisible}
                />
            </SceneErrorBoundary>
            <SceneErrorBoundary label="Road service" resetKey={depots}>
                <RoadServiceDepots />
            </SceneErrorBoundary>
            <SceneErrorBoundary label="Vehicle traffic" resetKey={network}>
                <RouteOverlay />
                <VehicleSystem />
            </SceneErrorBoundary>
            {import.meta.env.DEV ? <SceneDevDiagnostics /> : null}
            {import.meta.env.DEV && isLaneOverlayVisible ? (
                <LaneOverlay />
            ) : null}
            <RoadEditorInput />
            <MapCameraControls />
            <TouchConstructionInput />
        </>
    );
}

function SceneDevDiagnostics(): null {
    const camera = useThree((state) => state.camera);
    const canvas = useThree((state) => state.gl.domElement);

    useEffect(() => {
        setDevRoadPointProjector((point) => {
            camera.updateWorldMatrix(true, false);
            camera.updateProjectionMatrix();

            const projectedPoint = new Vector3(point.x, 0.01, point.z).project(
                camera,
            );
            const bounds = canvas.getBoundingClientRect();

            if (
                projectedPoint.z < -1 ||
                projectedPoint.z > 1 ||
                bounds.width === 0 ||
                bounds.height === 0
            ) {
                return null;
            }

            return {
                x: bounds.left + ((projectedPoint.x + 1) * bounds.width) / 2,
                y: bounds.top + ((1 - projectedPoint.y) * bounds.height) / 2,
            };
        });

        return () => setDevRoadPointProjector(null);
    }, [camera, canvas]);

    return null;
}

interface CitySceneProps {
    readonly isLaneOverlayVisible: boolean;
    readonly isTrafficLocationsVisible: boolean;
}

/**
 * Renders the 3D city scene in a canvas.
 */
export function CityScene({
    isLaneOverlayVisible,
    isTrafficLocationsVisible,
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
            <SceneContent
                isLaneOverlayVisible={isLaneOverlayVisible}
                isTrafficLocationsVisible={isTrafficLocationsVisible}
            />
        </Canvas>
    );
}
