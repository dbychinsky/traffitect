import { MeshLambertMaterial, type DataTexture } from 'three';
import { SCENE_VISUAL_SURFACE_SIZE } from '#/scene/sceneConstants';
import {
    createGroundTexture,
    GROUND_TEXTURE_TILE_SIZE,
} from '#/scene/textures/groundTexture';
import { sceneLook } from '#/scene/look/sceneLook';
import { createSurfaceShading } from '#/scene/surfaces/surfaceShading';

/**
 * Size of the broad patches relative to one tile. Together with the turn below,
 * it has no common period with the tile, so the meadow never seems to repeat.
 */
const BROAD_SCALE: number = 0.287;
const BROAD_TURN_RADIANS: number = 0.62;
/** Mean value of the texture, which keeps the ground colour unchanged. */
const MEAN_TONE: number = 0.86;

let sharedGroundMaterial: MeshLambertMaterial | null = null;

/** Returns the material that all grass of the scene shares. */
export function getGroundMaterial(): MeshLambertMaterial {
    sharedGroundMaterial ??= createGroundMaterial();

    return sharedGroundMaterial;
}

/** Creates the matte material of the meadow with two layers of shades. */
function createGroundMaterial(): MeshLambertMaterial {
    const map: DataTexture = createGroundTexture();
    const repeat: number = SCENE_VISUAL_SURFACE_SIZE / GROUND_TEXTURE_TILE_SIZE;
    map.repeat.set(repeat, repeat);
    const shading = createSurfaceShading('meadow');
    const material = new MeshLambertMaterial({
        color: sceneLook.surfaces.ground,
        map,
    });
    const cosine: string = (Math.cos(BROAD_TURN_RADIANS) * BROAD_SCALE).toFixed(
        5,
    );
    const sine: string = (Math.sin(BROAD_TURN_RADIANS) * BROAD_SCALE).toFixed(
        5,
    );

    material.customProgramCacheKey = shading.customProgramCacheKey;
    material.onBeforeCompile = (shader, renderer) => {
        shading.onBeforeCompile(shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_fragment>',
            `#include <map_fragment>
            vec2 broadUv = mat2(${cosine}, ${sine}, -${sine}, ${cosine}) * vMapUv;
            diffuseColor.rgb *= texture2D(map, broadUv).rgb / ${MEAN_TONE.toFixed(2)};`,
        );
    };

    return material;
}
