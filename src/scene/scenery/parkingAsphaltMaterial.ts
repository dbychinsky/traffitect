import { MeshLambertMaterial } from 'three';
import { asphaltTint } from '#/scene/roads/asphaltTexture';
import { createSurfaceShading } from '#/scene/surfaces/surfaceShading';
import { asphaltTextures } from '#/scene/roads/sharedAsphaltTextures';

/** Shares the road's asphalt with parking surfaces. */
export const parkingAsphaltMaterial = new MeshLambertMaterial({
    ...createSurfaceShading('asphalt'),
    color: asphaltTint,
    map: asphaltTextures.map,
});
