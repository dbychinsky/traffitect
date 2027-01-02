import type { RoadPoint } from '#/roads/model';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import { doesCircleIntersectRenderedPavement } from '#/roads/roadPavement';
import {
    getRoadSidewalkType,
    ROADSIDE_WIDTHS,
    SIDEWALK_WIDTH,
} from '#/roads/sidewalkTypes';

const CONTACT_TOLERANCE: number = 0.01;

const residentialLayouts: WeakMap<RoadRenderLayout, RoadRenderLayout | null> =
    new WeakMap();

/**
 * Returns whether asphalt or a sidewalk lies closer to a point than a distance.
 */
export function isRoadsideNear(
    layout: RoadRenderLayout,
    point: RoadPoint,
    distance: number,
): boolean {
    return (
        doesCircleIntersectRenderedPavement(
            layout,
            point,
            SIDEWALK_WIDTH + distance,
        ) || isResidentialRoadsideNear(layout, point, distance)
    );
}

/** Tests only the wide land beside residential streets. */
export function isResidentialRoadsideNear(
    layout: RoadRenderLayout,
    point: RoadPoint,
    distance: number,
): boolean {
    const residential: RoadRenderLayout | null = getResidentialLayout(layout);

    return (
        residential !== null &&
        doesCircleIntersectRenderedPavement(
            residential,
            point,
            ROADSIDE_WIDTHS.residential + distance,
        )
    );
}

/**
 * Returns the asphalt of residential streets, or null without such a street.
 *
 * It includes the junctions whose roads are all residential. At any other
 * junction the sidewalk lies directly beside the asphalt.
 */
function getResidentialLayout(
    layout: RoadRenderLayout,
): RoadRenderLayout | null {
    const existing = residentialLayouts.get(layout);
    if (existing !== undefined) return existing;

    const sections = layout.sections.filter(
        (section) => getRoadSidewalkType(section) === 'residential',
    );
    const others = layout.sections.filter(
        (section) => !sections.includes(section),
    );
    const residential: RoadRenderLayout | null =
        sections.length === 0
            ? null
            : {
                  junctions: layout.junctions.filter(
                      ({ nodeId, pathPoints }) =>
                          !others.some(
                              ({
                                  endJunctionId,
                                  pathPoints: path,
                                  startJunctionId,
                              }) =>
                                  startJunctionId === nodeId ||
                                  endJunctionId === nodeId ||
                                  [path[0], path.at(-1)!].some((end) =>
                                      [
                                          pathPoints?.[0],
                                          pathPoints?.at(-1),
                                      ].some(
                                          (joinEnd) =>
                                              joinEnd !== undefined &&
                                              calculateDistance(joinEnd, end) <
                                                  CONTACT_TOLERANCE,
                                      ),
                                  ),
                          ),
                  ),
                  sections,
              };
    residentialLayouts.set(layout, residential);

    return residential;
}
