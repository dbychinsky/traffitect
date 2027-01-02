import {
    DataTexture,
    RedFormat,
    Vector3,
    type IUniform,
    type Material,
    type Texture,
} from 'three';
import { sceneLook } from '#/scene/look/sceneLook';
import { SURFACE_INDICES } from '#/scene/surfaces/surfaceKinds';
import { createSurfaceNoiseTexture } from '#/scene/surfaces/surfaceNoise';

/** Names the groups of materials with their own fine structure. */
export type ShadedSurface = 'asphalt' | 'meadow' | 'model' | 'paving';

/** Objects above this height never receive the contact shade of the ground. */
const GROUND_LEVEL: number = 0.13;

/** No object stands on the ground before the first map of occlusion. */
const emptyOcclusion = new DataTexture(new Uint8Array([0]), 1, 1, RedFormat);
emptyOcclusion.needsUpdate = true;

/**
 * Uniforms that all surfaces share.
 *
 * `groundOcclusion` contains how much of the sky the objects hide from each
 * place of the ground. `occlusionArea` contains the centre of this map on the x
 * and z axes and the inverse of its size.
 */
export const surfaceUniforms: {
    readonly groundOcclusion: IUniform<Texture>;
    readonly occlusionArea: IUniform<Vector3>;
    readonly surfaceNoise: IUniform<Texture>;
} = {
    groundOcclusion: { value: emptyOcclusion },
    occlusionArea: { value: new Vector3(0, 0, 0) },
    surfaceNoise: { value: createSurfaceNoiseTexture() },
};

const { brick, concrete, roofing, wood } = SURFACE_INDICES;

/** Changes `surfaceTone`, which multiplies the colour of a surface. */
const DETAILS: Readonly<Record<ShadedSurface, string>> = {
    asphalt: `
        vec4 noise = texture2D( surfaceNoise, vSurfaceWorld.xz * 0.23 );
        surfaceTone *= 1.0 + ( noise.r - 0.5 ) * 0.3 + ( noise.g - 0.5 ) * 0.16;
        surfaceTone *= mix( vec3( 0.99, 0.995, 1.02 ), vec3( 1.02, 1.0, 0.97 ), noise.b );`,
    meadow: `
        vec4 noise = texture2D( surfaceNoise, vSurfaceWorld.xz * 0.37 );
        surfaceTone *= 1.0 + ( noise.r - 0.5 ) * 0.2 + ( noise.g - 0.5 ) * 0.4;
        surfaceTone *= mix( vec3( 0.94, 1.02, 0.92 ), vec3( 1.06, 0.99, 0.98 ), smoothstep( 0.3, 0.7, noise.b ) );`,
    model: `
        bool isLevel = abs( vSurfaceNormal.y ) > 0.6;
        vec2 wall = abs( vSurfaceNormal.x ) > abs( vSurfaceNormal.z ) ? vSurfaceLocal.zy : vSurfaceLocal.xy;
        vec2 place = isLevel ? vSurfaceLocal.xz : wall;
        vec4 noise = texture2D( surfaceNoise, place * 1.3 );
        surfaceTone *= 1.0 + ( noise.r - 0.5 ) * 0.1;
        // Courses of bricks with thin light joints.
        vec2 course = vec2( place.x / 0.078, place.y / 0.029 );
        course.x += 0.5 * mod( floor( course.y ), 2.0 );
        float courseWidth = max( fwidth( course.y ), fwidth( place.y / 0.029 ) );
        if ( vSurfaceKind > ${brick - 0.5} && vSurfaceKind < ${brick + 0.5} ) {
            vec2 inner = abs( fract( course ) - 0.5 );
            float joint = max( smoothstep( 0.36, 0.46, inner.y ), smoothstep( 0.44, 0.48, inner.x ) );
            float shade = fract( sin( dot( floor( course ), vec2( 12.99, 78.23 ) ) ) * 43758.5 );
            vec3 bricks = mix( vec3( 0.84, 0.8, 0.78 ), vec3( 1.16, 1.1, 1.04 ), shade );
            bricks = mix( bricks, vec3( 1.12, 1.22, 1.3 ), joint * 0.75 );
            float visibility = isLevel ? 0.0 : 1.0 - smoothstep( 0.3, 0.8, courseWidth );
            surfaceTone *= mix( vec3( 1.0 ), bricks, visibility );
            surfaceTone *= 1.0 + ( noise.b - 0.5 ) * 0.22;
        } else if ( vSurfaceKind > ${wood - 0.5} && vSurfaceKind < ${wood + 0.5} ) {
            float fibres = texture2D( surfaceNoise, place * vec2( 3.2, 0.32 ) ).r;
            surfaceTone *= 1.0 + ( fibres - 0.5 ) * 0.5 + ( noise.g - 0.5 ) * 0.12;
        } else if ( vSurfaceKind > ${concrete - 0.5} && vSurfaceKind < ${concrete + 0.5} ) {
            surfaceTone *= 1.0 + ( noise.b - 0.5 ) * 0.2 + ( noise.g - 0.5 ) * 0.12;
        } else if ( vSurfaceKind > ${roofing - 0.5} && vSurfaceKind < ${roofing + 0.5} ) {
            surfaceTone *= 1.0 + ( noise.b - 0.5 ) * 0.28 + ( noise.g - 0.5 ) * 0.2;
        }`,
    paving: `
        vec4 noise = texture2D( surfaceNoise, vSurfaceWorld.xz * 0.7 );
        surfaceTone *= 1.0 + ( noise.r - 0.5 ) * 0.2 + ( noise.g - 0.5 ) * 0.14;
        surfaceTone *= mix( vec3( 0.98, 1.0, 1.02 ), vec3( 1.02, 1.0, 0.97 ), noise.b );`,
};

