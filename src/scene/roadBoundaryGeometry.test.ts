import { describe, expect, it } from 'vitest';
import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';
import type { RoadNetwork } from '#/geometry/roadGeometryTypes';
import { calculateRoadExteriorBoundarySegments } from './roadBoundaryGeometry';

describe('road exterior boundary geometry', () => {
    it('derives one canonical exterior boundary for a connected continuation', () => {
        const network: RoadNetwork = {
            nodes: {
                start: { id: 'start', position: { x: 0, z: 0 } },
                middle: { id: 'middle', position: { x: 10, z: 0 } },
                end: { id: 'end', position: { x: 20, z: 0 } },
            },
            segments: {
                first: {
                    id: 'first',
                    startNodeId: 'start',
                    endNodeId: 'middle',
                    profileId: 'local',
                },
                second: {
                    id: 'second',
                    startNodeId: 'middle',
                    endNodeId: 'end',
                    profileId: 'local',
                },
            },
            profiles: { local: { id: 'local', width: 2 } },
        };
        const compilation = compileRoadGeometry(network);
        expect(compilation.status).toBe('valid');
        if (compilation.status !== 'valid') {
            return;
        }

        const boundaries = calculateRoadExteriorBoundarySegments(
            compilation.value,
        );

        expect(compilation.value.produced.components).toHaveLength(1);
        expect(boundaries).toHaveLength(6);
    });

    it('does not expose a seam at a smooth cubic continuation', () => {
        const network: RoadNetwork = {
            nodes: {
                start: { id: 'start', position: { x: -6, z: 0 } },
                middle: { id: 'middle', position: { x: 0, z: 0 } },
                end: { id: 'end', position: { x: 6, z: 0 } },
            },
            segments: {
                incoming: {
                    id: 'incoming',
                    startNodeId: 'start',
                    endNodeId: 'middle',
                    profileId: 'local',
                    geometry: {
                        kind: 'cubic-bezier',
                        startControl: { x: -4, z: 0 },
                        endControl: { x: -2, z: 0 },
                    },
                },
                outgoing: {
                    id: 'outgoing',
                    startNodeId: 'middle',
                    endNodeId: 'end',
                    profileId: 'local',
                    geometry: {
                        kind: 'cubic-bezier',
                        startControl: { x: 2, z: 0 },
                        endControl: { x: 4, z: 1 },
                    },
                },
            },
            profiles: { local: { id: 'local', width: 2 } },
        };
        const compilation = compileRoadGeometry(network);
        expect(compilation.status).toBe('valid');
        if (compilation.status !== 'valid') {
            return;
        }

        expect(compilation.value.produced.components).toHaveLength(1);
        const boundaries = calculateRoadExteriorBoundarySegments(
            compilation.value,
        );
        expect(
            boundaries.some(
                ({ start, end }) =>
                    (start.x === 0 && start.z === 0) ||
                    (end.x === 0 && end.z === 0),
            ),
        ).toBe(false);
    });
});
