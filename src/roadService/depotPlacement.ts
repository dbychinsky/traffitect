import { isHighwayProfile, type RoadPoint } from '#/roads/model';
import {
    findNearestRoadSegment,
    type RoadNetwork,
    type RoadSegmentHit,
} from '#/roads/network';
import type {
    RoadPavementLayout,
    RoadRenderLayout,
} from '#/roads/roadGeometry';
import { interpolatePoint } from '#/roads/roadNetworkPrimitives';
import { doesCircleIntersectRenderedPavement } from '#/roads/roadPavement';
import { getRoadSidewalkType, ROADSIDE_WIDTHS } from '#/roads/sidewalkTypes';
import {
    DEPOT_LOT,
    getDepotGates,
    getDepotLotPolygon,
    type DepotGate,
    type DepotGateKind,
    type RoadServiceDepot,
} from '#/roadService/depot';
import {
    getFrontDirection,
    isPointInFootprint,
    type MapPose,
} from '#/roadService/mapPose';
import {
    alignWithRoad,
    doConvexShapesOverlap,
    getRoadLayout,
    isInsideBuildArea,
    overlapsRoad,
} from '#/roadService/roadsidePlacement';
import { overlapsWorkZone } from '#/roadService/workZone';
import { createStartingFleet } from '#/roadService/serviceVehicles';

/**
 * Describes a paved driveway from a gate to the edge of a road.
 */
export interface DepotDriveway {
    readonly gate: DepotGate;
    readonly kind: DepotGateKind;
    /**
     * Nearest position on the road centre line. It names the segment and the
     * progress that a future route uses to enter the lane graph.
     */
    readonly road: RoadSegmentHit;
    readonly roadLeft: RoadPoint;
    readonly roadRight: RoadPoint;
    /** Width of the land between the road and the far edge of its sidewalk. */
    readonly roadsideWidth: number;
}

/**
 * Explains why a depot cannot be placed.
 */
export type DepotPlacementError =
    | 'no-road-access'
    | 'outside-build-area'
    | 'overlaps-depot'
    | 'overlaps-road'
    | 'overlaps-work-zone'
    | 'too-close-to-junction';

/**
 * Describes a proposed depot and the first rule that it breaks.
 */
export interface DepotPlacement {
    readonly depot: RoadServiceDepot;
    readonly driveways: readonly DepotDriveway[];
    readonly error: DepotPlacementError | null;
}

interface PlacementContext {
    readonly junctions: RoadPavementLayout;
    readonly layout: RoadRenderLayout;
}

/** Longest driveway between a gate and the road pavement. */
const MAXIMUM_DRIVEWAY_LENGTH: number = 3;
const JUNCTION_CLEARANCE: number = 0.8;
const MINIMUM_JUNCTION_ROADS: number = 3;
const RAY_STEP: number = 0.05;
const RAY_RADIUS: number = 0.01;

const contexts: WeakMap<RoadNetwork, PlacementContext> = new WeakMap();

/**
 * Proposes a depot at a pointer position.
 *
 * Beside a road, the front is turned to the road and the lot is moved off the
 * pavement. The rotation offset is added to that direction.
 */
export function proposeDepotPlacement(
    network: RoadNetwork,
    depots: readonly RoadServiceDepot[],
    pointerPoint: RoadPoint,
    rotationOffsetRadians: number,
    halfAreaSize: number,
    id: string,
): DepotPlacement {
    const pose: MapPose = {
        position: pointerPoint,
        rotationRadians: rotationOffsetRadians,
    };
    const depot: RoadServiceDepot = {
        ...(alignWithRoad(network, pose, DEPOT_LOT) ?? pose),
        id,
        vehicles: createStartingFleet(id),
    };
    const driveways: readonly DepotDriveway[] = resolveDepotDriveways(
        network,
        depot,
    );

    return {
        depot,
        driveways,
        error: findPlacementError(
            network,
            depots,
            depot,
            driveways,
            halfAreaSize,
        ),
    };
}

/**
 * Connects the gates with the road in front of them.
 *
 * The result depends only on the current roads, so it stays correct after
 * splits, removals, and Undo. A gate without a road has no driveway, and a
 * highway has no driveways.
 */
