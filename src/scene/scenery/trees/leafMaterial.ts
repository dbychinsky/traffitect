import {
    Color,
    DoubleSide,
    MeshLambertMaterial,
    type DataTexture,
} from 'three';
import {
    createLeafSurfaceTexture,
    createSprayTexture,
    LEAF_ALPHA_TEST,
} from '#/scene/scenery/trees/leafTexture';

/** Makes up for the gray of the leaf textures. */
const LEAF_BRIGHTNESS: number = 1.5;
/** Number of texture repeats in one scene unit. */
const SURFACE_REPEATS: number = 3.4;

/**
 * Draws sprays of small leaves on flat cards.
 *
 * Only whole pixels are left out, so cards need no sorting and work in
 * instanced meshes like every other model. Colours come from the vertices.
 */
export const sprayMaterial: MeshLambertMaterial =
    createSprayMaterial(createSprayTexture());

/** Draws a closed layer of small leaves on any surface without coordinates. */
export const leafSurfaceMaterial: MeshLambertMaterial =
    createLeafSurfaceMaterial(createLeafSurfaceTexture());

function createSprayMaterial(map: DataTexture): MeshLambertMaterial {
    const material = new MeshLambertMaterial({
        alphaTest: LEAF_ALPHA_TEST,
        alphaToCoverage: true,
        color: new Color().setScalar(LEAF_BRIGHTNESS),
        map,
        side: DoubleSide,
        vertexColors: true,
    });
    material.customProgramCacheKey = () => 'leaf-spray';
    material.onBeforeCompile = (shader) => {
        // Both sides of a card take the light of the crown at this place.
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <normal_fragment_begin>',
            'vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;',
        );
    };

    return material;
}

function createLeafSurfaceMaterial(map: DataTexture): MeshLambertMaterial {
    const material = new MeshLambertMaterial({
        color: new Color().setScalar(LEAF_BRIGHTNESS),
        vertexColors: true,
    });
    material.customProgramCacheKey = () => 'leaf-surface';
    material.onBeforeCompile = (shader) => {
        shader.uniforms.leafMap = { value: map };
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                `#include <common>
                varying vec3 vLeafPosition;
                varying vec3 vLeafNormal;`,
            )
            .replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                vLeafPosition = position * ${SURFACE_REPEATS.toFixed(2)};
                vLeafNormal = normal;`,
            );
        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                `#include <common>
                uniform sampler2D leafMap;
                varying vec3 vLeafPosition;
                varying vec3 vLeafNormal;`,
            )
            .replace(
                '#include <map_fragment>',
                `vec3 leafWeights = pow( abs( normalize( vLeafNormal ) ), vec3( 4.0 ) );
                leafWeights /= leafWeights.x + leafWeights.y + leafWeights.z;
                diffuseColor.rgb *=
                    texture2D( leafMap, vLeafPosition.zy ).rgb * leafWeights.x +
                    texture2D( leafMap, vLeafPosition.xz ).rgb * leafWeights.y +
                    texture2D( leafMap, vLeafPosition.xy ).rgb * leafWeights.z;`,
            );
    };

    return material;
}
