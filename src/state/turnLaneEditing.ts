import { clearApproachLaneSettings } from '#/roads/markings/roadMarkingConfiguration';
import type { RoadPoint, RoadPreviewValidationReason } from '#/roads/model';
import {
    changeRoadRangeProfile,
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
): RoadUpgradeResult {
    const context: EditContext = { depots, edit, network, point, scenery };
    const first: TurnLaneAttempt = tryTurnLaneEdit(context, network);
    if (!first.isTooShort) return first.result;

    for (const distance of ROAD_EXTENSIONS) {
        const extended = extendTurnLaneRoad(network, point, distance);
        if (extended === null) break;
        const { isTooShort, result } = tryTurnLaneEdit(context, extended);
        if (result.network !== null) return result;
        if (!isTooShort) break;
    }

    return first.result;
}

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
    readonly result: RoadUpgradeResult;
}

/**
 * Applies an edit to a road network. Without room for the left-turn lane on the
 * opposite approach, only the clicked approach changes.
 */
function tryTurnLaneEdit(
    { depots, edit, network, point, scenery }: EditContext,
    road: RoadNetwork,
): TurnLaneAttempt {
    const { opposite, plan, rejection } = planTurnLaneEdit(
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
            },
        };
    }

    let reason: RoadPreviewValidationReason | undefined;
    for (const plans of opposite === null
        ? [[plan]]
        : [[plan, opposite], [plan]]) {
        const changed: RoadNetwork = plans.reduce(applyPlan, road);
        const validation = validateChangedRoads(
            network,
            changed,
            findChangedSegments(network, changed),
            scenery,
            depots,
        );
        if (validation.isValid) {
            return {
                isTooShort: false,
                result: {
                    network: refreshTrafficSignals(changed),
                    rejection: null,
                },
            };
        }
        reason = validation.reason;
    }

    return {
        isTooShort: reason === 'transition-too-short',
        result: {
            network: null,
            rejection: describeRoadPreviewRejection(reason),
        },
    };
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
