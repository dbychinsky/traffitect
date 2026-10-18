import { describe, expect, it } from 'vitest';
import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';
import type { RoadNetwork } from '#/geometry/roadGeometryTypes';
import { createCompiledPavementGeometry } from './compiledPavementGeometry';

describe('compiled pavement geometry', () => {
    it('converts a nonzero lattice frame to top-facing world vertices', () => {
        const network: RoadNetwork = {
            nodes: {
                start: { id: 'start', position: { x: 5, z: 7 } },
                end: { id: 'end', position: { x: 15, z: 7 } },
            },
            segments: {
                road: {
                    id: 'road',
                    startNodeId: 'start',
                    endNodeId: 'end',
                    profileId: 'local',
                },
            },
            profiles: { local: { id: 'local', width: 2 } },
        };
        const result = compileRoadGeometry(network);
        expect(result.status).toBe('valid');
        if (result.status !== 'valid') {
            return;
        }

        const geometry = createCompiledPavementGeometry(result.value);
        const positions = geometry.getAttribute('position').array;
        const normals = geometry.getAttribute('normal').array;

        expect(Array.from(positions)).toContain(5);
        expect(Array.from(positions)).toContain(6);
        expect(Array.from(normals).some((value) => value > 0.9)).toBe(true);
        expect(geometry.index?.count).toBe(6);
        geometry.dispose();
    });
});
