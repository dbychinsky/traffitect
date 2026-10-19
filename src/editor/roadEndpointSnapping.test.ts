import { describe, expect, it } from 'vitest';
import { evaluateCubicBezier } from '#/geometry/cubicBezier';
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

    it('finds a straight centerline interior target after endpoint candidates', () => {
        const network = {
            ...createEmptyRoadNetwork(),
            nodes: {
                start: { id: 'start', position: { x: -10, z: 0 } },
                end: { id: 'end', position: { x: 10, z: 0 } },
            },
            segments: {
                road: {
                    id: 'road',
                    startNodeId: 'start',
                    endNodeId: 'end',
                    profileId: 'local',
                },
            },
        };

        const snap = findNearestRoadEndpointSnap(
            network,
            { x: 0, y: 0 },
            (point) => ({ x: point.x, y: point.z }),
            1,
            { x: 0, z: 0 },
        );

        expect(snap).toMatchObject({
            kind: 'interior',
            segmentId: 'road',
            parameter: 0.5,
            position: { x: 0, z: 0 },
        });
    });

    it('projects a cubic interior target onto the curve instead of its endpoint chord', () => {
        const curve = {
            start: { x: -10, z: 0 },
            startControl: { x: -4, z: 8 },
            endControl: { x: 4, z: 8 },
            end: { x: 10, z: 0 },
        };
        const network = {
            ...createEmptyRoadNetwork(),
            nodes: {
                start: { id: 'start', position: curve.start },
                end: { id: 'end', position: curve.end },
            },
            segments: {
                road: {
                    id: 'road',
                    startNodeId: 'start',
                    endNodeId: 'end',
                    profileId: 'local',
                    geometry: {
                        kind: 'cubic-bezier' as const,
                        startControl: curve.startControl,
                        endControl: curve.endControl,
                    },
                },
            },
        };
        const point = evaluateCubicBezier(curve, 0.5);

        const snap = findNearestRoadEndpointSnap(
            network,
            { x: point.x, y: point.z },
            (projected) => ({ x: projected.x, y: projected.z }),
            1,
            point,
        );

        expect(snap).toMatchObject({
            kind: 'interior',
            segmentId: 'road',
        });
        if (snap?.kind !== 'interior') {
            return;
        }
        expect(snap.parameter).toBeCloseTo(0.5, 3);
        expect(snap.position.x).toBeCloseTo(point.x, 4);
        expect(snap.position.z).toBeCloseTo(point.z, 4);
    });

    it('marks a centerline target near an endpoint as invalid instead of splitting it', () => {
        const network = {
            ...createEmptyRoadNetwork(),
            nodes: {
                start: { id: 'start', position: { x: -10, z: 0 } },
                end: { id: 'end', position: { x: 10, z: 0 } },
            },
            segments: {
                road: {
                    id: 'road',
                    startNodeId: 'start',
                    endNodeId: 'end',
                    profileId: 'local',
                },
            },
        };

        const snap = findNearestRoadEndpointSnap(
            network,
            { x: -9.5, y: 0 },
            (point) => ({ x: point.x, y: point.z }),
            0.1,
            { x: -9.5, z: 0 },
        );

        expect(snap).toMatchObject({
            kind: 'invalid',
            segmentId: 'road',
            reason: 'near-endpoint',
        });
    });
});
