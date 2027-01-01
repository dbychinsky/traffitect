import { clearApproachLaneSettings } from '#/roads/markings/roadMarkingConfiguration';
import type { RoadPoint } from '#/roads/model';
import {
    changeRoadRangeProfile,
    createRoadRangePath,
    resolveRoadSegmentPoints,
    type RoadNetwork,
    type RoadSegment,
} from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import {
    extendTurnLaneRoad,
    findUnusedTurnLanes,
    planTurnLaneEdit,
    type TurnLaneEdit,
    type TurnLanePlan,
    type TurnLaneSection,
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

/** Lengths by which a short wide road grows until a turn lane fits. */
const ROAD_EXTENSIONS: readonly number[] = [8, 16, 24];

/**
 * Adds a turn lane in front of the junction nearest to a point, or removes it.
 * A wide road that is too short for the turn lane becomes longer.
 */
export function editTurnLanes(
    network: RoadNetwork,
    point: RoadPoint,
    edit: TurnLaneEdit,
    scenery: readonly SceneryObject[] = [],
    depots: readonly RoadServiceDepot[] = [],
): TurnLaneEditResult {
    const context: EditContext = { depots, edit, network, point, scenery };
    const first: TurnLaneAttempt = tryTurnLaneEdit(context, network);
    if (!first.isTooShort) return first.result;

    for (const distance of ROAD_EXTENSIONS) {
        const extended = extendTurnLaneRoad(network, point, distance);
        if (extended === null) break;
        const { isTooShort, result } = tryTurnLaneEdit(
            context,
            extended.network,
        );
        if (result.network !== null) {
            return {
                ...result,
                sections: [extended.section, ...result.sections],
            };
        }
        if (!isTooShort) break;
    }

    return first.result;
}

/** Describes an edit with the parts of the roads that it changes. */
export type TurnLaneEditResult = RoadUpgradeResult & {
    readonly sections: readonly TurnLaneSection[];
};

interface EditContext {
    readonly depots: readonly RoadServiceDepot[];
    readonly edit: TurnLaneEdit;
    /** Network before the edit, which older conflicts come from. */
    readonly network: RoadNetwork;
    readonly point: RoadPoint;
    readonly scenery: readonly SceneryObject[];
}

interface TurnLaneAttempt {
    readonly isTooShort: boolean;
    readonly result: TurnLaneEditResult;
}

/**
 * Applies an edit to a road network. Without room on the opposite approach, only
 * the clicked approach changes.
 */
function tryTurnLaneEdit(
    { depots, edit, network, point, scenery }: EditContext,
    road: RoadNetwork,
): TurnLaneAttempt {
    const { opposites, plan, rejection } = planTurnLaneEdit(
        road,
        createRoadRenderLayout(road),
        buildLaneGraph(road),
        point,
        edit,
    );
    if (plan === null) {
        return {
            isTooShort: rejection === 'no-room',
            result: {
                network: null,
                rejection:
                    rejection === null
                        ? null
                        : describeTurnLaneRejection(rejection),
                sections: [],
            },
        };
    }

    const applyPlans = (
        plans: readonly TurnLanePlan[],
    ): {
        readonly attempt: TurnLaneAttempt;
        readonly isValid: boolean;
    } => {
        const changed: RoadNetwork = plans.reduce(applyPlan, road);
        const { isValid, reason } = validateChangedRoads(
            network,
            changed,
            findChangedSegments(network, changed),
            scenery,
            depots,
        );

        return {
            attempt: isValid
                ? {
                      isTooShort: false,
                      result: {
                          network: refreshTrafficSignals(changed),
                          rejection: null,
                          sections: plans.flatMap((changedPlan) =>
                              createSection(road, changedPlan, edit),
                          ),
                      },
                  }
                : {
                      isTooShort: reason === 'transition-too-short',
                      result: {
                          network: null,
                          rejection: describeRoadPreviewRejection(reason),
                          sections: [],
                      },
                  },
            isValid,
        };
    };

    const [best, ...others] = opposites;
    if (best !== undefined) {
        const pair = applyPlans([plan, best]);
        if (pair.isValid) return pair.attempt;
    }
    // No change of the opposite approach helps a clicked one without room.
    const single = applyPlans([plan]);
    if (!single.isValid) return single.attempt;
    for (const opposite of others) {
        const pair = applyPlans([plan, opposite]);
        if (pair.isValid) return pair.attempt;
    }

    return single.attempt;
}

/** Describes the changed part. A removal shows the lanes that are there. */
function createSection(
    network: RoadNetwork,
    { profile, range, segment }: TurnLanePlan,
    edit: TurnLaneEdit,
): readonly TurnLaneSection[] {
    const points = resolveRoadSegmentPoints(network, segment);

    return points === null
        ? []
        : [
              {
                  path: createRoadRangePath(segment, points, range),
                  profile: edit === 'remove' ? segment.profile : profile,
              },
          ];
}

/** Lists the roads whose place or profile differs from an older network. */
function findChangedSegments(
    previous: RoadNetwork,
    { segments }: RoadNetwork,
): readonly RoadSegment[] {
    return segments.filter(
        (segment) =>
            !previous.segments.some(
                ({ endNodeId, id, profile, startNodeId }) =>
                    id === segment.id &&
                    profile === segment.profile &&
                    startNodeId === segment.startNodeId &&
                    endNodeId === segment.endNodeId,
            ),
    );
}

/** Removes the turn lanes that lead nowhere after a road is removed. */
export function removeUnusedTurnLanes(network: RoadNetwork): RoadNetwork {
    return findUnusedTurnLanes(network, buildLaneGraph(network)).reduce(
        applyPlan,
        network,
    );
}

function applyPlan(
    network: RoadNetwork,
    { nodeId, profile, range, segment }: TurnLanePlan,
): RoadNetwork {
    const change = changeRoadRangeProfile(network, segment.id, range, profile);

    return change.success
        ? refreshTrafficSigns(
              clearApproachLaneSettings(
                  change.network,
                  change.segment.id,
                  nodeId,
              ),
              change.segment,
          )
        : network;
}
