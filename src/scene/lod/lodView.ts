import { Frustum, Matrix4, Vector3, type Camera, type Sphere } from 'three';
import {
    getShadowView,
    isInShadowView,
    type ShadowView,
} from '#/scene/shadowView';

/** Texel rounding of the shadow area does not matter for the detail. */
const SHADOW_MAP_SIZE: number = 2048;

/**
 * Contains everything about the camera that the detail of an object depends on.
 */
export interface LodView {
    readonly eye: Vector3;
    readonly frustum: Frustum;
    /** Pixels that one scene unit covers at a distance of one unit. */
    pixelScale: number;
    shadowView: ShadowView;
    /** Projection of the last update, which reveals a changed camera. */
    readonly viewProjection: Matrix4;
}

const nextProjection: Matrix4 = new Matrix4();
const direction: Vector3 = new Vector3();

/** Creates an empty view. Update it before the first use. */
export function createLodView(): LodView {
    return {
        eye: new Vector3(),
        frustum: new Frustum(),
        pixelScale: 0,
        shadowView: { center: new Vector3(), halfSize: 0 },
        viewProjection: new Matrix4().makeScale(0, 0, 0),
    };
}

/**
 * Copies the state of a perspective camera into a view.
 *
 * The height of the viewport is in CSS pixels, so a display with a high pixel
 * density does not need more geometry. Returns whether anything has changed.
 */
export function updateLodView(
    view: LodView,
    camera: Camera,
    viewportHeight: number,
): boolean {
    camera.updateWorldMatrix(true, false);
    nextProjection
        .copy(camera.matrixWorld)
        .invert()
        .premultiply(camera.projectionMatrix);
    const pixelScale: number =
        (viewportHeight / 2) * camera.projectionMatrix.elements[5];
    if (
        pixelScale === view.pixelScale &&
        nextProjection.equals(view.viewProjection)
    ) {
        return false;
    }

    view.pixelScale = pixelScale;
    view.viewProjection.copy(nextProjection);
    view.frustum.setFromProjectionMatrix(nextProjection);
    view.eye.setFromMatrixPosition(camera.matrixWorld);
    view.shadowView = getShadowView(
        view.eye,
        camera.getWorldDirection(direction),
        SHADOW_MAP_SIZE,
    );

    return true;
}

/** Returns how many pixels one scene unit covers at a point. */
export function getPixelsPerUnit(view: LodView, point: Vector3): number {
    return view.pixelScale / Math.max(view.eye.distanceTo(point), 0.001);
}

/** Returns whether the shadow of an object can reach the shadow map. */
export function canCastShadow(
    view: LodView,
    { center, radius }: Sphere,
): boolean {
    return isInShadowView(view.shadowView, center, radius);
}
