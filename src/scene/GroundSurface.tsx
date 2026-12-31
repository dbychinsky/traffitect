import type { ReactElement } from 'react';
import { createGroundMaterial } from '#/scene/groundMaterial';
import { SCENE_VISUAL_SURFACE_SIZE } from '#/scene/sceneConstants';

const groundMaterial = createGroundMaterial();

/**
 * Renders the one meadow of the map and receives the shadows.
 *
 * It is the only grass of the scene. Models leave it open wherever a site has a
 * lawn, so the ground has the same shades inside and outside of a site.
 */
export function GroundSurface(): ReactElement {
    return (
        <mesh
            dispose={null}
            material={groundMaterial}
            receiveShadow
            rotation-x={-Math.PI / 2}
        >
            <planeGeometry
                args={[SCENE_VISUAL_SURFACE_SIZE, SCENE_VISUAL_SURFACE_SIZE]}
            />
        </mesh>
    );
}
