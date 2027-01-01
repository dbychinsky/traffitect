import {
    Color,
    LinearMipmapLinearFilter,
    RepeatWrapping,
    SRGBColorSpace,
    TextureLoader,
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
export const ASPHALT_BRIGHTNESS: number = 2.8;

/** Material colour that tints and brightens the asphalt colour map. */
export const asphaltTint: Color = new Color(
    sceneColors.roadAsphaltTint,
).multiplyScalar(ASPHALT_BRIGHTNESS);

const ASPHALT_TEXTURE_DIRECTORY: string = `${import.meta.env.BASE_URL}textures/asphalt/`;

/** Public URL of the colour map. */
export const ASPHALT_TEXTURE_URL: string = `${ASPHALT_TEXTURE_DIRECTORY}clean_asphalt_diff_2k.jpg`;

/** Texture maps used by asphalt road surface materials. */
export interface AsphaltTextures {
    readonly map: Texture;
}

/**
 * Starts loading the asphalt texture.
 *
 * It is returned immediately and updates when its image arrives, so materials
 * render without detail until loading completes. Asphalt is matte and has no
 * relief, which keeps it calm beside the models and cheap on a large screen.
 */
export function loadAsphaltTextures(
    loader: TextureLoader = new TextureLoader(),
): AsphaltTextures {
    const map: Texture = loader.load(ASPHALT_TEXTURE_URL);

    map.colorSpace = SRGBColorSpace;
    map.wrapS = RepeatWrapping;
    map.wrapT = RepeatWrapping;
    map.minFilter = LinearMipmapLinearFilter;
    map.anisotropy = ASPHALT_TEXTURE_ANISOTROPY;

    return { map };
}
