import type { RoadNetwork } from '#/roads/network';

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
