import { Color, MeshLambertMaterial } from 'three';
import { SPREAD_ATTRIBUTE } from '#/scene/models/plantParts';
import {
    BARK_COLUMNS,
    createPlantTexture,
    LEAF_ALPHA_TEST,
    PLANT_TEXTURE_COLUMNS,
} from '#/scene/scenery/plants/plantTexture';

/** How far the light wraps around the edge of a tuft. */
const TUFT_ROUNDNESS: string = '0.45';
/** Moves a tuft out of the crown by this share of its radius. */
const TUFT_LIFT: string = '0.6';
/** Makes up for the gray of the texture. */
const BRIGHTNESS: number = 1.5;

/**
 * Draws all plants: wood, closed masses of leaves, and tufts with cut-out edges.
 *
 * Only whole pixels are left out. Plants therefore need no sorting and no
 * blending, and one plant is one instanced draw call. The colour of an instance
 * changes its leaves and never its bark.
 *
 * Tufts always look to the viewer, so the outline of a crown consists of leaves
 * from every side.
 */
export const plantMaterial: MeshLambertMaterial = createPlantMaterial();

function createPlantMaterial(): MeshLambertMaterial {
    const material = new MeshLambertMaterial({
        alphaTest: LEAF_ALPHA_TEST,
        // Smooths the edges of leaves with the samples of the canvas.
        alphaToCoverage: true,
        color: new Color().setScalar(BRIGHTNESS),
        map: createPlantTexture(),
        vertexColors: true,
    });
    const [barkStart, barkEnd] = BARK_COLUMNS.map((column) =>
        (column / PLANT_TEXTURE_COLUMNS).toFixed(3),
    );
    material.customProgramCacheKey = () => 'plant';
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                `#include <common>
                attribute vec2 ${SPREAD_ATTRIBUTE};`,
            )
            // A tuft is a round mass, so its edges look to the sides.
            .replace(
                '#include <defaultnormal_vertex>',
                `#include <defaultnormal_vertex>
                transformedNormal = normalize( transformedNormal + vec3( sign( ${SPREAD_ATTRIBUTE} ), 0.0 ) * ${TUFT_ROUNDNESS} );`,
            )
            .replace(
                '#include <project_vertex>',
                `#include <project_vertex>
                float tuftScale = 1.0;
                #ifdef USE_INSTANCING
                    tuftScale = length( instanceMatrix[ 0 ].xyz );
                #endif
                mvPosition.xy += ${SPREAD_ATTRIBUTE} * tuftScale;
                mvPosition.z += abs( ${SPREAD_ATTRIBUTE}.x ) * tuftScale * ${TUFT_LIFT};
                gl_Position = projectionMatrix * mvPosition;`,
            )
            .replace(
                '#include <color_vertex>',
                `vColor = vec4( color, 1.0 );
            #ifdef USE_INSTANCING_COLOR
                bool isBark = uv.y > 0.5 && uv.x > ${barkStart} && uv.x < ${barkEnd};
                if ( ! isBark ) vColor.rgb *= instanceColor.rgb;
            #endif`,
            );
    };

    return material;
}
