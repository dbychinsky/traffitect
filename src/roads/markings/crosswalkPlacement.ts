import {
    buildRoadCrosswalks,
    createRoadCrosswalkId,
    type CrosswalkApproach,
    type RoadCrosswalk,
} from '#/roads/markings/crosswalkMarkings';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import type { RoadPoint } from '#/roads/model';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import type { RoadsideTreatment } from '#/roads/roadsideTreatment';

/**
 * Describes a selectable junction road mouth for crosswalk editing.
 */
export interface CrosswalkApproachSelection extends CrosswalkApproach {
    readonly crosswalk: RoadCrosswalk | null;
    readonly distance: number;
    readonly isEligible: boolean;
    readonly position: RoadPoint;
}

const CROSSWALK_SELECTION_DISTANCE: number = 1.5;

/**
 * Finds the nearest junction road mouth under the pointer for crosswalk tools.
 */
export function findNearestCrosswalkApproach(
    layout: RoadRenderLayout,
    laneGraph: LaneGraph,
    standard: RoadMarkingStandard,
    roadsideTreatment: RoadsideTreatment,
    pointerPoint: RoadPoint,
): CrosswalkApproachSelection | null {
    const crosswalks: readonly RoadCrosswalk[] = buildRoadCrosswalks(
        layout,
        laneGraph,
        { roadsideTreatment, standard },
    );
    const selections: readonly CrosswalkApproachSelection[] =
        createCrosswalkApproachSelections(layout, laneGraph, crosswalks);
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

    return nearest;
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
        const nodeId: string | null = junctionNodeIds.has(lane.endNodeId)
            ? lane.endNodeId
            : junctionNodeIds.has(lane.startNodeId)
              ? lane.startNodeId
              : null;

        if (nodeId === null) {
            continue;
        }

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
        nodeId: approach.nodeId,
        position:
            crosswalk?.center ??
            calculateApproachCenter(approach.lanes, approach.nodeId),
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
