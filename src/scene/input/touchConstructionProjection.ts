import { Plane, Raycaster, Vector2, Vector3, type Camera } from 'three';
import type { RoadPoint } from '#/roads/model';

const GROUND_PLANE: Plane = new Plane(new Vector3(0, 1, 0), 0);
const intersection: Vector3 = new Vector3();
const pointer: Vector2 = new Vector2();
const projectedPoint: Vector3 = new Vector3();

/**
 * Projects a CSS viewport position onto the editor's ground plane.
 */
export function projectScreenPointToRoad(
    camera: Camera,
    canvas: HTMLCanvasElement,
    clientX: number,
    clientY: number,
    raycaster: Raycaster,
): RoadPoint | null {
    const bounds: DOMRect = canvas.getBoundingClientRect();

    if (bounds.width === 0 || bounds.height === 0) {
        return null;
    }

    pointer.set(
        ((clientX - bounds.left) / bounds.width) * 2 - 1,
        -((clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);

    return raycaster.ray.intersectPlane(GROUND_PLANE, intersection) === null
        ? null
        : { x: intersection.x, z: intersection.z };
}

/**
 * Projects a road point onto the canvas in CSS viewport coordinates.
 */
export function projectRoadPointToScreen(
    camera: Camera,
    canvas: HTMLCanvasElement,
    point: RoadPoint,
): { x: number; y: number } | null {
    const bounds: DOMRect = canvas.getBoundingClientRect();

    if (bounds.width === 0 || bounds.height === 0) {
        return null;
    }

    projectedPoint.set(point.x, 0, point.z).project(camera);
    if (projectedPoint.z < -1 || projectedPoint.z > 1) {
        return null;
    }

    return {
        x: bounds.left + ((projectedPoint.x + 1) / 2) * bounds.width,
        y: bounds.top + ((1 - projectedPoint.y) / 2) * bounds.height,
    };
}
