import { describe, expect, it } from 'vitest';
import {
    addRoadSegment,
    createRoadNetwork,
    type RoadNetwork,
} from '#/roads/network';
import {
    createVariableRoadPreviewNetwork,
    isVariableRoadNetworkGeometryValid,
    resolveVariableRoadNetworkGeometry,
    resolveVariableRoadPreview,
} from './networkGeometry';

describe('variable road network geometry', () => {
    it('resolves a connected 90-degree chain without endpoint caps at the corner', () => {
        const firstRoad = addRoadSegment(
            createRoadNetwork(),
            null,
            { x: 0, z: 0 },
            null,
            { x: 12, z: 0 },
        );

        expect(firstRoad.success).toBe(true);

        if (!firstRoad.success) {
            return;
        }

        const secondRoad = addRoadSegment(
            firstRoad.network,
            firstRoad.segment.endNodeId,
            { x: 12, z: 0 },
            null,
            { x: 12, z: 12 },
        );

        expect(secondRoad.success).toBe(true);

        if (!secondRoad.success) {
            return;
        }

        const geometry = resolveVariableRoadNetworkGeometry(secondRoad.network);

        expect(geometry.invalidItems).toEqual([]);
        expect(geometry.items).toHaveLength(1);
        expect(geometry.items[0].chain.nodeIds).toEqual([
            firstRoad.segment.startNodeId,
            firstRoad.segment.endNodeId,
            secondRoad.segment.endNodeId,
        ]);
        expect(geometry.items[0].chain.hasStartCap).toBe(true);
        expect(geometry.items[0].chain.hasEndCap).toBe(true);
    });

    it('creates a preview network without mutating committed topology', () => {
        const network: RoadNetwork = createRoadNetwork();
        const previewNetwork = createVariableRoadPreviewNetwork(network, {
            points: [{ x: 0, z: 0 }],
            startNodeId: null,
            previewNodeId: null,
            previewPoint: { x: 12, z: 0 },
            isPreviewAngleSnapped: false,
        });

        expect(network).toEqual(createRoadNetwork());
        expect(previewNetwork?.segments).toHaveLength(1);
    });

    it('produces the same geometry input for preview and committed endpoint reuse', () => {
        const firstRoad = addRoadSegment(
            createRoadNetwork(),
            null,
            { x: 0, z: 0 },
            null,
            { x: 12, z: 0 },
        );

        expect(firstRoad.success).toBe(true);

        if (!firstRoad.success) {
            return;
        }

        const draft = {
            points: [{ x: 12, z: 0 }],
            startNodeId: firstRoad.segment.endNodeId,
            previewNodeId: null,
            previewPoint: { x: 12, z: 12 },
            isPreviewAngleSnapped: false,
        } as const;
        const previewNetwork = createVariableRoadPreviewNetwork(
            firstRoad.network,
            draft,
        );
        const committedRoad = addRoadSegment(
            firstRoad.network,
            firstRoad.segment.endNodeId,
            { x: 12, z: 0 },
            null,
            { x: 12, z: 12 },
        );

        expect(previewNetwork).toEqual(
            committedRoad.success ? committedRoad.network : null,
        );

        if (previewNetwork === null || !committedRoad.success) {
            return;
        }

        expect(resolveVariableRoadNetworkGeometry(previewNetwork)).toEqual(
            resolveVariableRoadNetworkGeometry(committedRoad.network),
        );
    });

    it('rejects a short connected corner before commit validation', () => {
        const firstRoad = addRoadSegment(
            createRoadNetwork(),
            null,
            { x: 0, z: 0 },
            null,
            { x: 4, z: 0 },
        );

        expect(firstRoad.success).toBe(true);

        if (!firstRoad.success) {
            return;
        }

        const secondRoad = addRoadSegment(
            firstRoad.network,
            firstRoad.segment.endNodeId,
            { x: 4, z: 0 },
            null,
            { x: 0.93, z: 2.35 },
        );

        expect(secondRoad.success).toBe(true);

        if (!secondRoad.success) {
            return;
        }

        expect(isVariableRoadNetworkGeometryValid(secondRoad.network)).toBe(
            false,
        );
    });

    it('keeps the candidate network and reports the geometric rejection reason', () => {
        const firstRoad = addRoadSegment(
            createRoadNetwork(),
            null,
            { x: 0, z: 0 },
            null,
            { x: 4, z: 0 },
        );

        expect(firstRoad.success).toBe(true);

        if (!firstRoad.success) {
            return;
        }

        const preview = resolveVariableRoadPreview(firstRoad.network, {
            points: [{ x: 4, z: 0 }],
            startNodeId: firstRoad.segment.endNodeId,
            previewNodeId: null,
            previewPoint: { x: 0.93, z: 2.35 },
            isPreviewAngleSnapped: false,
        });

        expect(preview.candidateNetwork?.segments).toHaveLength(2);
        expect(preview.rejection?.reason).toBe('boundary-intersection');
    });

    it('reports an invalid topology rejection without a candidate network', () => {
        const firstRoad = addRoadSegment(
            createRoadNetwork(),
            null,
            { x: 0, z: 0 },
            null,
            { x: 12, z: 0 },
        );

        expect(firstRoad.success).toBe(true);

        if (!firstRoad.success) {
            return;
        }

        const preview = resolveVariableRoadPreview(firstRoad.network, {
            points: [{ x: 12, z: 0 }],
            startNodeId: firstRoad.segment.endNodeId,
            previewNodeId: firstRoad.segment.startNodeId,
            previewPoint: { x: 0, z: 0 },
            isPreviewAngleSnapped: false,
        });

        expect(preview.candidateNetwork).toBeNull();
        expect(preview.rejection?.reason).toBe('invalid-topology');
    });

    it('rejects non-finite preview coordinates before rendering geometry', () => {
        const preview = resolveVariableRoadPreview(createRoadNetwork(), {
            points: [{ x: 0, z: 0 }],
            startNodeId: null,
            previewNodeId: null,
            previewPoint: { x: Number.NaN, z: 4 },
            isPreviewAngleSnapped: false,
        });

        expect(preview.candidateNetwork).toBeNull();
        expect(preview.rejection?.reason).toBe('invalid-topology');
    });
});
