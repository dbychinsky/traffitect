import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { NORTH_VILLAGE } from '#/gameplay/northVillage';
import { createStartingFleet } from '#/roadService/serviceVehicles';
import { createRoadNetwork, insertRoadSegment } from '#/roads/network';
import { applyDepotTool, useDepotPlacementPreview } from '#/state/depotActions';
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

function editor() {
    return useRoadEditorStore.getState();
}
