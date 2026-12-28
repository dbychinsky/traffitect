import type { ReactElement } from 'react';
import { DoubleSide } from 'three';
import { asphaltNormalScale, asphaltTint } from '#/scene/roads/asphaltTexture';
import { asphaltTextures } from '#/scene/roads/sharedAsphaltTextures';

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
        <meshStandardMaterial
            color={asphaltTint}
            map={asphaltTextures.map}
            normalMap={asphaltTextures.normalMap}
            normalScale={asphaltNormalScale}
            roughnessMap={asphaltTextures.roughnessMap}
            side={DoubleSide}
            polygonOffset={usePolygonOffset}
            polygonOffsetFactor={usePolygonOffset ? -1 : 0}
            polygonOffsetUnits={usePolygonOffset ? -1 : 0}
            depthWrite={!disableDepthWrite}
        />
    );
}
