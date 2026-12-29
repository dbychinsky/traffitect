import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, type ReactElement } from 'react';
import { NoToneMapping, PCFShadowMap, Vector3 } from 'three';
import { BuildAreaBoundary } from '#/scene/BuildAreaBoundary';
import { GroundSurface } from '#/scene/GroundSurface';
import { SceneErrorBoundary } from '#/scene/SceneErrorBoundary';
import { SceneLighting } from '#/scene/SceneLighting';
import { MapCameraControls } from '#/scene/camera/MapCameraControls';
import { LaneOverlay } from '#/scene/lanes/LaneOverlay';
import { RoadServiceDepots } from '#/scene/roadService/RoadServiceDepots';
import { RoadEditorInput } from '#/scene/roads/RoadEditorInput';
import { RoadNetwork } from '#/scene/roads/RoadNetwork';
import { SceneryObjects } from '#/scene/scenery/SceneryObjects';
import { RouteOverlay } from '#/scene/routing/RouteOverlay';
import { VehicleSystem } from '#/scene/vehicles/VehicleSystem';
import {
    CAMERA_FAR_CLIP,
    CAMERA_FIELD_OF_VIEW,
    CAMERA_INITIAL_POSITION,
    CAMERA_NEAR_CLIP,
} from '#/scene/camera/cameraConstants';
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
    const scenery = useRoadEditorStore((state) => state.scenery);

    useEffect(() => {
        useViewStore.getState().markSceneReady();
    }, []);

    return (
        <>
            <color attach="background" args={[sceneColors.ground]} />
            <SceneLighting />
            <GroundSurface />
            <BuildAreaBoundary />
            <SceneErrorBoundary label="Road network" resetKey={network}>
                <RoadNetwork
                    isTrafficLocationsVisible={isTrafficLocationsVisible}
                />
            </SceneErrorBoundary>
            <SceneErrorBoundary label="Scenery" resetKey={scenery}>
                <SceneryObjects />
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

/** Without tone mapping, a sunlit surface shows its exact colour token. */
const RENDERER_OPTIONS = { toneMapping: NoToneMapping } as const;
const SHADOW_OPTIONS = { type: PCFShadowMap } as const;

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
                near: CAMERA_NEAR_CLIP,
                position: CAMERA_INITIAL_POSITION,
            }}
            gl={RENDERER_OPTIONS}
            shadows={SHADOW_OPTIONS}
        >
            <SceneContent
                isLaneOverlayVisible={isLaneOverlayVisible}
                isTrafficLocationsVisible={isTrafficLocationsVisible}
            />
        </Canvas>
    );
}
