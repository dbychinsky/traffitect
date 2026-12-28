import {
    getRoadMaximumPavementOffset,
    type RoadPoint,
    type RoadProfile,
} from '#/roads/model';
import {
    findNearestRoadSegment,
    findRoadDirectionAtHit,
    type RoadNetwork,
    type RoadSegmentHit,
} from '#/roads/network';
import {
    createRoadRenderLayout,
    type RoadPavementLayout,
    type RoadRenderLayout,
} from '#/roads/roadGeometry';
import {
    interpolatePoint,
    normalizeAngle,
} from '#/roads/roadNetworkPrimitives';
import { doesCircleIntersectRenderedPavement } from '#/roads/roadPavement';
import {
    DEPOT_LOT,
    getDepotFrontDirection,
    getDepotGates,
    getDepotLotPolygon,
    toDepotWorldPoint,
    type DepotGate,
    type DepotGateKind,
    type RoadServiceDepot,
} from '#/roadService/depot';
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
}

/**
 * Explains why a depot cannot be placed.
 */
export type DepotPlacementError =
    | 'no-road-access'
    | 'outside-build-area'
    | 'overlaps-depot'
    | 'overlaps-road'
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
    /** Driveways of placed depots, which the renderer reads every frame. */
    readonly driveways: WeakMap<RoadServiceDepot, readonly DepotDriveway[]>;
    readonly junctions: RoadPavementLayout;
    readonly layout: RoadRenderLayout;
}

/** Longest driveway between a gate and the road pavement. */
const MAXIMUM_DRIVEWAY_LENGTH: number = 3;
/** Keeps the lot outside the sidewalk, which is 0.325 wide. */
const ROAD_CLEARANCE: number = 0.45;
const CLEARANCE_SAMPLE_RADIUS: number = 0.4;
const CLEARANCE_SAMPLE_STEP: number = 0.5;
const JUNCTION_CLEARANCE: number = 0.8;
const MINIMUM_JUNCTION_ROADS: number = 3;
const RAY_STEP: number = 0.05;
const RAY_RADIUS: number = 0.01;
/** Distance from a road edge within which a proposal aligns with the road. */
const ALIGNMENT_DISTANCE: number = 6;
const SETBACK_STEP: number = 0.2;
const MAXIMUM_SETBACK_STEPS: number = 10;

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
    const depot: RoadServiceDepot = alignWithRoad(network, {
        id,
        position: pointerPoint,
        rotationRadians: rotationOffsetRadians,
        vehicles: createStartingFleet(id),
    });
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
 * splits, removals, and Undo. A gate without a road has no driveway.
 */
export function resolveDepotDriveways(
    network: RoadNetwork,
    depot: RoadServiceDepot,
): readonly DepotDriveway[] {
    const { driveways: cache, layout } = getContext(network);
    const existing: readonly DepotDriveway[] | undefined = cache.get(depot);
    if (existing !== undefined) return existing;

    const direction: RoadPoint = getDepotFrontDirection(depot);
    const driveways = getDepotGates(depot).flatMap((gate): DepotDriveway[] => {
        const roadLeft = findPavementEdge(layout, gate.left, direction);
        const roadRight = findPavementEdge(layout, gate.right, direction);
        if (roadLeft === null || roadRight === null) return [];

        const road: RoadSegmentHit | null = findNearestRoadSegment(
            network,
            interpolatePoint(roadLeft, roadRight, 0.5),
        );

        return road === null
            ? []
            : [{ gate, kind: gate.kind, road, roadLeft, roadRight }];
    });
    cache.set(depot, driveways);

    return driveways;
}

/**
 * Finds the depot whose lot contains a point.
 */
export function findDepotAtPoint(
    depots: readonly RoadServiceDepot[],
    point: RoadPoint,
): RoadServiceDepot | null {
    return (
        depots.find((depot) => {
            const { x: frontX, z: frontZ } = getDepotFrontDirection(depot);
            const dx: number = point.x - depot.position.x;
            const dz: number = point.z - depot.position.z;

            return (
                Math.abs(dx * frontX + dz * frontZ) <= DEPOT_LOT.depth / 2 &&
                Math.abs(dx * frontZ - dz * frontX) <= DEPOT_LOT.width / 2
            );
        }) ?? null
    );
}

