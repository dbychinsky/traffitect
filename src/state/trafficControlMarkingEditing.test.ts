import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_MAP_SETTINGS } from '#/config/regions/regionConfig';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import {
    getTrafficControlMarkingOverride,
    type TrafficControlMarkingApproach,
    type TrafficControlMarkingType,
} from '#/roads/markings/roadMarkingConfiguration';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import {
    findTrafficControlMarkingSelection,
    type TrafficControlMarkingSelection,
} from '#/roads/markings/trafficControlMarkingPlacement';
import type { RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import {
    createTrafficSignId,
    setTrafficSign,
    type TrafficSignType,
} from '#/roads/trafficSigns';
import { buildMapCrosswalks } from '#/scene/roads/mapCrosswalks';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    createApproachAnchorAtDistance,
    createTrafficSignPlacements,
} from '#/traffic/signs/trafficSignPlacement';

const SIDE_APPROACH: TrafficControlMarkingApproach = {
    nodeId: 'junction',
    segmentId: 'side-north',
};

describe('STOP and YIELD marking editing', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            mapSettings: DEFAULT_MAP_SETTINGS,
            network: PERPENDICULAR_T_JUNCTION_NETWORK,
            undoStack: [],
            redoStack: [],
            crosswalkEditMode: null,
            trafficSignEditMode: null,
            trafficControlMarkingEditMode: null,
            hoveredTrafficControlMarking: null,
            selectedTrafficControlMarkingApproach: null,
        });
    });

    it('places a standalone STOP line as one undoable action', () => {
        const editor = useRoadEditorStore.getState();

        editor.selectTrafficControlMarkingEditMode({
            action: 'place',
            type: 'stop-line',
        });
        editor.editTrafficControlMarking(select(1.2, 'stop-line'));

        expect(getOverride()).toMatchObject({
            mode: 'custom',
            type: 'stop-line',
        });
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(1);

        useRoadEditorStore.getState().undo();
        expect(getOverride()).toBeNull();

        useRoadEditorStore.getState().redo();
        expect(getOverride()).toMatchObject({ mode: 'custom' });
    });

    it('rejects an invalid placement without a history entry', () => {
        const editor = useRoadEditorStore.getState();

        editor.selectTrafficControlMarkingEditMode({
            action: 'place',
            type: 'stop-line',
        });
        editor.editTrafficControlMarking(select(0.05, 'stop-line'));

        expect(getOverride()).toBeNull();
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(0);
    });

    it('disables the marking of a sign and restores automatic behavior', () => {
        useRoadEditorStore.setState({ network: withSign('stop') });
        const editor = useRoadEditorStore.getState();

        editor.selectTrafficControlMarkingEditMode({
            action: 'remove',
            type: 'stop-line',
        });
        editor.editTrafficControlMarking(select(1.2, 'stop-line'));

        expect(getOverride()).toEqual({
            mode: 'disabled',
            nodeId: SIDE_APPROACH.nodeId,
            segmentId: SIDE_APPROACH.segmentId,
        });
        expect(useRoadEditorStore.getState().network.trafficSigns).toHaveLength(
            1,
        );

        useRoadEditorStore.getState().selectTrafficControlMarkingEditMode({
            action: 'restore',
            type: 'stop-line',
        });
        useRoadEditorStore
            .getState()
            .editTrafficControlMarking(select(1.2, 'stop-line'));

        expect(getOverride()).toBeNull();
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(2);
    });

    it('does not remove a marking of the other type', () => {
        useRoadEditorStore.setState({ network: withSign('yield') });
        const editor = useRoadEditorStore.getState();

        editor.selectTrafficControlMarkingEditMode({
            action: 'remove',
            type: 'stop-line',
        });
        editor.editTrafficControlMarking(select(1.2, 'stop-line'));

        expect(getOverride()).toBeNull();
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(0);
    });

    it('moves an automatic marking in two clicks with one history entry', () => {
        useRoadEditorStore.setState({ network: withSign('yield') });
        const editor = useRoadEditorStore.getState();

        editor.selectTrafficControlMarkingEditMode({
            action: 'move',
            type: 'yield-line',
        });
        editor.editTrafficControlMarking(select(0.9, 'yield-line'));

        expect(
            useRoadEditorStore.getState().selectedTrafficControlMarkingApproach,
        ).toEqual(SIDE_APPROACH);
        expect(getOverride()).toBeNull();

        useRoadEditorStore
            .getState()
            .editTrafficControlMarking(
                select(1.3, 'yield-line', SIDE_APPROACH),
            );

        const override = getOverride();

        expect(
            override?.mode === 'custom' && override.distanceFromJunction,
        ).toBeCloseTo(1.3, 1);
        expect(
            useRoadEditorStore.getState().selectedTrafficControlMarkingApproach,
        ).toBeNull();
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(1);
    });

    it('drops a picked-up marking without changing the network', () => {
        useRoadEditorStore.setState({ network: withSign('stop') });
        const editor = useRoadEditorStore.getState();

        editor.selectTrafficControlMarkingEditMode({
            action: 'move',
            type: 'stop-line',
        });
        editor.editTrafficControlMarking(select(0.9, 'stop-line'));
        useRoadEditorStore.getState().cancelTrafficControlMarkingSelection();

        expect(
            useRoadEditorStore.getState().selectedTrafficControlMarkingApproach,
        ).toBeNull();
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(0);
    });

    it('deletes a standalone custom marking instead of disabling it', () => {
        const editor = useRoadEditorStore.getState();

        editor.selectTrafficControlMarkingEditMode({
            action: 'place',
            type: 'yield-line',
        });
        editor.editTrafficControlMarking(select(1.2, 'yield-line'));
        useRoadEditorStore.getState().selectTrafficControlMarkingEditMode({
            action: 'remove',
            type: 'yield-line',
        });
        useRoadEditorStore
            .getState()
            .editTrafficControlMarking(select(1.2, 'yield-line'));

        expect(getOverride()).toBeNull();
        expect(
            useRoadEditorStore.getState().network.markingConfiguration,
        ).toBeUndefined();
    });

    it('ends marking editing when another editor tool starts', () => {
        const editor = useRoadEditorStore.getState();

        editor.selectTrafficControlMarkingEditMode({
            action: 'place',
            type: 'stop-line',
        });
        useRoadEditorStore
            .getState()
            .selectCrosswalkEditMode('place-crosswalk');

        expect(
            useRoadEditorStore.getState().trafficControlMarkingEditMode,
        ).toBeNull();
    });
});

