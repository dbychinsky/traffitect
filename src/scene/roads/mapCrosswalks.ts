import { CURRENT_MAP_ROADSIDE_TREATMENT } from '#/config/roadsideTreatmentConfig';
import {
    buildRoadCrosswalks,
    type RoadCrosswalk,
} from '#/roads/markings/crosswalkMarkings';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import type { JunctionCrossingStop } from '#/traffic/vehicles/vehicleSimulation';

/**
 * Builds the crosswalks of the current map.
 *
 * Road rendering and traffic simulation use this function so that vehicles
 * wait in front of the same crossings that are painted.
 */
export function buildMapCrosswalks(
    layout: RoadRenderLayout,
    laneGraph: LaneGraph,
    standard: RoadMarkingStandard,
): readonly RoadCrosswalk[] {
    return buildRoadCrosswalks(layout, laneGraph, {
        roadsideTreatment: CURRENT_MAP_ROADSIDE_TREATMENT,
        standard,
    });
}

/**
 * Converts crosswalks to the junction stop positions of their approaches.
 */
export function createCrossingStops(
    crosswalks: readonly RoadCrosswalk[],
): readonly JunctionCrossingStop[] {
    return crosswalks.map((crosswalk) => ({
        distance: crosswalk.nearEdgeDistance,
        nodeId: crosswalk.approach.nodeId,
        segmentId: crosswalk.approach.segmentId,
    }));
}
