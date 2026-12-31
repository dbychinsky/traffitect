import { MeshStandardMaterial } from 'three';
import { asphaltNormalScale, asphaltTint } from '#/scene/roads/asphaltTexture';
import { asphaltTextures } from '#/scene/roads/sharedAsphaltTextures';

/** Shares the road's asphalt maps with parking surfaces. */
export const parkingAsphaltMaterial = new MeshStandardMaterial({
    color: asphaltTint,
    map: asphaltTextures.map,
    normalMap: asphaltTextures.normalMap,
    normalScale: asphaltNormalScale,
    roughnessMap: asphaltTextures.roughnessMap,
    roughness: 1,
});
