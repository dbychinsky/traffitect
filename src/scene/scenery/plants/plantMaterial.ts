import { Color, MeshLambertMaterial } from 'three';
import {
    BARK_COLUMNS,
    createPlantTexture,
    LEAF_ALPHA_TEST,
    PLANT_TEXTURE_COLUMNS,
} from '#/scene/scenery/plants/plantTexture';

/** Makes up for the gray of the texture. */
const BRIGHTNESS: number = 1.5;

/**
 * Draws all plants: wood, closed masses of leaves, and tufts with cut-out edges.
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
        vertexColors: true,
    });
    const [barkStart, barkEnd] = BARK_COLUMNS.map((column) =>
        (column / PLANT_TEXTURE_COLUMNS).toFixed(3),
    );
    material.customProgramCacheKey = () => 'plant';
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace(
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
