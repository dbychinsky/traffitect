import type { CameraControlsImpl } from '@react-three/drei';
import { Vector3, type Camera, type Raycaster } from 'three';
import type { RoadPoint } from '#/roads/model';
import {
    getTouchCameraAzimuthDelta,
    type TouchCameraPoint,
    type TouchCameraTransform,
} from '#/scene/camera/touchCameraGesture';
import { projectScreenPointToRoad } from '#/scene/input/touchConstructionProjection';

/**
 * Applies a touch transform while rotating around the canvas crosshair.
 */
export function applyTouchCameraTransform(
    controls: CameraControlsImpl | null,
    camera: Camera,
    canvas: HTMLCanvasElement,
    raycaster: Raycaster,
    transform: TouchCameraTransform,
): void {
    if (controls === null) return;

    const previousAnchor: RoadPoint | null = projectScreenPointToRoad(
        camera,
        canvas,
        transform.previousAnchor.x,
        transform.previousAnchor.y,
        raycaster,
    );
    void controls.dollyTo(controls.distance * transform.zoomRatio, false);
    controls.update(0);
    camera.updateMatrixWorld();
    const anchor: RoadPoint | null = projectScreenPointToRoad(
        camera,
        canvas,
        transform.anchor.x,
        transform.anchor.y,
        raycaster,
    );
    compensateCameraTargetForAnchor(controls, previousAnchor, anchor);
    camera.updateMatrixWorld();
    rotateAroundCrosshair(
        controls,
        camera,
        canvas,
        raycaster,
        transform.rotation,
    );
}

/**
 * Pans the camera to keep a ground point under the moving touch anchor.
 */
export function moveCameraForTouchAnchor(
    controls: CameraControlsImpl,
    camera: Camera,
    canvas: HTMLCanvasElement,
    raycaster: Raycaster,
    previousScreenPoint: TouchCameraPoint,
    screenPoint: TouchCameraPoint,
): void {
    const previousAnchor: RoadPoint | null = projectScreenPointToRoad(
        camera,
        canvas,
        previousScreenPoint.x,
        previousScreenPoint.y,
        raycaster,
    );
    const anchor: RoadPoint | null = projectScreenPointToRoad(
        camera,
        canvas,
        screenPoint.x,
        screenPoint.y,
        raycaster,
    );
    compensateCameraTargetForAnchor(controls, previousAnchor, anchor);
}

function rotateAroundCrosshair(
    controls: CameraControlsImpl,
    camera: Camera,
    canvas: HTMLCanvasElement,
    raycaster: Raycaster,
    rotation: number,
): void {
    const bounds: DOMRect = canvas.getBoundingClientRect();
    const cursorX: number = bounds.left + bounds.width / 2;
    const cursorY: number = bounds.top + bounds.height / 2;
    const rotationAnchor: RoadPoint | null = projectScreenPointToRoad(
        camera,
        canvas,
        cursorX,
        cursorY,
        raycaster,
    );
    void controls.rotate(getTouchCameraAzimuthDelta(rotation), 0, false);
    controls.update(0);
    camera.updateMatrixWorld();
    const rotatedAnchor: RoadPoint | null = projectScreenPointToRoad(
        camera,
        canvas,
        cursorX,
        cursorY,
        raycaster,
    );
    compensateCameraTargetForAnchor(controls, rotationAnchor, rotatedAnchor);
    camera.updateMatrixWorld();
}

function compensateCameraTargetForAnchor(
    controls: CameraControlsImpl,
    previousAnchor: RoadPoint | null,
    anchor: RoadPoint | null,
): void {
    if (previousAnchor === null || anchor === null) return;

    const target: Vector3 = controls.getTarget(new Vector3(), true);
    void controls.moveTo(
        target.x + previousAnchor.x - anchor.x,
        target.y,
        target.z + previousAnchor.z - anchor.z,
        false,
    );
    controls.update(0);
}
