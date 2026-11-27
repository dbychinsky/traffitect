import {
    removeTrafficControlMarkingOverride,
    setTrafficControlMarkingOverride,
    type TrafficControlMarkingApproach,
    type TrafficControlMarkingType,
} from '#/roads/markings/roadMarkingConfiguration';
import type { TrafficControlMarkingSelection } from '#/roads/markings/trafficControlMarkingPlacement';
import { getTrafficControlMarkingTypeForSign } from '#/roads/markings/trafficControlMarkings';
import type { RoadNetwork } from '#/roads/network';

/**
 * Selects the operation of the STOP or YIELD marking tool.
 */
export type TrafficControlMarkingEditAction =
    'move' | 'place' | 'remove' | 'restore';

/**
 * Combines the edited marking type with the selected operation.
 */
export interface TrafficControlMarkingEditMode {
    readonly action: TrafficControlMarkingEditAction;
    readonly type: TrafficControlMarkingType;
}

/**
 * Describes the result of one click with the STOP or YIELD marking tool.
 *
 * A changed network creates one history entry. A move first selects the
 * marking to move without changing the network.
 */
export interface TrafficControlMarkingEditResult {
    readonly network: RoadNetwork | null;
    readonly selectedApproach: TrafficControlMarkingApproach | null;
}

const UNCHANGED: TrafficControlMarkingEditResult = Object.freeze({
    network: null,
    selectedApproach: null,
});

/**
 * Applies one STOP or YIELD marking tool click to a network.
 *
 * - Place stores a custom marking at the pointer when the placement is valid.
 * - Move selects an effective marking of the tool type, then stores it at the
 *   next valid pointer position on the same approach.
 * - Remove disables a marking that a sign produces and deletes a standalone
 *   custom marking. The sign keeps its traffic rule.
 * - Restore deletes the override, so the approach returns to automatic
 *   behavior.
 */
export function applyTrafficControlMarkingEdit(
    network: RoadNetwork,
    mode: TrafficControlMarkingEditMode,
    selection: TrafficControlMarkingSelection,
    selectedApproach: TrafficControlMarkingApproach | null,
): TrafficControlMarkingEditResult {
    switch (mode.action) {
        case 'place':
            return placeMarking(network, selection);
        case 'move':
            return moveMarking(network, mode, selection, selectedApproach);
        case 'remove':
            return removeMarking(network, mode, selection);
        case 'restore':
            return restoreMarking(network, mode, selection);
    }
}

/**
 * Returns whether a selection has an effective or stored marking of a type.
 */
export function hasTrafficControlMarkingOfType(
    selection: TrafficControlMarkingSelection,
    type: TrafficControlMarkingType,
): boolean {
    return (
        selection.effectiveMarking?.type === type ||
        (selection.override?.mode === 'custom' &&
            selection.override.type === type)
    );
}

function placeMarking(
    network: RoadNetwork,
    selection: TrafficControlMarkingSelection,
): TrafficControlMarkingEditResult {
    if (!selection.placement.success) {
        return UNCHANGED;
    }

    const marking = selection.placement.marking;

    return {
        network: setTrafficControlMarkingOverride(network, {
            distanceFromJunction: marking.distanceFromJunction,
            mode: 'custom',
            nodeId: marking.nodeId,
            segmentId: marking.segmentId,
            type: marking.type,
        }),
        selectedApproach: null,
    };
}

function moveMarking(
    network: RoadNetwork,
    mode: TrafficControlMarkingEditMode,
    selection: TrafficControlMarkingSelection,
    selectedApproach: TrafficControlMarkingApproach | null,
): TrafficControlMarkingEditResult {
    if (selectedApproach === null) {
        return selection.effectiveMarking?.type === mode.type
            ? {
                  network: null,
                  selectedApproach: {
                      nodeId: selection.nodeId,
                      segmentId: selection.segmentId,
                  },
              }
            : UNCHANGED;
    }

    if (
        selectedApproach.nodeId !== selection.nodeId ||
        selectedApproach.segmentId !== selection.segmentId ||
        !selection.placement.success
    ) {
        return { network: null, selectedApproach };
    }

    return placeMarking(network, selection);
}

function removeMarking(
    network: RoadNetwork,
    mode: TrafficControlMarkingEditMode,
    selection: TrafficControlMarkingSelection,
): TrafficControlMarkingEditResult {
    if (!hasTrafficControlMarkingOfType(selection, mode.type)) {
        return UNCHANGED;
    }

    const isProducedBySign: boolean =
        selection.signType !== null &&
        getTrafficControlMarkingTypeForSign(selection.signType) === mode.type;

    return {
        network: isProducedBySign
            ? setTrafficControlMarkingOverride(network, {
                  mode: 'disabled',
                  nodeId: selection.nodeId,
                  segmentId: selection.segmentId,
              })
            : removeTrafficControlMarkingOverride(network, selection),
        selectedApproach: null,
    };
}

function restoreMarking(
    network: RoadNetwork,
    mode: TrafficControlMarkingEditMode,
    selection: TrafficControlMarkingSelection,
): TrafficControlMarkingEditResult {
    const override = selection.override;

    if (
        override === null ||
        (override.mode === 'custom' && override.type !== mode.type) ||
        (override.mode === 'disabled' &&
            selection.signType !== null &&
            getTrafficControlMarkingTypeForSign(selection.signType) !==
                mode.type)
    ) {
        return UNCHANGED;
    }

    return {
        network: removeTrafficControlMarkingOverride(network, selection),
        selectedApproach: null,
    };
}
