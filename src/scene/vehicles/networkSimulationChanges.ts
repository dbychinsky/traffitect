import type { RoadNetwork } from '#/roads/network';
import {
    getApproachControls,
    hasLaneMovementConfigurationChanged,
    hasOnlyMarkingConfigurationChanged,
    type ApproachControl,
} from '#/roads/markings/roadMarkingConfiguration';

/**
 * Describes how an active traffic simulation must follow a road network edit.
 *
 * - `none`: the network is unchanged.
 * - `crossing-stops`: only presentation or stop positions changed.
 * - `controls`: signs, approach controls, or signal controllers changed.
 * - `lane-movements`: lane-use rules changed the effective lane graph.
 * - `road-geometry`: road geometry or topology changed.
 */
export type NetworkSimulationChange =
    'controls' | 'crossing-stops' | 'lane-movements' | 'none' | 'road-geometry';

/**
 * Classifies a road network edit independently of whether a simulation exists.
 */
export function classifyNetworkSimulationChange(
    previous: RoadNetwork,
    next: RoadNetwork,
): NetworkSimulationChange {
    if (previous === next) {
        return 'none';
    }

    if (hasLaneMovementConfigurationChanged(previous, next)) {
        return 'lane-movements';
    }

    if (
        hasTrafficSignsChangedWithoutGeometry(previous, next) ||
        hasTrafficSignalControllersChangedWithoutGeometry(previous, next) ||
        hasApproachControlsChangedWithoutGeometry(previous, next)
    ) {
        return 'controls';
    }

    return hasOnlyNonSignalMarkingChanges(previous, next)
        ? 'crossing-stops'
        : 'road-geometry';
}

/**
 * Returns whether STOP or YIELD approach controls changed without a geometry
 * or topology edit.
 */
export function hasApproachControlsChangedWithoutGeometry(
    previous: RoadNetwork,
    next: RoadNetwork,
): boolean {
    return (
        previous !== next &&
        previous.nodes === next.nodes &&
        previous.segments === next.segments &&
        !areApproachControlsEqual(
            getApproachControls(previous),
            getApproachControls(next),
        )
    );
}

function areApproachControlsEqual(
    first: readonly ApproachControl[],
    second: readonly ApproachControl[],
): boolean {
    return (
        first.length === second.length &&
        first.every(
            (control, index) =>
                control.control === second[index].control &&
                control.nodeId === second[index].nodeId &&
                control.segmentId === second[index].segmentId,
        )
    );
}

/**
 * Identifies sign changes that leave road geometry unchanged.
 */
export function hasTrafficSignsChangedWithoutGeometry(
    previous: RoadNetwork,
    next: RoadNetwork,
): boolean {
    return (
        previous !== next &&
        previous.nodes === next.nodes &&
        previous.segments === next.segments &&
        previous.trafficSigns !== next.trafficSigns
    );
}

export function hasTrafficSignalControllersChangedWithoutGeometry(
    previous: RoadNetwork,
    next: RoadNetwork,
): boolean {
    return (
        previous !== next &&
        previous.nodes === next.nodes &&
        previous.segments === next.segments &&
        previous.trafficSignalControllers !== next.trafficSignalControllers
    );
}

/** Distinguishes marking-only edits from edits that also change signals. */
export function hasOnlyNonSignalMarkingChanges(
    previous: RoadNetwork,
    next: RoadNetwork,
): boolean {
    return (
        hasOnlyMarkingConfigurationChanged(previous, next) &&
        !hasTrafficSignalControllersChangedWithoutGeometry(previous, next)
    );
}
