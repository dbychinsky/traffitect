import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '#/geometry/roadGeometryTypes';
import {
    createRoutePolyline,
    createSourceSegmentPolyline,
} from './routeOverlayGeometry';

describe('route overlay geometry', () => {
    it('samples a cubic source path instead of drawing its endpoint chord', () => {
        const network = createNetwork();
        const points = createRoutePolyline(network, ['a', 'b'], ['curve']);

        expect(points.length).toBeGreaterThan(2);
        expect(points.some((point) => point.z > 1)).toBe(true);
        expect(points[0]).toEqual({ x: 0, z: 0 });
        expect(points.at(-1)).toEqual({ x: 10, z: 0 });
    });

    it('reverses source samples when a route traverses a segment backwards', () => {
        const network = createNetwork();
        const points = createSourceSegmentPolyline(network, 'curve', 'b', 'a');

        expect(points[0]).toEqual({ x: 10, z: 0 });
        expect(points.at(-1)).toEqual({ x: 0, z: 0 });
        expect(points.some((point) => point.z > 1)).toBe(true);
    });
});

function createNetwork(): RoadNetwork {
    return {
        nodes: {
            a: { id: 'a', position: { x: 0, z: 0 } },
            b: { id: 'b', position: { x: 10, z: 0 } },
        },
        segments: {
            curve: {
                id: 'curve',
                startNodeId: 'a',
                endNodeId: 'b',
                profileId: 'local',
                geometry: {
                    kind: 'cubic-bezier',
                    startControl: { x: 0, z: 8 },
                    endControl: { x: 10, z: 8 },
                },
            },
        },
        profiles: { local: { id: 'local', width: 2 } },
    };
}
