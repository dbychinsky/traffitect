import type { ReactElement } from 'react';
import { getGroundMaterial } from '#/scene/groundMaterial';
import { SCENE_VISUAL_SURFACE_SIZE } from '#/scene/sceneConstants';

/**
 * Renders the one meadow of the map and receives the shadows.
 *
 * Apart from the lawns beside residential streets, which continue its texture,
 * it is the only grass of the scene. Models leave it open wherever a site has a
 * lawn, so the ground has the same shades inside and outside of a site.
 */
export function GroundSurface(): ReactElement {
    return (
        <mesh
            dispose={null}
            material={getGroundMaterial()}
            receiveShadow
            rotation-x={-Math.PI / 2}
        >
            <planeGeometry
                args={[SCENE_VISUAL_SURFACE_SIZE, SCENE_VISUAL_SURFACE_SIZE]}
            />
        </mesh>
    );
}
