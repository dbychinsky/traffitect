import type { ReactElement } from 'react';
import { MeshLambertMaterial, type DataTexture } from 'three';
import {
    createGroundTexture,
    GROUND_TEXTURE_TILE_SIZE,
} from '#/scene/textures/groundTexture';
import { sceneLook } from '#/scene/look/sceneLook';

/** Size of the ground. Its edge is far behind every model. */
const SIZE: number = 600;

/** An odd number keeps the edges of the ground away from the shown model. */
const SEGMENTS: number = 101;

const groundMaterial: MeshLambertMaterial = createGroundMaterial();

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
            material={groundMaterial}
            receiveShadow
            rotation-x={-Math.PI / 2}
        >
            <planeGeometry args={[SIZE, SIZE, SEGMENTS, SEGMENTS]} />
        </mesh>
    );
}

function createGroundMaterial(): MeshLambertMaterial {
    const map: DataTexture = createGroundTexture();
    map.repeat.setScalar(SIZE / GROUND_TEXTURE_TILE_SIZE);

    return new MeshLambertMaterial({ color: sceneLook.surfaces.ground, map });
}
