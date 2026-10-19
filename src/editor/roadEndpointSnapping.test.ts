import { describe, expect, it } from 'vitest';
import { createEmptyRoadNetwork } from '#/state/roadEditorStore';
import {
    findNearestRoadEndpointSnap,
    ROAD_ENDPOINT_SNAP_RADIUS_PX,
} from './roadEndpointSnapping';

describe('road endpoint snapping', () => {
    it('uses referenced endpoints only and selects the nearest screen position', () => {
        const network = {
            ...createEmptyRoadNetwork(),
            nodes: {
                left: { id: 'left', position: { x: 0, z: 0 } },
                right: { id: 'right', position: { x: 10, z: 0 } },
                orphan: { id: 'orphan', position: { x: 5, z: 5 } },
            },
            segments: {
                road: {
                    id: 'road',
                    startNodeId: 'left',
                    endNodeId: 'right',
                    profileId: 'local',
                },
            },
        };

        const snap = findNearestRoadEndpointSnap(
            network,
            { x: 100, y: 100 },
            (point) => ({ x: point.x * 10, y: point.z * 10 }),
            ROAD_ENDPOINT_SNAP_RADIUS_PX,
        );

        expect(snap).toBeUndefined();
        expect(
            findNearestRoadEndpointSnap(network, { x: 1, y: 1 }, (point) => ({
                x: point.x * 10,
                y: point.z * 10,
            }))?.nodeId,
        ).toBe('left');
    });

    it('uses a stable node ID tie-break and a zoom-independent pixel radius', () => {
        const network = {
            ...createEmptyRoadNetwork(),
            nodes: {
                'node-b': { id: 'node-b', position: { x: 0, z: 0 } },
                'node-a': { id: 'node-a', position: { x: 2, z: 0 } },
            },
            segments: {
                first: {
                    id: 'first',
                    startNodeId: 'node-b',
                    endNodeId: 'node-a',
                    profileId: 'local',
                },
            },
        };
        const projection = (point: {
            readonly x: number;
            readonly z: number;
        }) => ({
            x: point.x,
            y: point.z,
        });

        expect(
            findNearestRoadEndpointSnap(network, { x: 1, y: 0 }, projection)
                ?.nodeId,
        ).toBe('node-a');
        expect(
            findNearestRoadEndpointSnap(network, { x: 16, y: 0 }, projection)
                ?.nodeId,
        ).toBe('node-a');
        expect(
            findNearestRoadEndpointSnap(network, { x: 17, y: 0 }, projection)
                ?.nodeId,
        ).toBeUndefined();
    });
});
