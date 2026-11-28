import { PerspectiveCamera, Raycaster } from 'three';
import { describe, expect, it } from 'vitest';
import {
    projectRoadPointToScreen,
    projectScreenPointToRoad,
} from '#/scene/input/touchConstructionProjection';

describe('projectScreenPointToRoad', () => {
    it('projects the centre of the canvas onto the ground plane', () => {
        const camera: PerspectiveCamera = createCamera();
        const canvas: HTMLCanvasElement = createCanvas();

        const point = projectScreenPointToRoad(
            camera,
            canvas,
            200,
            150,
            new Raycaster(),
        );

        expect(point).not.toBeNull();
        expect(point?.x).toBeCloseTo(0, 5);
        expect(point?.z).toBeCloseTo(0, 5);
    });

    it('uses the provided screen-space offset before projecting to the world', () => {
        const camera: PerspectiveCamera = createCamera();
        const canvas: HTMLCanvasElement = createCanvas();
        const raycaster: Raycaster = new Raycaster();

        const underFinger = projectScreenPointToRoad(
            camera,
            canvas,
            200,
            210,
            raycaster,
        );
        const aboveFinger = projectScreenPointToRoad(
            camera,
            canvas,
            200,
            138,
            raycaster,
        );

        expect(underFinger).not.toBeNull();
        expect(aboveFinger).not.toBeNull();
        expect(aboveFinger?.z).not.toBeCloseTo(underFinger?.z ?? 0, 5);
    });

    it('keeps a stored road point projectable after camera navigation', () => {
        const camera: PerspectiveCamera = createCamera();
        const canvas: HTMLCanvasElement = createCanvas();
        const point = { x: 2, z: -3 };
        const initialScreenPoint = projectRoadPointToScreen(
            camera,
            canvas,
            point,
        );

        camera.position.set(12, 18, 8);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
        const navigatedScreenPoint = projectRoadPointToScreen(
            camera,
            canvas,
            point,
        );

        expect(initialScreenPoint).not.toBeNull();
        expect(navigatedScreenPoint).not.toBeNull();
        expect(navigatedScreenPoint?.x).not.toBeCloseTo(
            initialScreenPoint?.x ?? 0,
            5,
        );
        const reprojectedPoint = projectScreenPointToRoad(
            camera,
            canvas,
            navigatedScreenPoint?.x ?? 0,
            navigatedScreenPoint?.y ?? 0,
            new Raycaster(),
        );

        expect(reprojectedPoint).not.toBeNull();
        expect(reprojectedPoint?.x).toBeCloseTo(point.x, 5);
        expect(reprojectedPoint?.z).toBeCloseTo(point.z, 5);
    });
});

function createCamera(): PerspectiveCamera {
    const camera: PerspectiveCamera = new PerspectiveCamera(
        45,
        4 / 3,
        0.1,
        200,
    );

    camera.position.set(0, 10, 10);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    return camera;
}

function createCanvas(): HTMLCanvasElement {
    const canvas: HTMLCanvasElement = document.createElement('canvas');

    Object.defineProperty(canvas, 'getBoundingClientRect', {
        value: (): DOMRect =>
            ({
                bottom: 300,
                height: 300,
                left: 0,
                right: 400,
                top: 0,
                width: 400,
            }) as DOMRect,
    });

    return canvas;
}
