import { afterEach, describe, expect, it } from 'vitest';
import { insertRoadSegment, type RoadNetwork } from '#/roads/network';
import {
    exportRoadNetworkJson,
    parseRoadNetworkJson,
    registerDevNetworkExport,
} from '#/state/devNetworkExport';
import { useRoadEditorStore } from '#/state/roadEditorStore';

describe('devNetworkExport', () => {
    afterEach(() => {
        delete window.traffitect;
    });

    it('serializes the current network so it can be restored exactly', () => {
        const result = insertRoadSegment(
            useRoadEditorStore.getState().network,
            null,
            { x: 0, z: 0 },
            null,
            { x: 10, z: 0 },
            'four-lane',
        );

        if (!result.success) {
            throw new Error(result.error);
        }

        useRoadEditorStore.setState({ network: result.network });

        const restored: RoadNetwork = JSON.parse(exportRoadNetworkJson());

        expect(restored).toEqual(result.network);
    });

    it('exposes the export function on window in development', () => {
        registerDevNetworkExport();

        expect(window.traffitect?.exportNetwork()).toBe(
            exportRoadNetworkJson(),
        );
    });

    it('parses an exported network with curved segments and signs', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'start', point: { x: 0, z: 0 } },
                { id: 'end', point: { x: 10, z: 0 } },
            ],
            segments: [
                {
                    controlPoint: { x: 5, z: 3 },
                    endNodeId: 'end',
                    id: 'curved',
                    profile: 'one-way-one-lane',
                    startNodeId: 'start',
                },
            ],
            trafficSigns: [
                {
                    headingRadians: 1,
                    id: 'traffic-sign:end:curved',
                    nodeId: 'end',
                    position: { x: 9, z: 0 },
                    segmentId: 'curved',
                    type: 'yield',
                },
            ],
        };

        expect(parseRoadNetworkJson(JSON.stringify(network))).toEqual(network);
    });

    it('round-trips semantic crosswalk overrides', () => {
        const network: RoadNetwork = {
            nodes: [
                { id: 'start', point: { x: 0, z: 0 } },
                { id: 'junction', point: { x: 10, z: 0 } },
            ],
            segments: [
                {
                    endNodeId: 'junction',
                    id: 'approach',
                    profile: 'two-lane',
                    startNodeId: 'start',
                },
            ],
            markingConfiguration: {
                crosswalks: [
                    {
                        mode: 'disabled',
                        nodeId: 'junction',
                        segmentId: 'approach',
                    },
                ],
                segmentCrosswalks: [
                    {
                        distanceAlongSegment: 4.25,
                        id: 'crosswalk:segment:approach:1',
                        segmentId: 'approach',
                    },
                ],
            },
            trafficSigns: [],
        };

        expect(parseRoadNetworkJson(JSON.stringify(network))).toEqual(network);
    });

    it('keeps older network files without marking configuration automatic', () => {
        const network: RoadNetwork = parseRoadNetworkJson(
            JSON.stringify({
                nodes: [
                    { id: 'start', point: { x: 0, z: 0 } },
                    { id: 'end', point: { x: 10, z: 0 } },
                ],
                segments: [
                    {
                        endNodeId: 'end',
                        id: 'road',
                        profile: 'two-lane',
                        startNodeId: 'start',
                    },
                ],
            }),
        );

        expect(network.markingConfiguration).toBeUndefined();
    });

    it('rejects a crosswalk override owned by an unrelated road segment', () => {
        expect(() =>
            parseRoadNetworkJson(
                JSON.stringify({
                    markingConfiguration: {
                        crosswalks: [
                            {
                                mode: 'disabled',
                                nodeId: 'start',
                                segmentId: 'other-road',
                            },
                        ],
                    },
                    nodes: [
                        { id: 'start', point: { x: 0, z: 0 } },
                        { id: 'end', point: { x: 10, z: 0 } },
                        { id: 'other-end', point: { x: 20, z: 0 } },
                    ],
                    segments: [
                        {
                            endNodeId: 'other-end',
                            id: 'other-road',
                            profile: 'two-lane',
                            startNodeId: 'end',
                        },
                    ],
                }),
            ),
        ).toThrow(
            "Crosswalk override 'start:other-road' does not own a road mouth.",
        );
    });

    it('rejects a segment that references an unknown node', () => {
        expect(() =>
            parseRoadNetworkJson(
                JSON.stringify({
                    nodes: [{ id: 'start', point: { x: 0, z: 0 } }],
                    segments: [
                        {
                            endNodeId: 'missing',
                            id: 'road',
                            profile: 'two-lane',
                            startNodeId: 'start',
                        },
                    ],
                }),
            ),
        ).toThrow("Segment 'road' references an unknown node.");
    });
});
