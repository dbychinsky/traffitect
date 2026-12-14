import { CURRENT_MAP_ROADSIDE_TREATMENT } from '#/config/roadsideTreatmentConfig';
import {
    resolveRegionPreset,
    type RegionId,
} from '#/config/regions/regionConfig';
import type { RoadPoint } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import {
    buildLaneUseControlSigns,
    type LaneUseControlSignContext,
    type LaneUseControlSignResolution,
} from '#/roads/laneUseControlSigns';
import { getRoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import { buildPedestrianCrossingSignAssemblies } from '#/roads/pedestrianCrossingSigns';
import { getTrafficSigns } from '#/roads/trafficSigns';
import { buildMapCrosswalks } from '#/scene/roads/mapCrosswalks';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';

/** Sidewalk width that roadside signs must stay clear of. */
const SIDEWALK_WIDTH: number = 0.325;

/**
 * Creates the placement context of lane-use control signs.
 *
 * Existing STOP/YIELD signs and pedestrian crossing signs are obstacles, so
 * the scene and the settings panel resolve the same signs.
 */
export function createLaneUseControlSignContext(
    network: RoadNetwork,
    pedestrianSignPositions: readonly RoadPoint[],
): LaneUseControlSignContext {
    return {
        obstaclePositions: [
            ...getTrafficSigns(network).map((sign) => sign.position),
            ...pedestrianSignPositions,
        ],
        sidewalkWidth:
            CURRENT_MAP_ROADSIDE_TREATMENT === 'sidewalk' ? SIDEWALK_WIDTH : 0,
    };
}

/**
 * Resolves lane-use control signs of a network without a mounted scene.
 *
 * It derives the crossings and pedestrian signs the same way as the scene, so
 * its diagnostics match the signs that are drawn.
 */
export function resolveNetworkLaneUseControlSigns(
    network: RoadNetwork,
    laneGraph: LaneGraph,
    regionId: RegionId,
): LaneUseControlSignResolution {
    const region = resolveRegionPreset(regionId);
    const crosswalks = buildMapCrosswalks(
        network,
        createRoadRenderLayout(network),
        laneGraph,
        getRoadMarkingStandard(region.roadMarkingStandardId),
    );
    const pedestrianSigns = buildPedestrianCrossingSignAssemblies(
        crosswalks,
        new Map(
            network.segments.map((segment) => [segment.id, segment.profile]),
        ),
        region.trafficSignStandardId,
        getTrafficSigns(network).map((sign) => sign.position),
    );

    return buildLaneUseControlSigns(
        network,
        laneGraph,
        createLaneUseControlSignContext(
            network,
            pedestrianSigns.map((sign) => sign.position),
        ),
    );
}
