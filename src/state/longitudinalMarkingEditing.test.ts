import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_MAP_SETTINGS } from '#/config/regions/regionConfig';
import {
    findLongitudinalMarkingSelection,
    type LongitudinalMarkingLine,
    type LongitudinalMarkingSelection,
} from '#/roads/markings/longitudinalMarkingPlacement';
import {
    applyLongitudinalMarkingEdit,
    getLongitudinalMarkingOverrides,
} from '#/roads/markings/roadMarkingConfiguration';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import type { RoadNetwork } from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import { DEFAULT_LONGITUDINAL_MARKING_TOOL_SETTINGS } from '#/state/longitudinalMarkingEditing';

const ROAD: RoadNetwork = {
    nodes: [
        { id: 'a', point: { x: 0, z: 0 } },
        { id: 'b', point: { x: 12, z: 0 } },
    ],
    segments: [
        { endNodeId: 'b', id: 'road', profile: 'two-lane', startNodeId: 'a' },
    ],
};

describe('longitudinal marking selection', () => {
    it('selects the centre line and each road edge by their logical position', () => {
        expect(select({ x: 6, z: 0.05 })).toMatchObject({
            boundary: 'center',
            role: 'opposing-direction-divider',
        });
        expect(select({ x: 6, z: -0.5 })?.boundary).toBe('edge:left');
        expect(select({ x: 6, z: 0.5 })?.boundary).toBe('edge:right');
        expect(select({ x: 6, z: 0.05 })?.distanceAlongSegment).toBeCloseTo(
            6,
            6,
        );
        expect(select({ x: 6, z: 3 })).toBeNull();
    });

    it('keeps a disabled line selectable', () => {
        const disabled = applyLongitudinalMarkingEdit(ROAD, {
            boundary: 'center',
            configuration: { pattern: 'disabled' },
            endDistance: 12,
            role: 'opposing-direction-divider',
            segmentId: 'road',
            startDistance: 0,
        });

        expect(
            disabled === null
                ? null
                : select({ x: 6, z: 0.05 }, disabled)?.boundary,
        ).toBe('center');
    });

    it('keeps the second section point on the line of the first point', () => {
        const fixed: LongitudinalMarkingLine = {
            boundary: 'center',
            segmentId: 'road',
        };

        expect(select({ x: 9, z: 0.5 }, ROAD, fixed)).toMatchObject({
            boundary: 'center',
            distanceAlongSegment: 9,
        });
    });
});

describe('longitudinal marking editing', () => {
    beforeEach(() => {
        useRoadEditorStore.setState({
            mapSettings: DEFAULT_MAP_SETTINGS,
            network: ROAD,
            undoStack: [],
            redoStack: [],
            isLongitudinalMarkingToolActive: false,
            longitudinalMarkingSettings:
                DEFAULT_LONGITUDINAL_MARKING_TOOL_SETTINGS,
            hoveredLongitudinalMarking: null,
            longitudinalMarkingAnchor: null,
        });
        useRoadEditorStore.getState().selectLongitudinalMarkingTool(true);
    });

    it('replaces a whole segment line with one undoable click', () => {
        useRoadEditorStore
            .getState()
            .updateLongitudinalMarkingSettings({ choice: 'double-solid' });
        useRoadEditorStore
            .getState()
            .editLongitudinalMarking(requireSelection({ x: 4, z: 0.05 }));

        expect(getOverrides()).toEqual([
            expect.objectContaining({
                endDistance: 12,
                pattern: 'double-solid',
                startDistance: 0,
            }),
        ]);

        useRoadEditorStore.getState().undo();
        expect(getOverrides()).toEqual([]);
        useRoadEditorStore.getState().redo();
        expect(getOverrides()).toHaveLength(1);
    });

    it.each([
        [3, 8],
        [8, 3],
    ])('edits a section from %s to %s in either direction', (first, second) => {
        const editor = useRoadEditorStore.getState();

        editor.updateLongitudinalMarkingSettings({
            choice: 'disabled',
            scope: 'section',
        });
        useRoadEditorStore
            .getState()
            .editLongitudinalMarking(requireSelection({ x: first, z: 0 }));

        expect(getOverrides()).toEqual([]);
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(0);

        const anchor = useRoadEditorStore.getState().longitudinalMarkingAnchor;

        useRoadEditorStore
            .getState()
            .editLongitudinalMarking(
                requireSelection({ x: second, z: 0.4 }, anchor),
            );

        expect(getOverrides()).toEqual([
            expect.objectContaining({
                endDistance: 8,
                pattern: 'disabled',
                startDistance: 3,
            }),
        ]);
        expect(
            useRoadEditorStore.getState().longitudinalMarkingAnchor,
        ).toBeNull();
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(1);
    });

    it('discards an uncommitted section start', () => {
        useRoadEditorStore
            .getState()
            .updateLongitudinalMarkingSettings({ scope: 'section' });
        useRoadEditorStore
            .getState()
            .editLongitudinalMarking(requireSelection({ x: 3, z: 0 }));
        useRoadEditorStore.getState().cancelLongitudinalMarkingAnchor();

        expect(
            useRoadEditorStore.getState().longitudinalMarkingAnchor,
        ).toBeNull();
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(0);
    });

    it('rejects a pattern the regional standard does not permit for the line', () => {
        useRoadEditorStore
            .getState()
            .updateLongitudinalMarkingSettings({ choice: 'solid' });
        useRoadEditorStore
            .getState()
            .editLongitudinalMarking(requireSelection({ x: 4, z: 0.05 }));

        expect(getOverrides()).toEqual([]);
        expect(useRoadEditorStore.getState().undoStack).toHaveLength(0);
    });

    it('stores the chosen solid side of an asymmetric line', () => {
        useRoadEditorStore.getState().updateLongitudinalMarkingSettings({
            choice: 'solid-dashed',
            solidSide: 'right',
        });
        useRoadEditorStore
            .getState()
            .editLongitudinalMarking(requireSelection({ x: 4, z: 0.05 }));

        expect(getOverrides()[0]?.solidSide).toBe('right');
    });

    it('ends line editing when another editor tool starts', () => {
        useRoadEditorStore
            .getState()
            .selectCrosswalkEditMode('place-crosswalk');

        expect(
            useRoadEditorStore.getState().isLongitudinalMarkingToolActive,
        ).toBe(false);
        expect(
            useRoadEditorStore.getState().longitudinalMarkingSettings,
        ).toEqual(DEFAULT_LONGITUDINAL_MARKING_TOOL_SETTINGS);
    });
});

function select(
    point: RoadPoint,
    network: RoadNetwork = ROAD,
    fixed: LongitudinalMarkingLine | null = null,
): LongitudinalMarkingSelection | null {
    return findLongitudinalMarkingSelection(
        network,
        DEFAULT_ROAD_MARKING_STANDARD,
        point,
        fixed,
    );
}

function requireSelection(
    point: RoadPoint,
    fixed: LongitudinalMarkingLine | null = null,
): LongitudinalMarkingSelection {
    const selection = select(
        point,
        useRoadEditorStore.getState().network,
        fixed,
    );

    if (selection === null) {
        throw new Error('Expected a line under the pointer.');
    }

    return selection;
}

function getOverrides() {
    return getLongitudinalMarkingOverrides(
        useRoadEditorStore.getState().network,
    );
}
