import { expect, it } from 'vitest';
import { createWindow } from '#/scene/scenery/buildingWindows';

it.each([
    [0.26, 0.28],
    [0.21, 0.42],
    [0.5, 0.26],
    [0.84, 0.46],
])('keeps the reflections of a %f by %f window in its frame', (...size) => {
    const [width, height] = size;

    for (const part of createWindow([0, 0, 0], 'street', size)) {
        part.computeBoundingBox();
        const bounds = part.boundingBox;

        expect(bounds?.max.x).toBeLessThanOrEqual((width + 0.05) / 2 + 1e-6);
        expect(bounds?.min.x).toBeGreaterThanOrEqual(
            -(width + 0.05) / 2 - 1e-6,
        );
        expect(bounds?.max.y).toBeLessThanOrEqual((height + 0.05) / 2 + 1e-6);
    }
});
