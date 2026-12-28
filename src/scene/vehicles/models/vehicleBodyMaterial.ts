import { Color, MeshLambertMaterial } from 'three';
import { sceneColors } from '#/shared/theme/colors';

/** Returns the colour of the reflected sky and its share of the surface. */
const REFLECTION: string = `
    uniform vec3 skyColor;
    uniform vec3 groundColor;
    vec4 getSkyReflection( vec3 surface, vec3 viewDirection, float gloss ) {
        float facing = clamp( dot( surface, viewDirection ), 0.0, 1.0 );
        vec3 mirrored = reflect( - viewDirection, surface );
        // A bright horizon and a darker zenith give glass its gradient.
        float height = inverseTransformDirection( mirrored, viewMatrix ).y;
        vec3 reflection = mix(
            groundColor * vec3( 0.2, 0.24, 0.3 ),
            skyColor * mix( vec3( 1.0 ), vec3( 0.4, 0.54, 0.72 ), smoothstep( 0.1, 0.75, height ) ),
            smoothstep( - 0.08, 0.16, height )
        );
        // Gloss counts twice at a steep angle, so paint keeps its colour.
        return vec4( reflection, ( 0.16 * gloss + 0.7 * pow( 1.0 - facing, 4.0 ) ) * gloss );
    }
`;

const FULL_REFLECTION: string = `
    vec3 viewDirection = normalize( vViewPosition );
    vec4 skyReflection = getSkyReflection( normal, viewDirection, vGloss );
    outgoingLight = mix( outgoingLight, skyReflection.rgb, skyReflection.a );
    #if NUM_DIR_LIGHTS > 0
        vec3 mirrored = reflect( - viewDirection, normal );
        float glint = saturate( dot( mirrored, directionalLights[ 0 ].direction ) );
        outgoingLight += directionalLights[ 0 ].color * vGloss *
            ( 0.03 * pow( glint, 16.0 ) + 0.3 * pow( glint, 140.0 ) );
    #endif
`;

const SIMPLE_REFLECTION: string = `
    outgoingLight = mix( outgoingLight, vReflection.rgb, vReflection.a );
`;

/** Reflections are exact for every pixel, or only for every vertex. */
export type VehicleMaterialQuality = 'full' | 'simple';

/**
 * Creates the material of ordinary vehicles.
 *
 * The simple quality moves the reflections of the sky to the vertices and has
 * no reflection of the sun, which is smaller than a pixel at a distance.
 *
 *
 * It keeps the matte lighting of the scene and adds simple reflections of the
 * sky and the sun. The `finish` attribute selects them for every vertex: its
 * first component marks body paint, the second one is the gloss. The colour of
 * an instance therefore changes only the paint, not the glass or the tyres.
 */
export function createVehicleBodyMaterial(
    quality: VehicleMaterialQuality = 'full',
): MeshLambertMaterial {
    const material: MeshLambertMaterial = new MeshLambertMaterial({
        vertexColors: true,
    });
    const isSimple: boolean = quality === 'simple';
    material.customProgramCacheKey = () => `vehicle-body-${quality}`;
    material.onBeforeCompile = (shader) => {
        shader.uniforms.skyColor = { value: new Color(sceneColors.skyLight) };
        shader.uniforms.groundColor = {
            value: new Color(sceneColors.groundLight),
        };
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                `#include <common>
                attribute vec2 finish;
                ${isSimple ? `${REFLECTION} varying vec4 vReflection;` : 'varying float vGloss;'}`,
            )
            .replace(
                '#include <color_vertex>',
                `vColor = vec4( color, 1.0 );
                #ifdef USE_INSTANCING_COLOR
                    vColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, finish.x );
                #endif
                ${isSimple ? '' : 'vGloss = finish.y;'}`,
            );
        if (isSimple) {
            shader.vertexShader = shader.vertexShader.replace(
                '#include <fog_vertex>',
                `#include <fog_vertex>
                vReflection = getSkyReflection(
                    normalize( transformedNormal ),
                    normalize( - mvPosition.xyz ),
                    finish.y
                );`,
            );
        }
        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                `#include <common>
                ${isSimple ? 'varying vec4 vReflection;' : `${REFLECTION} varying float vGloss;`}`,
            )
            .replace(
                '#include <envmap_fragment>',
                isSimple ? SIMPLE_REFLECTION : FULL_REFLECTION,
            );
    };

    return material;
}
