import { Color, DoubleSide, MeshLambertMaterial } from 'three';
import {
    BARK_COLUMNS,
    createPlantTexture,
    LEAF_ALPHA_TEST,
    PLANT_TEXTURE_COLUMNS,
    PLANT_TEXTURE_ROWS,
} from '#/scene/scenery/plants/plantTexture';

/**
 * Cards that look away from the camera more than this are hidden behind their
 * crown, so they are not drawn.
 */
const HIDDEN_CARD_FACING: number = -0.3;
/** Makes up for the gray of the texture. */
const BRIGHTNESS: number = 1.5;

/**
 * Draws all plants: wood, closed masses of leaves, and sprays on flat cards.
 *
 * Only whole pixels are left out. Plants therefore need no sorting and no
 * blending, and one plant is one instanced draw call. The colour of an instance
 * changes its leaves and never its bark.
 */
export const plantMaterial: MeshLambertMaterial = createPlantMaterial();

function createPlantMaterial(): MeshLambertMaterial {
    const material = new MeshLambertMaterial({
        alphaTest: LEAF_ALPHA_TEST,
        // Smooths the edges of leaves with the samples of the canvas.
        alphaToCoverage: true,
        color: new Color().setScalar(BRIGHTNESS),
        map: createPlantTexture(),
        side: DoubleSide,
        vertexColors: true,
    });
    const [barkStart, barkEnd] = BARK_COLUMNS.map((column) =>
        (column / PLANT_TEXTURE_COLUMNS).toFixed(3),
    );
    material.customProgramCacheKey = () => 'plant';
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <color_vertex>',
                `vColor = vec4( color, 1.0 );
            #ifdef USE_INSTANCING_COLOR
                bool isBark = uv.y > 0.5 && uv.x > ${barkStart} && uv.x < ${barkEnd};
                if ( ! isBark ) vColor.rgb *= instanceColor.rgb;
            #endif`,
            )
            // All corners of a card have one normal, so they vanish together.
            .replace(
                '#include <project_vertex>',
                `#include <project_vertex>
                if ( uv.y < ${(1 / PLANT_TEXTURE_ROWS).toFixed(3)} && normalize( transformedNormal ).z < ${HIDDEN_CARD_FACING.toFixed(3)} ) {
                    gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 );
                }`,
            );
        // Both sides of a card take the light of the crown at this place.
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <normal_fragment_begin>',
            'vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;',
        );
    };

    return material;
}