export function resolveDepotDriveways(
    network: RoadNetwork,
    depot: RoadServiceDepot,
): readonly DepotDriveway[] {
    const { layout } = getContext(network);
    const direction: RoadPoint = getFrontDirection(depot);

    return getDepotGates(depot).flatMap((gate) => {
        const roadLeft = findPavementEdge(layout, gate.left, direction);
        const roadRight = findPavementEdge(layout, gate.right, direction);
        if (roadLeft === null || roadRight === null) return [];

        const road: RoadSegmentHit | null = findNearestRoadSegment(
            network,
            interpolatePoint(roadLeft, roadRight, 0.5),
        );

        const segment = network.segments.find(
            ({ id }) => id === road?.segmentId,
        );

        return road === null ||
            segment === undefined ||
            isHighwayProfile(segment.profile)
            ? []
            : [
                  {
                      gate,
                      kind: gate.kind,
                      road,
                      roadLeft,
                      roadRight,
                      roadsideWidth:
                          ROADSIDE_WIDTHS[getRoadSidewalkType(segment)],
                  },
              ];
    });
}

/**
 * Finds the depot whose lot contains a point.
 */
export function findDepotAtPoint(
    depots: readonly RoadServiceDepot[],
    point: RoadPoint,
): RoadServiceDepot | null {
    return (
        depots.find((depot) => isPointInFootprint(depot, DEPOT_LOT, point)) ??
        null
    );
}

function findPlacementError(
    network: RoadNetwork,
    depots: readonly RoadServiceDepot[],
    depot: RoadServiceDepot,
    driveways: readonly DepotDriveway[],
    halfAreaSize: number,
): DepotPlacementError | null {
    if (!isInsideBuildArea(getDepotLotPolygon(depot), halfAreaSize)) {
        return 'outside-build-area';
    }
    if (overlapsRoad(network, depot, DEPOT_LOT)) return 'overlaps-road';

    const shapes = getOccupiedShapes(depot, driveways);
    if (
        depots.some((other) =>
            getDepotOccupiedShapes(network, other).some((otherShape) =>
                shapes.some((shape) =>
                    doConvexShapesOverlap(shape, otherShape),
                ),
            ),
        )
    ) {
        return 'overlaps-depot';
    }
    if (shapes.some((shape) => overlapsWorkZone(depots, shape))) {
        return 'overlaps-work-zone';
    }
    if (driveways.length < getDepotGates(depot).length) return 'no-road-access';

    const { junctions } = getContext(network);
    return driveways.some(({ roadLeft, roadRight }) =>
        [roadLeft, roadRight].some((point) =>
            doesCircleIntersectRenderedPavement(
                junctions,
                point,
                JUNCTION_CLEARANCE,
            ),
        ),
    )
        ? 'too-close-to-junction'
        : null;
}

function getContext(network: RoadNetwork): PlacementContext {
    const existing: PlacementContext | undefined = contexts.get(network);
    if (existing !== undefined) return existing;

    const layout: RoadRenderLayout = getRoadLayout(network);
    const context: PlacementContext = {
        // A join of two roads is an ordinary part of the road.
        junctions: {
            junctions: layout.junctions.filter(
                ({ nodeId }) =>
                    network.segments.filter(
                        ({ endNodeId, startNodeId }) =>
                            startNodeId === nodeId || endNodeId === nodeId,
                    ).length >= MINIMUM_JUNCTION_ROADS,
            ),
            sections: [],
        },
        layout,
    };
    contexts.set(network, context);

    return context;
}

function findPavementEdge(
    layout: RoadRenderLayout,
    start: RoadPoint,
    direction: RoadPoint,
): RoadPoint | null {
    const steps: number = Math.round(MAXIMUM_DRIVEWAY_LENGTH / RAY_STEP);
    for (let step: number = 1; step <= steps; step += 1) {
        const point: RoadPoint = {
            x: start.x + direction.x * step * RAY_STEP,
            z: start.z + direction.z * step * RAY_STEP,
        };
        if (doesCircleIntersectRenderedPavement(layout, point, RAY_RADIUS)) {
            return point;
        }
    }

    return null;
}

/**
 * Returns the convex areas that a depot covers with its lot and driveways.
 */
export function getDepotOccupiedShapes(
    network: RoadNetwork,
    depot: RoadServiceDepot,
): readonly (readonly RoadPoint[])[] {
    return getOccupiedShapes(depot, resolveDepotDriveways(network, depot));
}

function getOccupiedShapes(
    depot: RoadServiceDepot,
    driveways: readonly DepotDriveway[],
): readonly (readonly RoadPoint[])[] {
    return [
        getDepotLotPolygon(depot),
        ...driveways.map(({ gate, roadLeft, roadRight }) => [
            gate.left,
            gate.right,
            roadRight,
            roadLeft,
        ]),
    ];
}
