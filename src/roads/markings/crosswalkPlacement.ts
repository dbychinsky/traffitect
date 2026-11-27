import {
    createRoadCrosswalkId,
    type CrosswalkApproach,
    type RoadCrosswalk,
} from '#/roads/markings/crosswalkMarkings';
import {
    findEligibleSegmentCrosswalk,
    resolveRoadCrosswalks,
} from '#/roads/markings/roadMarkingResolution';
import { getSegmentCrosswalkMarkings } from '#/roads/markings/roadMarkingConfiguration';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import type { RoadPoint } from '#/roads/model';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import {
    calculateRoadDistanceAtProgress,
    getRoadProgressAtDistance,
    getRoadSegmentPointAtProgress,
} from '#/roads/roadNetworkPathGeometry';
import {
    findNearestRoadSegment,
    resolveRoadSegmentPoints,
    type RoadNetwork,
} from '#/roads/network';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import type { RoadsideTreatment } from '#/roads/roadsideTreatment';

/**
 * Describes a selectable junction mouth or segment position for crosswalk editing.
 */
export interface CrosswalkApproachSelection extends CrosswalkApproach {
    readonly kind: 'junction' | 'segment';
    readonly crosswalk: RoadCrosswalk | null;
    readonly distance: number;
    readonly isEligible: boolean;
    readonly position: RoadPoint;
    readonly persistedSegmentCrosswalkId?: string;
    readonly segmentDistance: number | null;
}

const CROSSWALK_SELECTION_DISTANCE: number = 1.5;

/**
 * Finds the nearest crosswalk owner or eligible segment position under a pointer.
 */
export function findNearestCrosswalkApproach(
    network: RoadNetwork,
    layout: RoadRenderLayout,
    laneGraph: LaneGraph,
    standard: RoadMarkingStandard,
    roadsideTreatment: RoadsideTreatment,
    pointerPoint: RoadPoint,
    ignoredSegmentCrosswalkId?: string,
): CrosswalkApproachSelection | null {
    const crosswalks: readonly RoadCrosswalk[] = resolveRoadCrosswalks(
        network,
        layout,
        laneGraph,
        { roadsideTreatment, standard },
    );
    const selections: readonly CrosswalkApproachSelection[] =
        createCrosswalkApproachSelections(layout, laneGraph, crosswalks);
    const existingSegment =
        ignoredSegmentCrosswalkId === undefined
            ? findNearestPersistedSegmentCrosswalk(
                  network,
                  crosswalks,
                  pointerPoint,
              )
            : undefined;
    const nearestRoadHit = findNearestRoadSegment(network, pointerPoint);
    const segmentSelection =
        existingSegment !== undefined &&
        existingSegment.distance <= CROSSWALK_SELECTION_DISTANCE
            ? existingSegment
            : createSegmentHitSelection(
                  network,
                  layout,
                  standard,
                  roadsideTreatment,
                  nearestRoadHit,
                  ignoredSegmentCrosswalkId,
              );
    let nearest: CrosswalkApproachSelection | null = null;

    for (const selection of selections) {
        const distance: number = Math.hypot(
            pointerPoint.x - selection.position.x,
            pointerPoint.z - selection.position.z,
        );

        if (
            distance > CROSSWALK_SELECTION_DISTANCE ||
            (nearest !== null && distance >= nearest.distance)
        ) {
            continue;
        }

        nearest = Object.freeze({ ...selection, distance });
    }

    if (
        segmentSelection !== null &&
        (nearest === null || segmentSelection.distance < nearest.distance)
    ) {
        return Object.freeze(segmentSelection);
    }

    return nearest;
}

function createSegmentHitSelection(
    network: RoadNetwork,
    layout: RoadRenderLayout,
    standard: RoadMarkingStandard,
    roadsideTreatment: RoadsideTreatment,
    hit: ReturnType<typeof findNearestRoadSegment>,
    ignoredSegmentCrosswalkId?: string,
): CrosswalkApproachSelection | null {
    if (hit === null) {
        return null;
    }
    const segment = network.segments.find(
        (candidate) => candidate.id === hit.segmentId,
    );
    const points =
        segment === undefined
            ? null
            : resolveRoadSegmentPoints(network, segment);
    if (segment === undefined || points === null) {
        return null;
    }
    const distanceAlongSegment = calculateRoadDistanceAtProgress(
        segment,
        points,
        hit.progress,
    );
    const crosswalk = findEligibleSegmentCrosswalk(
        network,
        layout,
        segment.id,
        distanceAlongSegment,
        { roadsideTreatment, standard },
        ignoredSegmentCrosswalkId,
    );

    return Object.freeze({
        crosswalk,
        distance: hit.distance,
        isEligible: crosswalk !== null,
        kind: 'segment' as const,
        nodeId: '',
        position: crosswalk?.center ?? hit.point,
        segmentDistance: distanceAlongSegment,
        segmentId: segment.id,
    });
}

