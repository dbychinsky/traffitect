import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import { createStartingFleet } from '#/roadService/serviceVehicles';
import { createRoadNetwork, insertRoadSegment } from '#/roads/network';
import {
    applyDepotTool,
    finishDepotWork,
    useDepotPlacementPreview,
    useWorkZonePreview,
} from '#/state/depotActions';
import { useDepotToolStore } from '#/state/depotToolStore';
import { useRoadEditorStore } from '#/state/roadEditorStore';

describe('depot tool', () => {
    beforeEach(() => {
        const result = insertRoadSegment(
            createRoadNetwork(),
            null,
            { x: -20, z: 0 },
            null,
            { x: 20, z: 0 },
            'two-lane',
        );
        if (!result.success) throw new Error(result.error);
        useRoadEditorStore.setState({
            depots: [],
            network: result.network,
            redoStack: [],
            undoStack: [],
        });
        useDepotToolStore.getState().activate('place');
    });

    it('places a depot without changing the road network', () => {
        const { network } = editor();
        applyDepotTool({ x: 0, z: 4 });

        expect(editor().depots.map(({ id }) => id)).toEqual(['depot-1']);
        expect(editor().depots[0].vehicles).toEqual(
            createStartingFleet('depot-1'),
        );
        expect(editor().network).toBe(network);
        expect(useDepotToolStore.getState().targetPoint).toBeNull();
    });

    it('rejects an invalid place without a history entry', () => {
        applyDepotTool({ x: 0, z: 30 });

        expect(editor().depots).toEqual([]);
        expect(editor().undoStack).toEqual([]);
    });

    it('undoes and redoes depots and roads in one order', () => {
        applyDepotTool({ x: 0, z: 4 });
        const placed = editor().depots;
        editor().activateRoadTool();
        editor().placeRoadPoint({ x: -20, z: -20 });
        editor().placeRoadPoint({ x: 0, z: -20 });
        expect(editor().network.segments).toHaveLength(2);
        useDepotToolStore.getState().activate('remove');
        applyDepotTool({ x: 0, z: 4 });
        expect(editor().depots).toEqual([]);

        editor().undo();
        expect(editor().depots).toBe(placed);
        expect(editor().network.segments).toHaveLength(2);
        editor().undo();
        expect(editor().depots).toBe(placed);
        expect(editor().network.segments).toHaveLength(1);
        editor().undo();
        expect(editor().depots).toEqual([]);
        editor().redo();
        editor().redo();
        editor().redo();
        expect(editor().depots).toEqual([]);
        expect(editor().network.segments).toHaveLength(2);
    });

    it('removes only the depot under the pointer', () => {
        applyDepotTool({ x: -8, z: 4 });
        applyDepotTool({ x: 8, z: 4 });
        useDepotToolStore.getState().activate('remove');
        applyDepotTool({ x: 0, z: 4 });
        expect(editor().depots).toHaveLength(2);
        applyDepotTool({ x: -8, z: 4 });
        expect(editor().depots.map(({ id }) => id)).toEqual(['depot-2']);

        // A free identifier is reused, but never one in use.
        useDepotToolStore.getState().activate('place');
        applyDepotTool({ x: -8, z: 4 });
        expect(editor().depots.map(({ id }) => id)).toEqual([
            'depot-2',
            'depot-1',
        ]);
    });

    it('updates the preview after rotation and map edits', () => {
        const { result } = renderHook(() => useDepotPlacementPreview());
        expect(result.current).toBeNull();
        act(() => useDepotToolStore.getState().setTargetPoint({ x: 0, z: 4 }));
        expect(result.current?.error).toBeNull();
        act(() => useDepotToolStore.getState().rotate(6));
        expect(result.current?.error).toBe('no-road-access');
        act(() => useDepotToolStore.getState().resetRotation());
        act(() => editor().replaceNetwork(createRoadNetwork()));
        expect(result.current?.error).toBe('no-road-access');
    });

    it('sends a service car to a work zone and returns it', () => {
        applyDepotTool({ x: 0, z: 4 });
        const [depot] = editor().depots;
        const { network } = editor();
        const { result } = renderHook(() => useWorkZonePreview());
        act(() => useDepotToolStore.getState().activate('work-zone'));

        act(() => useDepotToolStore.getState().setTargetPoint({ x: 0, z: 1 }));
        expect(result.current).not.toBeNull();
        act(() => applyDepotTool({ x: 0, z: 1.2 }));
        expect(editor().depots[0]).toBe(depot);

        act(() => applyDepotTool({ x: 10, z: 2 }));
        expect(states()).toEqual([
            'working',
            'parked',
            'parked',
            'parked',
            'parked',
        ]);
        expect(editor().network).toBe(network);

        // The busy car offers no other place.
        const [busy] = editor().depots;
        act(() =>
            useDepotToolStore.getState().setTargetPoint({ x: -10, z: 2 }),
        );
        expect(result.current).toBeNull();
        act(() => applyDepotTool({ x: -10, z: 2 }));
        expect(editor().depots[0]).toBe(busy);

        act(() => finishDepotWork('depot-1'));
        expect(editor().depots).toEqual([depot]);
        const { undoStack } = editor();
        act(() => finishDepotWork('depot-1'));
        expect(editor().undoStack).toBe(undoStack);
        act(() => editor().undo());
        expect(states()[0]).toBe('working');
        act(() => editor().undo());
        expect(states()[0]).toBe('parked');
    });

    it('uses the depot that the player selects', () => {
        applyDepotTool({ x: -8, z: 4 });
        applyDepotTool({ x: 8, z: 4 });
        useDepotToolStore.getState().activate('work-zone');
        applyDepotTool({ x: 8, z: 4 });
        applyDepotTool({ x: 0, z: -2 });

        expect(
            editor().depots.map(({ vehicles }) => vehicles[0].state),
        ).toEqual(['parked', 'working']);
    });

    it('keeps Sandbox depots apart from a scenario', () => {
        applyDepotTool({ x: 0, z: 4 });
        const sandboxDepots = editor().depots;
        useGameModeStore.getState().loadScenario(NORTH_VILLAGE);
        expect(editor().depots).toEqual([]);

        useGameModeStore.getState().returnToSandbox();
        expect(editor().depots).toBe(sandboxDepots);
        expect(editor().undoStack).toHaveLength(1);
    });
});

function states() {
    return editor().depots[0].vehicles.map(({ state }) => state);
}

function editor() {
    return useRoadEditorStore.getState();
}
