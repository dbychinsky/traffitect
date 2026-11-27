import {
    createRoadCrosswalkId,
    type CrosswalkApproach,
    type RoadCrosswalk,
} from '#/roads/markings/crosswalkMarkings';
import {
    findEligibleSegmentCrosswalk,
    resolveRoadCrosswalks,
} from '#/roads/markings/roadMarkingResolution';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import type { RoadPoint } from '#/roads/model';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import { calculateRoadDistanceAtProgress } from '#/roads/roadNetworkPathGeometry';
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
    readonly repositionId?: string;
    readonly segmentDistance: number | null;
}

const CROSSWALK_SELECTION_DISTANCE: number = 1.5;

/**
 * Finds the nearest junction road mouth under the pointer for crosswalk tools.
 */
export function findNearestCrosswalkApproach(
    network: RoadNetwork,
    layout: RoadRenderLayout,
    laneGraph: LaneGraph,
    standard: RoadMarkingStandard,
    roadsideTreatment: RoadsideTreatment,
    pointerPoint: RoadPoint,
): CrosswalkApproachSelection | null {
    const crosswalks: readonly RoadCrosswalk[] = resolveRoadCrosswalks(
        network,
        layout,
        laneGraph,
        { roadsideTreatment, standard },
    );
    const selections: readonly CrosswalkApproachSelection[] =
        createCrosswalkApproachSelections(layout, laneGraph, crosswalks);
    const existingSegment = crosswalks
        .filter(
            (crosswalk) =>
                crosswalk.kind === 'segment' &&
                crosswalk.distanceAlongSegment !== null,
        )
        .map((crosswalk) => ({
            ...createSegmentSelection(crosswalk),
            distance: distanceBetween(pointerPoint, crosswalk.center),
        }))
        .sort((first, second) => first.distance - second.distance)[0];
    const nearestRoadHit = findNearestRoadSegment(network, pointerPoint);
    const segmentSelection =
        existingSegment !== undefined &&
        existingSegment.distance <= CROSSWALK_SELECTION_DISTANCE
            ? existingSegment
            : createSegmentHitSelection(
                  network,
                  layout,
                  laneGraph,
                  standard,
                  roadsideTreatment,
                  nearestRoadHit,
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

function createSegmentSelection(
    crosswalk: RoadCrosswalk,
): CrosswalkApproachSelection {
    return Object.freeze({
        crosswalk,
        distance: Number.POSITIVE_INFINITY,
        isEligible: true,
        kind: 'segment' as const,
        nodeId: '',
        position: crosswalk.center,
        segmentDistance: crosswalk.distanceAlongSegment,
        segmentId: crosswalk.approach.segmentId,
    });
}

function createSegmentHitSelection(
    network: RoadNetwork,
    layout: RoadRenderLayout,
    laneGraph: LaneGraph,
    standard: RoadMarkingStandard,
    roadsideTreatment: RoadsideTreatment,
    hit: ReturnType<typeof findNearestRoadSegment>,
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
    );
    const segmentCrosswalks = resolveRoadCrosswalks(
        network,
        layout,
        laneGraph,
        { roadsideTreatment, standard },
    ).filter(
        (candidate) =>
            candidate.kind === 'segment' &&
            candidate.approach.segmentId === segment.id,
    );

    return Object.freeze({
        crosswalk,
        distance: hit.distance,
        isEligible: crosswalk !== null,
        kind: 'segment' as const,
        nodeId: '',
        position: crosswalk?.center ?? hit.point,
        ...(segmentCrosswalks.length === 1
            ? { repositionId: segmentCrosswalks[0].id }
            : {}),
        segmentDistance: distanceAlongSegment,
        segmentId: segment.id,
    });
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
