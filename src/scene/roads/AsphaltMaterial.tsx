import type { ReactElement } from 'react';
import { DoubleSide } from 'three';
import { asphaltTint } from '#/scene/roads/asphaltTexture';
import { createSurfaceShading } from '#/scene/surfaces/surfaceShading';
import { asphaltTextures } from '#/scene/roads/sharedAsphaltTextures';

const shading = createSurfaceShading('asphalt');

interface AsphaltMaterialProps {
    readonly shouldDisableDepthWrite?: boolean;
    readonly shouldUsePolygonOffset?: boolean;
}

/**
 * Renders the textured asphalt shared by roads and other paved areas.
 */
export function AsphaltMaterial({
    shouldDisableDepthWrite: disableDepthWrite = false,
    shouldUsePolygonOffset: usePolygonOffset = false,
}: AsphaltMaterialProps): ReactElement {
    return (
        <meshLambertMaterial
            {...shading}
            color={asphaltTint}
            map={asphaltTextures.map}
            side={DoubleSide}
            polygonOffset={usePolygonOffset}
            polygonOffsetFactor={usePolygonOffset ? -1 : 0}
            polygonOffsetUnits={usePolygonOffset ? -1 : 0}
            depthWrite={!disableDepthWrite}
        />
    );
}
