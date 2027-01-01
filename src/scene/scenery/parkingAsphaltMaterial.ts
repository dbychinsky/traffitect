import { MeshLambertMaterial } from 'three';
import { asphaltTint } from '#/scene/roads/asphaltTexture';
import { asphaltTextures } from '#/scene/roads/sharedAsphaltTextures';

/** Shares the road's asphalt with parking surfaces. */
export const parkingAsphaltMaterial = new MeshLambertMaterial({
    color: asphaltTint,
    map: asphaltTextures.map,
});
