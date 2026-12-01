import type { RoadNetwork } from '#/roads/network';
import { hasOnlyMarkingConfigurationChanged } from '#/roads/markings/roadMarkingConfiguration';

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
