import {
    loadAsphaltTextures,
    type AsphaltTextures,
} from '#/scene/roads/asphaltTexture';

/** Asphalt textures loaded once for all paved surfaces of the game scene. */
export const asphaltTextures: AsphaltTextures = loadAsphaltTextures();
