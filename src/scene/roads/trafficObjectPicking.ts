import { findJunctionAtPoint } from '#/roads/junctionSelection';
import type { RoadPoint } from '#/roads/model';
import { findNearestRoadSegment, type RoadNetwork } from '#/roads/network';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import type { TrafficObjectSelection } from '#/state/hudStore';

/**
 * Finds the intersection, or else the nearest road, at a ground point.
 */
export function findTrafficObjectAtPoint(
    network: RoadNetwork,
    layout: RoadRenderLayout,
    point: RoadPoint,
): TrafficObjectSelection | null {
    const junction = findJunctionAtPoint(layout.junctions, point);
    if (junction !== null) {
        return {
            category: 'junctions',
            id: junction.nodeId,
            kind: 'junction',
        };
    }
    const road = findNearestRoadSegment(network, point);

    return road === null
        ? null
        : {
              category: 'roads',
              id: road.segmentId,
              kind: 'road',
              point: road.point,
          };
}
