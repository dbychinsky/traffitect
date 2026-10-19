import { describe, expect, it } from 'vitest';
import { createEmptyRoadNetwork } from '#/state/roadEditorStore';
import {
    snapConstructionEndpoint,
    transactRoadConstruction,
} from './roadEditorTransaction';

describe('road editor transactions', () => {
    it('commits a straight road with stable source IDs', () => {
        const result = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );

        expect(result.status).toBe('valid');
        if (result.status !== 'valid') {
            return;
        }
        expect(Object.keys(result.candidate.nodes)).toEqual([
            'node-1',
            'node-2',
        ]);
        expect(Object.keys(result.candidate.segments)).toEqual(['segment-1']);
        expect(result.compilation.value.triangles).toHaveLength(2);
    });

    it('reuses explicitly snapped endpoint node IDs without creating duplicates', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const second = transactRoadConstruction(
            first.candidate,
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
            { x: 10, z: 10 },
            'local',
        );

        expect(second.status).toBe('valid');
        if (second.status !== 'valid') {
            return;
        }
        expect(second.candidate.segments['segment-2']?.startNodeId).toBe(
            'node-2',
        );
        expect(Object.keys(second.candidate.nodes)).toEqual([
            'node-1',
            'node-2',
            'node-3',
        ]);
    });

    it('creates a compiled crossing from a second road', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: -10, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }
        const second = transactRoadConstruction(
            first.candidate,
            { position: { x: 0, z: -10 } },
            { x: 0, z: 10 },
            'local',
        );

        expect(second.status).toBe('valid');
        if (second.status !== 'valid') {
            return;
        }
        expect(second.compilation.value.junctions[0]?.kind).toBe('crossing');
        expect(
            second.compilation.value.segments.flatMap((item) => item.pieces),
        ).toHaveLength(4);
    });

    it('does not snap a branch endpoint to an existing centerline', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: -10, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }
        const snapped = snapConstructionEndpoint(first.candidate, {
            x: 0.2,
            z: 0.1,
        });
        const second = transactRoadConstruction(
            first.candidate,
            snapped,
            { x: 0, z: 10 },
            'local',
        );

        expect(snapped).toEqual({ position: { x: 0.2, z: 0.1 } });
        expect(second.status).toBe('valid');
        if (second.status !== 'valid') {
            return;
        }
        expect(second.compilation.value.junctions).toEqual([]);
    });

    it('rejects zero-length construction without changing the source network', () => {
        const network = createEmptyRoadNetwork();
        const result = transactRoadConstruction(
            network,
            { position: { x: 0, z: 0 } },
            { x: 0, z: 0 },
            'local',
        );

        expect(result.status).toBe('rejected');
        if (result.status === 'rejected') {
            expect(result.diagnostics.map((item) => item.code)).toContain(
                'ZERO_LENGTH_SEGMENT',
            );
        }
        expect(network.segments).toEqual({});
        expect(Object.keys(result.candidate.segments)).toHaveLength(1);
    });
});
