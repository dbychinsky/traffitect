import {
    Color,
    LinearMipmapLinearFilter,
    NoColorSpace,
    RepeatWrapping,
    SRGBColorSpace,
    TextureLoader,
    Vector2,
    type ColorSpace,
    type Texture,
} from 'three';
import { sceneColors } from '#/shared/theme/colors';

/**
 * World-space size in scene units covered by one asphalt texture tile.
 * One scene unit is about 5.85 m (a 12 ft lane is 0.625 units), so a tile
 * covers roughly 12 m. The scan itself is 2.1 m wide, so the grain is
 * magnified relative to real asphalt.
 */
export const ASPHALT_TEXTURE_TILE_SIZE: number = 2.1;

const ASPHALT_TEXTURE_ANISOTROPY: number = 8;

/**
 * Linear brightness multiplier applied to the asphalt colour map.
 * The scanned asphalt is very dark, and a colour channel above 1 brightens it.
 */
export const ASPHALT_BRIGHTNESS: number = 2.4;

/** Material colour that tints and brightens the asphalt colour map. */
export const asphaltTint: Color = new Color(
    sceneColors.roadAsphaltTint,
).multiplyScalar(ASPHALT_BRIGHTNESS);

/** Softens the scanned relief, so asphalt stays calm beside matte models. */
export const asphaltNormalScale: Vector2 = new Vector2(0.45, 0.45);

const ASPHALT_TEXTURE_DIRECTORY: string = `${import.meta.env.BASE_URL}textures/asphalt/`;

/** Public URLs of the asphalt texture maps. */
export const ASPHALT_TEXTURE_URLS = {
    map: `${ASPHALT_TEXTURE_DIRECTORY}clean_asphalt_diff_2k.jpg`,
    normalMap: `${ASPHALT_TEXTURE_DIRECTORY}clean_asphalt_nor_gl_2k.jpg`,
    roughnessMap: `${ASPHALT_TEXTURE_DIRECTORY}clean_asphalt_rough_2k.jpg`,
} as const;

/** Texture maps used by asphalt road surface materials. */
export interface AsphaltTextures {
    readonly map: Texture;
    readonly normalMap: Texture;
    readonly roughnessMap: Texture;
}

/**
 * Starts loading the asphalt texture maps.
 *
 * Textures are returned immediately and update when their images arrive,
 * so materials render without detail until loading completes.
 */
export function loadAsphaltTextures(
    loader: TextureLoader = new TextureLoader(),
): AsphaltTextures {
    return {
        map: loadRepeatingTexture(
            loader,
            ASPHALT_TEXTURE_URLS.map,
            SRGBColorSpace,
        ),
        normalMap: loadRepeatingTexture(
            loader,
            ASPHALT_TEXTURE_URLS.normalMap,
            NoColorSpace,
        ),
        roughnessMap: loadRepeatingTexture(
            loader,
            ASPHALT_TEXTURE_URLS.roughnessMap,
            NoColorSpace,
        ),
    };
}

function loadRepeatingTexture(
    loader: TextureLoader,
    url: string,
    colorSpace: ColorSpace,
): Texture {
    const texture: Texture = loader.load(url);

    texture.colorSpace = colorSpace;
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = ASPHALT_TEXTURE_ANISOTROPY;

    return texture;
}
