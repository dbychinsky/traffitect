import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef, type ReactElement } from 'react';
import { Object3D, Vector3, type DirectionalLight } from 'three';
import {
    getShadowMapSize,
    getShadowView,
    SHADOW_CAMERA_DEPTH,
    SUN_DIRECTION,
    type ShadowView,
} from '#/scene/shadowView';
import { sceneLook } from '#/scene/look/sceneLook';

const { shadowRadius, sky, sun } = sceneLook;
/** Offset of a shadow for each texel of its blur. */
const SHADOW_BIAS_SHARE: number = 0.6;
const DESKTOP_SHADOW_MAP_SIZE: number = 2048;
const MOBILE_SHADOW_MAP_SIZE: number = 1024;

/**
 * Lights the scene with a warm sun and a soft sky.
 *
 * The shadow area follows the camera, so a single small shadow map stays sharp
 * near the ground and still covers a distant view. Its resolution falls when the
 * whole map is visible.
 */
export function SceneLighting(): ReactElement {
    const camera = useThree((state) => state.camera);
    const sunRef = useRef<DirectionalLight>(null);
    const target: Object3D = useMemo(() => new Object3D(), []);
    const forward: Vector3 = useMemo(() => new Vector3(), []);
    const maximumMapSize: number = useMemo(
        () =>
            window.matchMedia('(pointer: coarse)').matches
                ? MOBILE_SHADOW_MAP_SIZE
                : DESKTOP_SHADOW_MAP_SIZE,
        [],
    );

    useFrame(() => {
        const light: DirectionalLight | null = sunRef.current;
        if (light === null) return;

        const view: ShadowView = getShadowView(
            camera.position,
            camera.getWorldDirection(forward),
            maximumMapSize,
        );
        const { shadow } = light;
        const mapSize: number = getShadowMapSize(
            view,
            maximumMapSize,
            shadow.mapSize.width < maximumMapSize,
        );
        if (shadow.mapSize.width !== mapSize) {
            shadow.mapSize.set(mapSize, mapSize);
            // The renderer creates the map again with the new size.
            shadow.map?.dispose();
            shadow.map = null;
        }

        target.position.copy(view.center);
        target.updateMatrixWorld();
        light.position
            .copy(SUN_DIRECTION)
            .multiplyScalar(SHADOW_CAMERA_DEPTH / 2)
            .add(view.center);

        const shadowCamera = shadow.camera;
        if (shadowCamera.right !== view.halfSize) {
            shadowCamera.left = -view.halfSize;
            shadowCamera.right = view.halfSize;
            shadowCamera.top = view.halfSize;
            shadowCamera.bottom = -view.halfSize;
            shadowCamera.updateProjectionMatrix();
        }
        // A wider blur also reads the map farther away from a surface.
        shadow.normalBias =
            ((view.halfSize * 2) / mapSize) *
            Math.max(shadowRadius * SHADOW_BIAS_SHARE, 1);
    });

    return (
        <>
            <hemisphereLight
                args={[sky.color, sky.groundColor, sky.intensity]}
            />
            <directionalLight
                ref={sunRef}
                castShadow
                color={sun.color}
                intensity={sun.intensity}
                shadow-camera-far={SHADOW_CAMERA_DEPTH}
                shadow-camera-near={0.1}
                shadow-mapSize={[maximumMapSize, maximumMapSize]}
                shadow-radius={shadowRadius}
                target={target}
            />
            <primitive object={target} />
        </>
    );
}
