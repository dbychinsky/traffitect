import { clearApproachLaneSettings } from '#/roads/markings/roadMarkingConfiguration';
import type { RoadPoint } from '#/roads/model';
import {
    changeRoadRangeProfile,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import {
    findUnusedTurnLanes,
    planTurnLaneEdit,
    type TurnLaneEdit,
    type TurnLanePlan,
} from '#/roads/turnLanes';
import type { RoadServiceDepot } from '#/roadService/depot';
import type { SceneryObject } from '#/scenery/scenery';
import { validateChangedRoads } from '#/state/roadConstructionValidation';
import {
    describeRoadPreviewRejection,
    describeTurnLaneRejection,
} from '#/state/roadEditMessages';
import type { RoadUpgradeResult } from '#/state/roadUpgrade';
import { refreshTrafficSigns } from '#/state/trafficSignRefresh';
import { refreshTrafficSignals } from '#/state/trafficSignalRefresh';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';

/** Adds a turn lane in front of the junction nearest to a point, or removes it. */
export function editTurnLanes(
    network: RoadNetwork,
    point: RoadPoint,
    edit: TurnLaneEdit,
    scenery: readonly SceneryObject[] = [],
    depots: readonly RoadServiceDepot[] = [],
): RoadUpgradeResult {
    const { plan, rejection } = planTurnLaneEdit(
        network,
        createRoadRenderLayout(network),
        buildLaneGraph(network),
        point,
        edit,
    );
    if (plan === null) {
        return {
            network: null,
            rejection:
                rejection === null
                    ? null
                    : describeTurnLaneRejection(rejection),
        };
    }

    const change = applyPlan(network, plan);
    if (change === null) return { network: null, rejection: null };

    const validation = validateChangedRoads(
        network,
        change.network,
        [change.segment],
        scenery,
        depots,
    );

    return validation.isValid
        ? { network: refreshTrafficSignals(change.network), rejection: null }
        : {
              network: null,
              rejection: describeRoadPreviewRejection(validation.reason),
          };
}

/** Removes the turn lanes that lead nowhere after a road is removed. */
export function removeUnusedTurnLanes(network: RoadNetwork): RoadNetwork {
    return findUnusedTurnLanes(network, buildLaneGraph(network)).reduce(
        (current, plan) => applyPlan(current, plan)?.network ?? current,
        network,
    );
}

function applyPlan(
    network: RoadNetwork,
    { nodeId, profile, range, segment }: TurnLanePlan,
): { readonly network: RoadNetwork; readonly segment: RoadSegment } | null {
    const change = changeRoadRangeProfile(network, segment.id, range, profile);

    return change.success
        ? {
              network: refreshTrafficSigns(
                  clearApproachLaneSettings(
                      change.network,
                      change.segment.id,
                      nodeId,
                  ),
                  change.segment,
              ),
              segment: change.segment,
          }
        : null;
}
