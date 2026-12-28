import { Color, MeshLambertMaterial } from 'three';
import { sceneColors } from '#/shared/theme/colors';

/**
 * Creates the only material of ordinary vehicles.
 *
 * It keeps the matte lighting of the scene and adds simple reflections of the
 * sky and the sun. The `finish` attribute selects them for every vertex: its
 * first component marks body paint, the second one is the gloss. The colour of
 * an instance therefore changes only the paint, not the glass or the tyres.
 */
export function createVehicleBodyMaterial(): MeshLambertMaterial {
    const material: MeshLambertMaterial = new MeshLambertMaterial({
        vertexColors: true,
    });
    material.customProgramCacheKey = () => 'vehicle-body';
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
                varying float vGloss;`,
            )
            .replace(
                '#include <color_vertex>',
                `vColor = vec4( color, 1.0 );
                #ifdef USE_INSTANCING_COLOR
                    vColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, finish.x );
                #endif
                vGloss = finish.y;`,
            );
        shader.fragmentShader = shader.fragmentShader
            .replace(
                '#include <common>',
                `#include <common>
                uniform vec3 skyColor;
                uniform vec3 groundColor;
                varying float vGloss;`,
            )
            .replace(
                '#include <envmap_fragment>',
                `vec3 viewDirection = normalize( vViewPosition );
                float facing = saturate( dot( normal, viewDirection ) );
                vec3 mirrored = reflect( - viewDirection, normal );
                vec3 skyDirection = inverseTransformDirection( mirrored, viewMatrix );
                // A bright horizon and a darker zenith give glass its gradient.
                float height = skyDirection.y;
                vec3 reflection = mix(
                    groundColor * vec3( 0.2, 0.24, 0.3 ),
                    skyColor * mix( vec3( 1.0 ), vec3( 0.4, 0.54, 0.72 ), smoothstep( 0.1, 0.75, height ) ),
                    smoothstep( - 0.08, 0.16, height )
                );
                // Gloss counts twice at a steep angle, so paint keeps its colour.
                float fresnel = 0.16 * vGloss + 0.7 * pow( 1.0 - facing, 4.0 );
                outgoingLight = mix( outgoingLight, reflection, fresnel * vGloss );
                #if NUM_DIR_LIGHTS > 0
                    float glint = saturate( dot( mirrored, directionalLights[ 0 ].direction ) );
                    outgoingLight += directionalLights[ 0 ].color * vGloss *
                        ( 0.03 * pow( glint, 16.0 ) + 0.3 * pow( glint, 140.0 ) );
                #endif`,
            );
    };

    return material;
}
