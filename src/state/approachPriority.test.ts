import { afterEach, describe, expect, it } from 'vitest';
import type { RoadNetwork, RoadSegment } from '#/roads/network';
import { getApproachControls } from '#/roads/markings/roadMarkingConfiguration';
import { buildTrafficControlMarkings } from '#/roads/markings/trafficControlMarkings';
import { getRoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { createTrafficSignPlacements } from '#/traffic/signs/trafficSignPlacement';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import { assignApproachPriority } from '#/state/approachPriorityActions';
import { findApproachPrioritySelection } from '#/state/approachPrioritySelection';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    exportRoadNetworkJson,
    parseRoadNetworkJson,
} from '#/state/devNetworkExport';

describe('approach priority', () => {
    afterEach(() => {
        useApproachPriorityStore.getState().deactivate();
        useRoadEditorStore.setState({
            network: { nodes: [], segments: [], trafficSigns: [] },
            undoStack: [],
            redoStack: [],
        });
    });

    it('selects a junction and incoming road approach directly', () => {
        const network = createNetwork();
        const graph = buildLaneGraph(network);
        expect(
            findApproachPrioritySelection(network, graph, null, { x: 0, z: 0 }),
        ).toEqual({ kind: 'junction', nodeId: 'center' });
        const approach = createTrafficSignPlacements(network, graph).find(
            (item) =>
                item.nodeId === 'center' && item.segmentId === 'west-road',
        );
        if (approach === undefined) throw new Error('Expected west approach.');
        expect(
            findApproachPrioritySelection(
                network,
                graph,
                'center',
                approach.position,
            ),
        ).toEqual({ kind: 'approach', segmentId: 'west-road' });
    });

    it.each([
        ['stop', 'stop'],
        ['yield', 'yield'],
    ] as const)(
        'assigns %s and generates matching sign presentation',
        (control, signType) => {
            const network = createNetwork();
            useRoadEditorStore.setState({
                network,
                undoStack: [],
                redoStack: [],
            });
            useApproachPriorityStore.setState({
                isActive: true,
                nodeId: 'center',
                segmentId: 'west-road',
            });
            assignApproachPriority(control);
            const updated = useRoadEditorStore.getState().network;
            expect(getApproachControls(updated)).toContainEqual({
                control,
                nodeId: 'center',
                segmentId: 'west-road',
            });
            expect(updated.trafficSigns).toContainEqual(
                expect.objectContaining({
                    type: signType,
                    nodeId: 'center',
                    segmentId: 'west-road',
                }),
            );
            expect(
                buildTrafficControlMarkings(
                    buildLaneGraph(updated),
                    updated.trafficSigns ?? [],
                    getRoadMarkingStandard('US'),
                ).map((marking) => marking.kind),
            ).toContain(control === 'stop' ? 'stop-line' : 'yield-line');
            useRoadEditorStore.getState().undo();
            expect(useRoadEditorStore.getState().network).toBe(network);
        },
    );

    it('restores Auto and removes generated sign presentation', () => {
        const network = createNetwork();
        useRoadEditorStore.setState({ network, undoStack: [], redoStack: [] });
        useApproachPriorityStore.setState({
            isActive: true,
            nodeId: 'center',
            segmentId: 'west-road',
        });
        assignApproachPriority('stop');
        assignApproachPriority(null);
        expect(
            getApproachControls(useRoadEditorStore.getState().network),
        ).toEqual([]);
        expect(useRoadEditorStore.getState().network.trafficSigns).toEqual([]);
        useRoadEditorStore.getState().undo();
        expect(useRoadEditorStore.getState().network.trafficSigns).toHaveLength(
            1,
        );
    });

    it('keeps manual sign tools synchronized with the shared approach control', () => {
        const network = createNetwork();
        useRoadEditorStore.setState({ network, undoStack: [], redoStack: [] });
        const placement = createTrafficSignPlacements(
            network,
            buildLaneGraph(network),
        ).find(
            (item) =>
                item.nodeId === 'center' && item.segmentId === 'west-road',
        );
        if (placement === undefined) throw new Error('Expected west approach.');
        useRoadEditorStore.getState().selectTrafficSignMode('yield');
        useRoadEditorStore.getState().placeTrafficSign({
            ...placement,
            distance: 0,
        });
        expect(
            getApproachControls(useRoadEditorStore.getState().network),
        ).toContainEqual({
            control: 'yield',
            nodeId: 'center',
            segmentId: 'west-road',
        });
    });

    it('migrates legacy signs during JSON import and preserves their placement', () => {
        const legacyNetwork: RoadNetwork = {
            ...createNetwork(),
            trafficSigns: [
                {
                    id: 'old-sign',
                    type: 'yield',
                    nodeId: 'center',
                    segmentId: 'west-road',
                    headingRadians: 0.7,
                    position: { x: -1.4, z: 0.8 },
                },
            ],
        };
        const imported = parseRoadNetworkJson(JSON.stringify(legacyNetwork));
        expect(getApproachControls(imported)).toContainEqual({
            control: 'yield',
            nodeId: 'center',
            segmentId: 'west-road',
        });
        expect(imported.trafficSigns?.[0]).toMatchObject({
            headingRadians: 0.7,
            position: { x: -1.4, z: 0.8 },
        });
        useRoadEditorStore.setState({ network: imported });
        expect(parseRoadNetworkJson(exportRoadNetworkJson())).toEqual(imported);
    });
});

function createNetwork(): RoadNetwork {
    const segment = (
        id: string,
        startNodeId: string,
        endNodeId: string,
    ): RoadSegment => ({
        id,
        startNodeId,
        endNodeId,
        profile: 'four-lane',
    });
    return {
        nodes: [
            { id: 'west', point: { x: -10, z: 0 } },
            { id: 'center', point: { x: 0, z: 0 } },
            { id: 'east', point: { x: 10, z: 0 } },
            { id: 'north', point: { x: 0, z: 10 } },
            { id: 'south', point: { x: 0, z: -10 } },
        ],
        segments: [
            segment('west-road', 'west', 'center'),
            segment('east-road', 'center', 'east'),
            segment('north-road', 'center', 'north'),
            segment('south-road', 'center', 'south'),
        ],
    };
}
