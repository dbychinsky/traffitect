import { Matrix4, Vector3 } from 'three';
import { isBelowLimit } from '#/scene/lod/detailLevels';

/**
 * Describes the square ground area that receives detailed shadows.
 */
export interface ShadowView {
    readonly center: Vector3;
    readonly halfSize: number;
}

/** Direction from the scene to the sun. */
export const SUN_DIRECTION: Vector3 = new Vector3(-0.5, 0.95, 0.42).normalize();

/** Depth of the shadow camera, which covers every object above the ground. */
export const SHADOW_CAMERA_DEPTH: number = 220;

/** Size of the shadow area above which small shadows lose their details. */
const OVERVIEW_HALF_SIZE: number = 75;

/** Share of the camera distance that the shadow area covers on each side. */
const COVERAGE: number = 0.95;
const MINIMUM_HALF_SIZE: number = 5;
/** The area grows in steps, so shadow edges do not shimmer while zooming. */
const SIZE_STEP: number = 1.3;

const LIGHT_ROTATION: Matrix4 = new Matrix4().lookAt(
    SUN_DIRECTION,
    new Vector3(),
    new Vector3(0, 1, 0),
);
const INVERSE_LIGHT_ROTATION: Matrix4 = LIGHT_ROTATION.clone().invert();
const offset: Vector3 = new Vector3();

/**
 * Returns the shadow area for a camera above the ground.
 *
 * The centre moves in whole shadow map texels. Without this rounding, the
 * edges of static shadows would crawl while the camera moves.
 */
export function getShadowView(
    cameraPosition: Vector3,
    cameraDirection: Vector3,
    mapSize: number,
): ShadowView {
    const distance: number =
        cameraDirection.y < -0.01
            ? cameraPosition.y / -cameraDirection.y
            : cameraPosition.y;
    const step: number = Math.ceil(
        Math.log(Math.max((distance * COVERAGE) / MINIMUM_HALF_SIZE, 1)) /
            Math.log(SIZE_STEP),
    );
    const halfSize: number = MINIMUM_HALF_SIZE * SIZE_STEP ** step;
    const texel: number = (halfSize * 2) / mapSize;
    const center: Vector3 = cameraPosition
        .clone()
        .addScaledVector(cameraDirection, distance)
        .applyMatrix4(INVERSE_LIGHT_ROTATION);
    center.x = Math.round(center.x / texel) * texel;
    center.y = Math.round(center.y / texel) * texel;

    return { center: center.applyMatrix4(LIGHT_ROTATION), halfSize };
}

/**
 * Returns the resolution of the shadow map for the current shadow area.
 *
 * On an overview of the map, a shadow is only a few pixels wide. A quarter of
 * the texels is then enough. `isReduced` tells whether this is the case now.
 */
export function getShadowMapSize(
    { halfSize }: ShadowView,
    maximumSize: number,
    isReduced: boolean,
): number {
    return isBelowLimit(halfSize, OVERVIEW_HALF_SIZE, !isReduced)
        ? maximumSize
        : maximumSize / 2;
}

/**
 * Returns whether an object can cast a shadow inside the shadow area.
 *
 * Seen from the sun, the object has to overlap the square of the shadow map.
 */
export function isInShadowView(
    { center, halfSize }: ShadowView,
    position: Vector3,
    radius: number,
): boolean {
    const reach: number = halfSize + radius;
    offset.copy(position).sub(center).applyMatrix4(INVERSE_LIGHT_ROTATION);

    return Math.abs(offset.x) < reach && Math.abs(offset.y) < reach;
}