function alignWithRoad(
    network: RoadNetwork,
    proposal: RoadServiceDepot,
): RoadServiceDepot {
    const hit: RoadSegmentHit | null = findNearestRoadSegment(
        network,
        proposal.position,
        ALIGNMENT_DISTANCE,
    );
    const roadAngle: number | null =
        hit === null ? null : findRoadDirectionAtHit(network, hit);
    const profile: RoadProfile | undefined = network.segments.find(
        (segment) => segment.id === hit?.segmentId,
    )?.profile;
    if (hit === null || roadAngle === null || profile === undefined) {
        return proposal;
    }

    const normal: RoadPoint = {
        x: -Math.sin(roadAngle),
        z: Math.cos(roadAngle),
    };
    const pointerOffset: number =
        (proposal.position.x - hit.point.x) * normal.x +
        (proposal.position.z - hit.point.z) * normal.z;
    const side: number = pointerOffset < 0 ? -1 : 1;
    const away: RoadPoint = { x: normal.x * side, z: normal.z * side };
    const offset: number = proposal.rotationRadians;
    const halfExtent: number =
        (DEPOT_LOT.depth * Math.abs(Math.cos(offset)) +
            DEPOT_LOT.width * Math.abs(Math.sin(offset))) /
        2;
    const minimumDistance: number =
        getRoadMaximumPavementOffset(profile) + ROAD_CLEARANCE + halfExtent;

    function atDistance(distance: number): RoadServiceDepot {
        return {
            ...proposal,
            position: {
                x: hit!.point.x + away.x * distance,
                z: hit!.point.z + away.z * distance,
            },
            // The local back direction, positive z, points away from the road.
            rotationRadians: normalizeAngle(
                Math.atan2(away.x, away.z) + offset,
            ),
        };
    }

    const distance: number = Math.max(Math.abs(pointerOffset), minimumDistance);
    let depot: RoadServiceDepot = atDistance(distance);
    // The inside of a curve bends toward the corners of the lot.
    for (
        let step: number = 1;
        step <= MAXIMUM_SETBACK_STEPS && overlapsRoad(network, depot);
        step += 1
    ) {
        depot = atDistance(distance + step * SETBACK_STEP);
    }

    return depot;
}

function findPlacementError(
    network: RoadNetwork,
    depots: readonly RoadServiceDepot[],
    depot: RoadServiceDepot,
    driveways: readonly DepotDriveway[],
    halfAreaSize: number,
): DepotPlacementError | null {
    if (
        getDepotLotPolygon(depot).some(
            ({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) > halfAreaSize,
        )
    ) {
        return 'outside-build-area';
    }
    if (overlapsRoad(network, depot)) return 'overlaps-road';

    const shapes = getOccupiedShapes(depot, driveways);
    if (
        depots.some((other) =>
            getOccupiedShapes(
                other,
                resolveDepotDriveways(network, other),
            ).some((otherShape) =>
                shapes.some((shape) =>
                    doConvexShapesOverlap(shape, otherShape),
                ),
            ),
        )
    ) {
        return 'overlaps-depot';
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

    const layout: RoadRenderLayout = createRoadRenderLayout(network);
    const context: PlacementContext = {
        driveways: new WeakMap(),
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

/** Tests the complete lot with overlapping circles, including a clearance. */
function overlapsRoad(network: RoadNetwork, depot: RoadServiceDepot): boolean {
    const { layout } = getContext(network);
    const columns: number = Math.ceil(DEPOT_LOT.width / CLEARANCE_SAMPLE_STEP);
    const rows: number = Math.ceil(DEPOT_LOT.depth / CLEARANCE_SAMPLE_STEP);

    for (let column: number = 0; column <= columns; column += 1) {
        for (let row: number = 0; row <= rows; row += 1) {
            const point: RoadPoint = toDepotWorldPoint(
                depot,
                (column / columns - 0.5) * DEPOT_LOT.width,
                (row / rows - 0.5) * DEPOT_LOT.depth,
            );
            if (
                doesCircleIntersectRenderedPavement(
                    layout,
                    point,
                    CLEARANCE_SAMPLE_RADIUS,
                )
            ) {
                return true;
            }
        }
    }

    return false;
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

/** Tests two convex shapes with the separating axis theorem. */
function doConvexShapesOverlap(
    first: readonly RoadPoint[],
    second: readonly RoadPoint[],
): boolean {
    return ![first, second].some((shape) =>
        shape.some((point, index) => {
            const next: RoadPoint = shape[(index + 1) % shape.length];
            const axis: RoadPoint = {
                x: next.z - point.z,
                z: point.x - next.x,
            };
            const project = (corner: RoadPoint): number =>
                corner.x * axis.x + corner.z * axis.z;
            const firstRange: readonly number[] = first.map(project);
            const secondRange: readonly number[] = second.map(project);

            return (
                Math.max(...firstRange) <= Math.min(...secondRange) ||
                Math.max(...secondRange) <= Math.min(...firstRange)
            );
        }),
    );
}