function getOverride() {
    return getTrafficControlMarkingOverride(
        useRoadEditorStore.getState().network,
        SIDE_APPROACH,
    );
}

function withSign(type: TrafficSignType): RoadNetwork {
    const network: RoadNetwork = PERPENDICULAR_T_JUNCTION_NETWORK;
    const placement = createTrafficSignPlacements(
        network,
        buildLaneGraph(network),
    ).find(
        (candidate) =>
            candidate.nodeId === SIDE_APPROACH.nodeId &&
            candidate.segmentId === SIDE_APPROACH.segmentId,
    );

    if (placement === undefined) {
        throw new Error('Missing sign placement.');
    }

    const result = setTrafficSign(network, {
        ...placement,
        id: createTrafficSignId(SIDE_APPROACH),
        type,
    });

    if (!result.success) {
        throw new Error(result.error);
    }

    return result.network;
}

/**
 * Selects the side approach with the pointer at a distance from its junction.
 */
function select(
    distanceFromJunction: number,
    type: TrafficControlMarkingType,
    fixedApproach: TrafficControlMarkingApproach | null = null,
): TrafficControlMarkingSelection {
    const network: RoadNetwork = useRoadEditorStore.getState().network;
    const graph = buildLaneGraph(network);
    const anchor = createApproachAnchorAtDistance(
        graph,
        SIDE_APPROACH,
        distanceFromJunction,
    );

    if (anchor === null) {
        throw new Error('Missing approach anchor.');
    }

    const selection = findTrafficControlMarkingSelection(
        network,
        graph,
        buildMapCrosswalks(
            network,
            createRoadRenderLayout(network),
            graph,
            DEFAULT_ROAD_MARKING_STANDARD,
        ),
        DEFAULT_ROAD_MARKING_STANDARD,
        anchor.center,
        type,
        fixedApproach,
    );

    if (selection === null) {
        throw new Error('Expected an approach selection.');
    }

    return selection;
}
