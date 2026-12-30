import { Box3, type BufferGeometry } from 'three';
import { expect, it } from 'vitest';
import {
    createLettering,
    createPoliceEmblem,
} from '#/scene/scenery/policeSignage';

function getBounds(parts: readonly BufferGeometry[]): Box3 {
    return parts.reduce((bounds, part) => {
        part.computeBoundingBox();

        return part.boundingBox ? bounds.union(part.boundingBox) : bounds;
    }, new Box3());
}

it('fits a long text into its width and leaves it in the surface', () => {
    const bounds = getBounds(
        createLettering('POLICE DEPARTMENT', [0, 0, 0], 0.5),
    );

    expect(bounds.max.x - bounds.min.x).toBeLessThan(0.52);
    expect(bounds.min.z).toBeCloseTo(-0.004);
});

it.each([
    [0.38, 0.46],
    [0.19, 0.23],
])('keeps every detail of an emblem %f wide on its plate', (width, height) => {
    const bounds = getBounds(createPoliceEmblem([0, 0, 0], width));

    expect(bounds.max.x - bounds.min.x).toBeCloseTo(width);
    expect(bounds.max.y - bounds.min.y).toBeCloseTo(height);
    expect(bounds.max.z).toBeLessThanOrEqual(1e-6);
    expect(bounds.min.z).toBeGreaterThan(-0.03);
});
