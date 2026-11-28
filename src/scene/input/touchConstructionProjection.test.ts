import { PerspectiveCamera, Raycaster } from 'three';
import { describe, expect, it } from 'vitest';
import { projectScreenPointToRoad } from '#/scene/input/touchConstructionProjection';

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
