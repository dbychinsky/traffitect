import { CURRENT_MAP_ROADSIDE_TREATMENT } from '#/config/roadsideTreatmentConfig';
import { type RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import { resolveRoadCrosswalks } from '#/roads/markings/roadMarkingResolution';
import {
    DEFAULT_ROAD_MARKING_STANDARD,
    type RoadMarkingStandard,
} from '#/roads/markings/roadMarkingStandards';
import { buildTrafficControlMarkings } from '#/roads/markings/trafficControlMarkings';
import type { TrafficSign } from '#/roads/trafficSigns';
import { createTrafficSignApproachAnchor } from '#/traffic/signs/trafficSignPlacement';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import type { RoadNetwork } from '#/roads/network';
import type { JunctionCrossingStop } from '#/traffic/vehicles/vehicleSimulation';

/**
 * Builds the crosswalks of the current map.
 *
 * Road rendering and traffic simulation use this function so that vehicles
 * wait in front of the same crossings that are painted.
 */
export function buildMapCrosswalks(
    network: RoadNetwork,
    layout: RoadRenderLayout,
    laneGraph: LaneGraph,
    standard: RoadMarkingStandard,
): readonly RoadCrosswalk[] {
    return resolveRoadCrosswalks(network, layout, laneGraph, {
        roadsideTreatment: CURRENT_MAP_ROADSIDE_TREATMENT,
        standard,
    });
}

/**
 * Converts crossings and painted control lines to approach stop positions.
 * Signed approaches use the upstream paint edge, including the line thickness.
 */
export function createCrossingStops(
    crosswalks: readonly RoadCrosswalk[],
    laneGraph: LaneGraph,
    trafficSigns: readonly TrafficSign[] = [],
    standard: RoadMarkingStandard = DEFAULT_ROAD_MARKING_STANDARD,
): readonly JunctionCrossingStop[] {
    const stops: JunctionCrossingStop[] = crosswalks
        .filter((crosswalk) => crosswalk.kind === 'junction')
        .map((crosswalk) => ({
            distance: crosswalk.nearEdgeDistance,
            nodeId: crosswalk.approach.nodeId,
            segmentId: crosswalk.approach.segmentId,
        }));
    const markings = buildTrafficControlMarkings(
        laneGraph,
        trafficSigns,
        standard,
        crosswalks,
    );

    for (const sign of trafficSigns) {
        const marking = markings.find(({ parent }) => parent.id === sign.id);
        const anchor = createTrafficSignApproachAnchor(laneGraph, sign);
        if (
            anchor === null ||
            marking === undefined ||
            (marking.kind !== 'stop-line' && marking.kind !== 'yield-line')
        ) {
            continue;
        }

        const points =
            marking.kind === 'stop-line'
                ? marking.path.points
                : marking.triangles.flatMap(({ leftBase, rightBase, tip }) => [
                      leftBase,
                      rightBase,
                      tip,
                  ]);
        const anchorClearance: number = Math.min(
            ...anchor.lanes.map(
                ({ distanceFromLaneEnd }) => distanceFromLaneEnd,
            ),
        );
        const distance: number =
            anchorClearance -
            Math.min(
                ...points.map(
                    (point) =>
                        (point.x - anchor.center.x) * anchor.tangent.x +
                        (point.z - anchor.center.z) * anchor.tangent.z,
                ),
            ) +
            (marking.kind === 'stop-line' ? marking.width / 2 : 0);
        const existingIndex: number = stops.findIndex(
            (stop) =>
                stop.nodeId === sign.nodeId &&
                stop.segmentId === sign.segmentId,
        );
        const stop: JunctionCrossingStop = {
            distance: Math.max(distance, stops[existingIndex]?.distance ?? 0),
            nodeId: sign.nodeId,
            segmentId: sign.segmentId,
        };
        if (existingIndex < 0) {
            stops.push(stop);
        } else {
            stops[existingIndex] = stop;
        }
    }

    return stops;
}
