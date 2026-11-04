import { describe, expect, it } from 'vitest';
import { createRoundedRoadPath } from './roadGeometry';

describe('createRoundedRoadPath', () => {
    it('replaces a 90-degree corner with a rounded path', () => {
        const path = createRoundedRoadPath([
            { x: 0, z: 0 },
            { x: 10, z: 0 },
            { x: 10, z: 10 },
        ]);

        expect(path).toHaveLength(11);
        expect(path[0]).toEqual({ x: 0, z: 0 });
        expect(path.at(-1)).toEqual({ x: 10, z: 10 });
        expect(path[1]).toEqual({ x: 8, z: 0 });
        expect(path.at(-2)!.x).toBeCloseTo(10);
        expect(path.at(-2)!.z).toBeCloseTo(2);
    });
});
