import { describe, expect, it } from 'vitest';
import type { RoadNetwork } from '#/geometry/roadGeometryTypes';
import { pickRoadSegment, selectionTolerance } from './roadSelection';

const crossingNetwork: RoadNetwork = {
    nodes: {
        west: { id: 'west', position: { x: -10, z: 0 } },
        east: { id: 'east', position: { x: 10, z: 0 } },
        south: { id: 'south', position: { x: 0, z: -10 } },
        north: { id: 'north', position: { x: 0, z: 10 } },
    },
    segments: {
        vertical: {
            id: 'vertical',
            startNodeId: 'south',
            endNodeId: 'north',
            profileId: 'local',
        },
        horizontal: {
            id: 'horizontal',
            startNodeId: 'west',
            endNodeId: 'east',
            profileId: 'local',
        },
    },
    profiles: { local: { id: 'local', width: 2 } },
};

describe('road selection', () => {
    it('selects a source segment with a stable ID tie-break at a crossing', () => {
        expect(pickRoadSegment(crossingNetwork, { x: 0, z: 0 }, 0.5)).toEqual({
            segmentId: 'horizontal',
            distance: 0,
        });
    });

    it('uses practical zoom-aware world tolerances', () => {
        expect(selectionTolerance(4)).toBe(0.25);
        expect(selectionTolerance(20)).toBe(0.5);
        expect(selectionTolerance(100)).toBe(1.5);
        expect(
            pickRoadSegment(
                crossingNetwork,
                { x: 5, z: 0.4 },
                selectionTolerance(20),
            ),
        ).toEqual({ segmentId: 'horizontal', distance: 0.4 });
    });

    it('does not select a source segment outside the hit tolerance', () => {
        expect(
            pickRoadSegment(crossingNetwork, { x: 5, z: 1 }, 0.5),
        ).toBeUndefined();
    });

    it('picks a cubic road by its actual centerline instead of its chord', () => {
        const curveNetwork: RoadNetwork = {
            nodes: {
                start: { id: 'start', position: { x: 0, z: 0 } },
                end: { id: 'end', position: { x: 10, z: 0 } },
            },
            segments: {
                curve: {
                    id: 'curve',
                    startNodeId: 'start',
                    endNodeId: 'end',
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

        expect(
            pickRoadSegment(curveNetwork, { x: 5, z: 6 }, 0.1),
        ).toMatchObject({
            segmentId: 'curve',
        });
        expect(
            pickRoadSegment(curveNetwork, { x: 5, z: 6 }, 0.1)?.distance,
        ).toBeLessThan(0.001);
    });
});
