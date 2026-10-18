import { describe, expect, it } from 'vitest';
import {
    createRoadDeletionCandidate,
    createRoadProfileCandidate,
} from './roadEditorTransaction';
import { phase3SupportedFixtures } from '#/geometry/phase3Fixtures';
import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';
import type { RoadNetwork } from '#/geometry/roadGeometryTypes';

describe('road management transactions', () => {
    it('removes orphan nodes while preserving shared nodes', () => {
        const network: RoadNetwork = {
            nodes: {
                first: { id: 'first', position: { x: 0, z: 0 } },
                shared: { id: 'shared', position: { x: 10, z: 0 } },
                last: { id: 'last', position: { x: 20, z: 0 } },
                orphan: { id: 'orphan', position: { x: 100, z: 100 } },
            },
            segments: {
                firstRoad: {
                    id: 'firstRoad',
                    startNodeId: 'first',
                    endNodeId: 'shared',
                    profileId: 'local',
                },
                secondRoad: {
                    id: 'secondRoad',
                    startNodeId: 'shared',
                    endNodeId: 'last',
                    profileId: 'local',
                },
            },
            profiles: { local: { id: 'local', width: 2 } },
        };

        const candidate = createRoadDeletionCandidate(network, 'firstRoad');

        expect(candidate.nodes).toEqual({
            shared: network.nodes.shared,
            last: network.nodes.last,
        });
        expect(candidate.nodes.orphan).toBeUndefined();
        expect(candidate.segments.firstRoad).toBeUndefined();
        expect(candidate.segments.secondRoad).toBeDefined();
    });

    it('reopens a closed loop after deleting one source edge', () => {
        const loop = phase3SupportedFixtures.find(
            ({ id }) => id === 'closed-rectangular-loop',
        );
        expect(loop).toBeDefined();
        if (loop === undefined) {
            return;
        }

        const candidate = createRoadDeletionCandidate(
            loop.network,
            'loop-north',
        );
        const result = compileRoadGeometry(candidate);

        expect(result.status).toBe('valid');
        if (result.status !== 'valid') {
            return;
        }
        expect(candidate.segments['loop-north']).toBeUndefined();
        expect(result.value.produced.components[0]?.holes ?? []).toHaveLength(
            0,
        );
        expect(result.value.junctions).toHaveLength(2);
    });

    it('recompiles a profile edit around a crossing with exact coverage', () => {
        const crossing = phase3SupportedFixtures.find(
            ({ id }) => id === 'orthogonal-crossing',
        );
        expect(crossing).toBeDefined();
        if (crossing === undefined) {
            return;
        }

        const candidate = createRoadProfileCandidate(
            {
                ...crossing.network,
                profiles: {
                    ...crossing.network.profiles,
                    wide: { id: 'wide', width: 4 },
                },
            },
            'horizontal',
            'wide',
        );
        const result = compileRoadGeometry(candidate);

        expect(result.status).toBe('valid');
        if (result.status !== 'valid') {
            return;
        }
        expect(candidate.segments.horizontal?.profileId).toBe('wide');
        expect(result.value.junctions).toHaveLength(1);
        expect(result.value.required).toEqual(result.value.produced);
    });
});
