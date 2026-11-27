import { CURRENT_MAP_ROADSIDE_TREATMENT } from '#/config/roadsideTreatmentConfig';
import { type RoadCrosswalk } from '#/roads/markings/crosswalkMarkings';
import { resolveRoadCrosswalks } from '#/roads/markings/roadMarkingResolution';
import {
    DEFAULT_ROAD_MARKING_STANDARD,
    type RoadMarkingStandard,
} from '#/roads/markings/roadMarkingStandards';
import { resolveTrafficControlMarkings } from '#/roads/markings/trafficControlMarkings';
import type { TrafficControlMarkingOverride } from '#/roads/markings/roadMarkingConfiguration';
import type { TrafficSign } from '#/roads/trafficSigns';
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
 * Converts crossings and effective STOP or YIELD lines to approach stop
 * positions.
 *
 * An approach with an effective line stops at its upstream paint edge,
 * including the line thickness, whether a sign controls the approach or not.
 * The line only defines where a vehicle waits. It adds no traffic rule.
 */
export function createCrossingStops(
    crosswalks: readonly RoadCrosswalk[],
    laneGraph: LaneGraph,
    trafficSigns: readonly TrafficSign[] = [],
    standard: RoadMarkingStandard = DEFAULT_ROAD_MARKING_STANDARD,
    trafficControlOverrides: readonly TrafficControlMarkingOverride[] = [],
): readonly JunctionCrossingStop[] {
    const stops: JunctionCrossingStop[] = crosswalks
        .filter((crosswalk) => crosswalk.kind === 'junction')
        .map((crosswalk) => ({
            distance: crosswalk.nearEdgeDistance,
            nodeId: crosswalk.approach.nodeId,
            segmentId: crosswalk.approach.segmentId,
        }));

    for (const marking of resolveTrafficControlMarkings(
        laneGraph,
        trafficSigns,
        standard,
        crosswalks,
        trafficControlOverrides,
    )) {
        const existingIndex: number = stops.findIndex(
            (stop) =>
                stop.nodeId === marking.nodeId &&
                stop.segmentId === marking.segmentId,
        );
        const stop: JunctionCrossingStop = {
            distance: Math.max(
                marking.stopDistance,
                stops[existingIndex]?.distance ?? 0,
            ),
            isControlLine: true,
            nodeId: marking.nodeId,
            segmentId: marking.segmentId,
        };

        if (existingIndex < 0) {
            stops.push(stop);
        } else {
            stops[existingIndex] = stop;
        }
    }

    return stops;
}
