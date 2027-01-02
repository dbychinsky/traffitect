import type { ReactElement } from 'react';
import { PlaneGeometry } from 'three';
import { getGroundMaterial } from '#/scene/groundMaterial';
import { SCENE_VISUAL_SURFACE_SIZE } from '#/scene/sceneConstants';

/** Size of the ground. Its edge is far behind every model. */
const SIZE: number = 600;

/** An odd number keeps the edges of the ground away from the shown model. */
const SEGMENTS: number = 101;

const groundGeometry: PlaneGeometry = createGroundGeometry();

/**
 * Renders the grass of the game with smaller triangles.
 *
 * The camera comes much closer to the ground than the camera of the game. On
 * triangles as large as the map, shadows of small objects lose their shape.
 */
export function GalleryGround(): ReactElement {
    return (
        <mesh
            dispose={null}
            geometry={groundGeometry}
            material={getGroundMaterial()}
            receiveShadow
            rotation-x={-Math.PI / 2}
        />
    );
}

/** Creates the middle part of the map with the same texture coordinates. */
function createGroundGeometry(): PlaneGeometry {
    const geometry = new PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS);
    const uv = geometry.getAttribute('uv');
    const scale: number = SIZE / SCENE_VISUAL_SURFACE_SIZE;
    for (let index: number = 0; index < uv.count; index += 1) {
        uv.setXY(
            index,
            0.5 + (uv.getX(index) - 0.5) * scale,
            0.5 + (uv.getY(index) - 0.5) * scale,
        );
    }

    return geometry;
}
