import type { ReactElement } from 'react';
import { MeshLambertMaterial, type DataTexture } from 'three';
import { SCENE_VISUAL_SURFACE_SIZE } from '#/scene/sceneConstants';
import {
    createGroundTexture,
    GROUND_TEXTURE_TILE_SIZE,
} from '#/scene/textures/groundTexture';
import { sceneColors } from '#/shared/theme/colors';

const groundMaterial: MeshLambertMaterial = createGroundMaterial();

/**
 * Renders the matte meadow around the roads and receives the shadows.
 */
export function GroundSurface(): ReactElement {
    return (
        <mesh
            dispose={null}
            material={groundMaterial}
            receiveShadow
            rotation-x={-Math.PI / 2}
        >
            <planeGeometry
                args={[SCENE_VISUAL_SURFACE_SIZE, SCENE_VISUAL_SURFACE_SIZE]}
            />
        </mesh>
    );
}

function createGroundMaterial(): MeshLambertMaterial {
    const map: DataTexture = createGroundTexture();
    const repeat: number = SCENE_VISUAL_SURFACE_SIZE / GROUND_TEXTURE_TILE_SIZE;
    map.repeat.set(repeat, repeat);

    return new MeshLambertMaterial({ color: sceneColors.ground, map });
}
