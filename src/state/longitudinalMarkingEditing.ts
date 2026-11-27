import {
    isLongitudinalMarkingPatternAllowed,
    type LongitudinalMarkingSide,
} from '#/roads/markings/longitudinalMarkingBoundaries';
import type { LongitudinalMarkingSelection } from '#/roads/markings/longitudinalMarkingPlacement';
import {
    applyLongitudinalMarkingEdit,
    MINIMUM_LONGITUDINAL_MARKING_INTERVAL,
    type LongitudinalMarkingEdit,
} from '#/roads/markings/roadMarkingConfiguration';
import type {
    LongitudinalMarkingPattern,
    RoadMarkingStandard,
} from '#/roads/markings/roadMarkingStandards';
import type { RoadNetwork } from '#/roads/network';

/**
 * Selects the configuration that the longitudinal marking tool paints.
 * `automatic` restores the generated pattern.
 */
export type LongitudinalMarkingChoice =
    'automatic' | LongitudinalMarkingPattern;

/**
 * Selects whether one click edits a whole segment line or two clicks edit a
 * section of it.
 */
export type LongitudinalMarkingScope = 'section' | 'segment';

/**
 * Holds the longitudinal marking tool settings, kept for the session.
 */
export interface LongitudinalMarkingToolSettings {
    readonly choice: LongitudinalMarkingChoice;
    readonly scope: LongitudinalMarkingScope;
    readonly solidSide: LongitudinalMarkingSide;
}

/**
 * Explains why the pointer position cannot be used.
 */
export type LongitudinalMarkingEditError =
    'interval-too-short' | 'pattern-not-permitted';

/**
 * Describes the result of one click with the longitudinal marking tool.
 */
export interface LongitudinalMarkingClickResult {
    readonly anchor: LongitudinalMarkingSelection | null;
    readonly network: RoadNetwork | null;
}

/**
 * Settings used when the tool is opened for the first time.
 */
export const DEFAULT_LONGITUDINAL_MARKING_TOOL_SETTINGS: LongitudinalMarkingToolSettings =
    Object.freeze({ choice: 'solid', scope: 'segment', solidSide: 'left' });

/**
 * Returns why a selection cannot be committed, or null when it can.
 */
export function getLongitudinalMarkingEditError(
    standard: RoadMarkingStandard,
    settings: LongitudinalMarkingToolSettings,
    selection: LongitudinalMarkingSelection,
    anchor: LongitudinalMarkingSelection | null,
): LongitudinalMarkingEditError | null {
    if (
        settings.choice !== 'automatic' &&
        !isLongitudinalMarkingPatternAllowed(
            standard,
            selection.role,
            settings.choice,
        )
    ) {
        return 'pattern-not-permitted';
    }

    return settings.scope === 'section' &&
        anchor !== null &&
        Math.abs(selection.distanceAlongSegment - anchor.distanceAlongSegment) <
            MINIMUM_LONGITUDINAL_MARKING_INTERVAL
        ? 'interval-too-short'
        : null;
}

/**
 * Returns the interval that a click would edit, in segment distances.
 *
 * A segment edit covers the whole line. A section edit spans from the anchor
 * to the pointer in either direction, and is only a preview without anchor.
 */
export function getLongitudinalMarkingInterval(
    settings: LongitudinalMarkingToolSettings,
    selection: LongitudinalMarkingSelection,
    anchor: LongitudinalMarkingSelection | null,
): { readonly endDistance: number; readonly startDistance: number } {
    if (settings.scope === 'segment') {
        return { endDistance: selection.segmentLength, startDistance: 0 };
    }

    const from: number =
        anchor?.distanceAlongSegment ?? selection.distanceAlongSegment;

    return {
        endDistance: Math.max(from, selection.distanceAlongSegment),
        startDistance: Math.min(from, selection.distanceAlongSegment),
    };
}

/**
 * Applies one longitudinal marking tool click.
 *
 * A segment click commits at once. The first section click sets the anchor
 * without changing the network; the second commits the interval.
 */
export function applyLongitudinalMarkingClick(
    network: RoadNetwork,
    standard: RoadMarkingStandard,
    settings: LongitudinalMarkingToolSettings,
    selection: LongitudinalMarkingSelection,
    anchor: LongitudinalMarkingSelection | null,
): LongitudinalMarkingClickResult {
    if (
        getLongitudinalMarkingEditError(
            standard,
            settings,
            selection,
            anchor,
        ) !== null
    ) {
        return { anchor, network: null };
    }
    if (settings.scope === 'section' && anchor === null) {
        return { anchor: selection, network: null };
    }

    const interval = getLongitudinalMarkingInterval(
        settings,
        selection,
        anchor,
    );
    const edit: LongitudinalMarkingEdit = {
        boundary: selection.boundary,
        configuration:
            settings.choice === 'automatic'
                ? 'automatic'
                : {
                      pattern: settings.choice,
                      ...(settings.choice === 'solid-dashed'
                          ? { solidSide: settings.solidSide }
                          : {}),
                  },
        endDistance: interval.endDistance,
        role: selection.role,
        segmentId: selection.segmentId,
        startDistance: interval.startDistance,
    };

    return {
        anchor: null,
        network: applyLongitudinalMarkingEdit(network, edit),
    };
}