function findNearestPersistedSegmentCrosswalk(
    network: RoadNetwork,
    crosswalks: readonly RoadCrosswalk[],
    pointerPoint: RoadPoint,
): CrosswalkApproachSelection | undefined {
    const effectiveCrosswalksById: ReadonlyMap<string, RoadCrosswalk> = new Map(
        crosswalks
            .filter((crosswalk) => crosswalk.kind === 'segment')
            .map((crosswalk) => [crosswalk.id, crosswalk]),
    );

    return getSegmentCrosswalkMarkings(network)
        .flatMap((placement) => {
            const crosswalk: RoadCrosswalk | null =
                effectiveCrosswalksById.get(placement.id) ?? null;
            const position: RoadPoint | null =
                crosswalk?.center ??
                getPersistedSegmentCrosswalkPosition(network, placement);

            return position === null
                ? []
                : [
                      Object.freeze({
                          crosswalk,
                          distance: distanceBetween(pointerPoint, position),
                          isEligible: crosswalk !== null,
                          kind: 'segment' as const,
                          nodeId: '',
                          persistedSegmentCrosswalkId: placement.id,
                          position,
                          segmentDistance: placement.distanceAlongSegment,
                          segmentId: placement.segmentId,
                      }),
                  ];
        })
        .filter(
            (selection) => selection.distance <= CROSSWALK_SELECTION_DISTANCE,
        )
        .sort((first, second) => first.distance - second.distance)[0];
}

function getPersistedSegmentCrosswalkPosition(
    network: RoadNetwork,
    placement: ReturnType<typeof getSegmentCrosswalkMarkings>[number],
): RoadPoint | null {
    const segment = network.segments.find(
        (candidate) => candidate.id === placement.segmentId,
    );
    const points =
        segment === undefined
            ? null
            : resolveRoadSegmentPoints(network, segment);

    return segment === undefined || points === null
        ? null
        : getRoadSegmentPointAtProgress(
              segment,
              points,
              getRoadProgressAtDistance(
                  segment,
                  points,
                  placement.distanceAlongSegment,
              ),
          );
}

function distanceBetween(first: RoadPoint, second: RoadPoint): number {
    return Math.hypot(first.x - second.x, first.z - second.z);
}

function createCrosswalkApproachSelections(
    layout: RoadRenderLayout,
    laneGraph: LaneGraph,
    crosswalks: readonly RoadCrosswalk[],
): readonly CrosswalkApproachSelection[] {
    const crosswalksById: ReadonlyMap<string, RoadCrosswalk> = new Map(
        crosswalks.map((crosswalk) => [crosswalk.id, crosswalk]),
    );
    const junctionNodeIds: ReadonlySet<string> = new Set(
        layout.junctions
            .filter((junction) => junction.pathPoints === null)
            .map((junction) => junction.nodeId),
    );
    const lanesByApproach: Map<
        string,
        {
            readonly nodeId: string;
            readonly segmentId: string;
            readonly lanes: Lane[];
        }
    > = new Map();

    for (const lane of laneGraph.lanes) {
        const nodeIds: readonly string[] = [
            ...(junctionNodeIds.has(lane.endNodeId) ? [lane.endNodeId] : []),
            ...(junctionNodeIds.has(lane.startNodeId)
                ? [lane.startNodeId]
                : []),
        ];

        for (const nodeId of nodeIds) {
            const key: string = createRoadCrosswalkId({
                nodeId,
                segmentId: lane.segmentId,
            });
            const approach = lanesByApproach.get(key) ?? {
                lanes: [],
                nodeId,
                segmentId: lane.segmentId,
            };
            approach.lanes.push(lane);
            lanesByApproach.set(key, approach);
        }
    }

    return Object.freeze(
        [...lanesByApproach.entries()]
            .map(([, approach]) =>
                createCrosswalkApproachSelection(approach, crosswalksById),
            )
            .sort(compareCrosswalkSelections),
    );
}

function createCrosswalkApproachSelection(
    approach: {
        readonly nodeId: string;
        readonly segmentId: string;
        readonly lanes: readonly Lane[];
    },
    crosswalksById: ReadonlyMap<string, RoadCrosswalk>,
): CrosswalkApproachSelection {
    const crosswalkId: string = createRoadCrosswalkId(approach);
    const crosswalk: RoadCrosswalk | null =
        crosswalksById.get(crosswalkId) ?? null;

    return Object.freeze({
        crosswalk,
        distance: Number.POSITIVE_INFINITY,
        isEligible: crosswalk !== null,
        kind: 'junction' as const,
        nodeId: approach.nodeId,
        position:
            crosswalk?.center ??
            calculateApproachCenter(approach.lanes, approach.nodeId),
        segmentDistance: null,
        segmentId: approach.segmentId,
    });
}

function calculateApproachCenter(
    lanes: readonly Lane[],
    nodeId: string,
): RoadPoint {
    const endpoints: readonly RoadPoint[] = lanes.map((lane) =>
        lane.endNodeId === nodeId
            ? lane.centerline.at(-1)!
            : lane.centerline[0],
    );

    return {
        x:
            endpoints.reduce((sum, point) => sum + point.x, 0) /
            endpoints.length,
        z:
            endpoints.reduce((sum, point) => sum + point.z, 0) /
            endpoints.length,
    };
}

function compareCrosswalkSelections(
    first: CrosswalkApproachSelection,
    second: CrosswalkApproachSelection,
): number {
    return (
        first.nodeId.localeCompare(second.nodeId) ||
        first.segmentId.localeCompare(second.segmentId)
    );
}
