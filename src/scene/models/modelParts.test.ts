import { Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { assembleModel, block, hull } from '#/scene/models/modelParts';

describe('model parts', () => {
    it('keeps a softened block inside its exact size', () => {
        const geometry: BufferGeometry = block('#ffffff', [2, 1, 3], [0, 5, 0]);
        geometry.computeBoundingBox();

        expect(geometry.boundingBox?.min.toArray()).toEqual([-1, 4.5, -1.5]);
        expect(geometry.boundingBox?.max.toArray()).toEqual([1, 5.5, 1.5]);
    });

    it('uses as many vertices as a plain box', () => {
        const geometry: BufferGeometry = block('#ffffff', [1, 1, 1], [0, 0, 0]);

        expect(geometry.getAttribute('position').count).toBe(24);
        expect((geometry.index?.count ?? 0) / 3).toBe(44);
    });

    it('turns every face and normal of a sloped hull outwards', () => {
        const geometry: BufferGeometry = hull(
            '#ffffff',
            { maxX: 1, minX: -1, width: 2, y: -0.5 },
            { maxX: 0.2, minX: -0.8, width: 1.4, y: 0.5 },
        );
        const positions = geometry.getAttribute('position');
        const normals = geometry.getAttribute('normal');
        const indices: ArrayLike<number> = geometry.index?.array ?? [];

        for (let index: number = 0; index < positions.count; index += 1) {
            const normal = new Vector3().fromBufferAttribute(normals, index);

            expect(normal.length()).toBeCloseTo(1);
            expect(
                normal.dot(new Vector3().fromBufferAttribute(positions, index)),
            ).toBeGreaterThan(0);
        }
        for (let index: number = 0; index < indices.length; index += 3) {
            const [a, b, c] = [0, 1, 2].map((offset) =>
                new Vector3().fromBufferAttribute(
                    positions,
                    indices[index + offset],
                ),
            );
            const normal: Vector3 = b.clone().sub(a).cross(c.clone().sub(a));

            expect(normal.dot(a)).toBeGreaterThan(0);
        }
    });

    it('darkens the base of an assembled model and keeps its top', () => {
        const colors = assembleModel([
            block('#ffffff', [1, 1, 1], [0, 0.5, 0], 0, 0),
        ]);
        const positions = colors.getAttribute('position');
        const values = colors.getAttribute('color');

        for (let index: number = 0; index < positions.count; index += 1) {
            if (positions.getY(index) > 0.5) {
                expect(values.getX(index)).toBeCloseTo(1);
            } else {
                expect(values.getX(index)).toBeLessThan(0.8);
            }
        }
    });
});
