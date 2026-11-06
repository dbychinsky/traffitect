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
    resolveStableVariableRoadNetworkGeometry,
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

    it('keeps committed surfaces stable while a connected continuation is previewed', () => {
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

        const committedGeometry = resolveStableVariableRoadNetworkGeometry(
            firstRoad.network,
        );
        const preview = resolveVariableRoadPreview(firstRoad.network, {
            points: [{ x: 12, z: 0 }],
            startNodeId: firstRoad.segment.endNodeId,
            previewNodeId: null,
            previewPoint: { x: 12, z: 12 },
            isPreviewAngleSnapped: false,
        });

        expect(
            resolveStableVariableRoadNetworkGeometry(firstRoad.network),
        ).toEqual(committedGeometry);
        expect(preview.rejection).toBeNull();
        expect(preview.stableGeometry?.connections).toHaveLength(1);
        expect(preview.candidateNetwork?.segments[0]).toEqual(
            firstRoad.segment,
        );
        expect(preview.candidateNetwork?.segments[1].startNodeId).toBe(
            firstRoad.segment.endNodeId,
        );

        const committed = addRoadSegment(
            firstRoad.network,
            firstRoad.segment.endNodeId,
            { x: 12, z: 0 },
            null,
            { x: 12, z: 12 },
        );
        expect(committed.success).toBe(true);

        if (!committed.success) {
            return;
        }

        expect(preview.stableGeometry).toEqual(
            resolveStableVariableRoadNetworkGeometry(committed.network),
        );
    });

    it.each([45, 90, 133, 140, -90, -140])(
        'creates a local connection plan for a %d-degree turn',
        (angleDegrees) => {
            const angle: number = (angleDegrees * Math.PI) / 180;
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
                {
                    x: 12 + Math.cos(angle) * 12,
                    z: Math.sin(angle) * 12,
                },
            );
            expect(secondRoad.success).toBe(true);

            if (!secondRoad.success) {
                return;
            }

            const stableGeometry = resolveStableVariableRoadNetworkGeometry(
                secondRoad.network,
            );

            expect(stableGeometry.invalidConnections).toEqual([]);
            expect(stableGeometry.connections).toHaveLength(1);
            expect(stableGeometry.connections[0].affectedSegmentIds).toEqual([
                firstRoad.segment.id,
                secondRoad.segment.id,
            ]);
        },
    );

    it('keeps a straight continuation local without creating a transition', () => {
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
            { x: 24, z: 0 },
        );
        expect(secondRoad.success).toBe(true);

        if (!secondRoad.success) {
            return;
        }

        const stableGeometry = resolveStableVariableRoadNetworkGeometry(
            secondRoad.network,
        );
        expect(stableGeometry.connections).toEqual([]);
        expect(stableGeometry.invalidConnections).toEqual([]);
        expect(stableGeometry.surfaces).toHaveLength(2);
    });

    it('rejects a short sharp local connection without changing the network', () => {
        const firstRoad = addRoadSegment(
            createRoadNetwork(),
            null,
            { x: 0, z: 0 },
            null,
            { x: 5, z: 0 },
        );
        expect(firstRoad.success).toBe(true);

        if (!firstRoad.success) {
            return;
        }

        const before = firstRoad.network;
        const preview = resolveVariableRoadPreview(before, {
            points: [{ x: 5, z: 0 }],
            startNodeId: firstRoad.segment.endNodeId,
            previewNodeId: null,
            previewPoint: {
                x: 5 + Math.cos((140 * Math.PI) / 180) * 5,
                z: Math.sin((140 * Math.PI) / 180) * 5,
            },
            isPreviewAngleSnapped: false,
        });

        expect(preview.rejection?.reason).toBe('boundary-intersection');
        expect(before).toEqual(firstRoad.network);
    });

    it('keeps an existing connection unchanged when a second corner is added', () => {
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

        const before = resolveStableVariableRoadNetworkGeometry(
            secondRoad.network,
        );
        const thirdRoad = addRoadSegment(
            secondRoad.network,
            secondRoad.segment.endNodeId,
            { x: 12, z: 12 },
            null,
            { x: 0, z: 12 },
        );
        expect(thirdRoad.success).toBe(true);

        if (!thirdRoad.success) {
            return;
        }

        const after = resolveStableVariableRoadNetworkGeometry(
            thirdRoad.network,
        );
        expect(after.connections[0].transition).toEqual(
            before.connections[0].transition,
        );
        expect(
            after.surfaces.find(
                (surface) => surface.segmentId === firstRoad.segment.id,
            ),
        ).toEqual(
            before.surfaces.find(
                (surface) => surface.segmentId === firstRoad.segment.id,
            ),
        );
    });

    it('keeps disconnected road surfaces unchanged', () => {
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

        const disconnectedRoad = addRoadSegment(
            firstRoad.network,
            null,
            { x: 0, z: 8 },
            null,
            { x: 12, z: 8 },
        );
        expect(disconnectedRoad.success).toBe(true);

        if (!disconnectedRoad.success) {
            return;
        }

        const before = resolveStableVariableRoadNetworkGeometry(
            disconnectedRoad.network,
        );
        const connectedContinuation = addRoadSegment(
            disconnectedRoad.network,
            firstRoad.segment.endNodeId,
            { x: 12, z: 0 },
            null,
            { x: 12, z: -12 },
        );
        expect(connectedContinuation.success).toBe(true);

        if (!connectedContinuation.success) {
            return;
        }

        const after = resolveStableVariableRoadNetworkGeometry(
            connectedContinuation.network,
        );
        expect(
            after.surfaces.find(
                (surface) => surface.segmentId === disconnectedRoad.segment.id,
            ),
        ).toEqual(
            before.surfaces.find(
                (surface) => surface.segmentId === disconnectedRoad.segment.id,
            ),
        );
    });
});