/**
 * Returns material settings that add fine structure and contact shade.
 *
 * The structure depends on the place in the world or in the model, so it needs
 * no texture coordinates. It changes only the brightness of a colour, and it
 * fades out where it would become smaller than a pixel.
 */
export function createSurfaceShading(
    surface: ShadedSurface,
): Pick<Material, 'customProgramCacheKey' | 'onBeforeCompile'> {
    const isModel: boolean = surface === 'model';
    const varyings: string = `
        varying vec3 vSurfaceWorld;
        ${isModel ? 'varying vec3 vSurfaceLocal; varying vec3 vSurfaceNormal; varying float vSurfaceKind;' : ''}`;

    return {
        customProgramCacheKey: () => `surface-${surface}`,
        onBeforeCompile: (shader) => {
            Object.assign(shader.uniforms, surfaceUniforms);
            shader.vertexShader = shader.vertexShader
                .replace(
                    '#include <common>',
                    `#include <common>
                    ${varyings}
                    ${isModel ? 'attribute float surface;' : ''}`,
                )
                .replace(
                    '#include <project_vertex>',
                    `#include <project_vertex>
                    vec4 surfacePosition = vec4( transformed, 1.0 );
                    #ifdef USE_INSTANCING
                        surfacePosition = instanceMatrix * surfacePosition;
                    #endif
                    vSurfaceWorld = ( modelMatrix * surfacePosition ).xyz;
                    ${isModel ? 'vSurfaceLocal = position; vSurfaceNormal = normal; vSurfaceKind = surface;' : ''}`,
                );
            shader.fragmentShader = shader.fragmentShader
                .replace(
                    '#include <common>',
                    `#include <common>
                    ${varyings}
                    uniform sampler2D groundOcclusion;
                    uniform sampler2D surfaceNoise;
                    uniform vec3 occlusionArea;`,
                )
                .replace(
                    '#include <color_fragment>',
                    `#include <color_fragment>
                    {
                        vec3 surfaceTone = vec3( 1.0 );
                        ${DETAILS[surface]}
                        ${isModel ? `if ( isLevel && vSurfaceWorld.y < ${GROUND_LEVEL} )` : ''} {
                            vec2 occlusionUv = ( vSurfaceWorld.xz - occlusionArea.xy ) * occlusionArea.z + 0.5;
                            float occlusion = texture2D( groundOcclusion, occlusionUv ).r;
                            // Light from the objects around keeps the shade warm.
                            surfaceTone *= 1.0 - occlusion * ${sceneLook.contactStrength.toFixed(2)} * vec3( 0.94, 0.98, 1.04 );
                        }
                        diffuseColor.rgb *= surfaceTone;
                    }`,
                );
        },
    };
}
