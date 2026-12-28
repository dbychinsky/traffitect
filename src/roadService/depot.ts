import type { RoadPoint } from '#/roads/model';
import {
    getParkingSpaceId,
    SERVICE_VEHICLE_KINDS,
    type ServiceVehicle,
} from '#/roadService/serviceVehicles';

/**
 * Describes a road service depot placed on the map.
 *
 * A depot is an independent object. It stores no road identifiers, because
 * its road access follows from the current roads.
 */
export interface RoadServiceDepot {
    readonly id: string;
    /** Centre of the paved lot. */
    readonly position: RoadPoint;
    /**
     * Rotation around the vertical axis, as in Three.js. At zero, the front of
     * the lot with both gates faces negative z.
     */
    readonly rotationRadians: number;
    /** Vehicles that belong to the depot. */
    readonly vehicles: readonly ServiceVehicle[];
}

/**
 * Describes one parking space for a service vehicle.
 */
export interface DepotParkingSpace {
    readonly id: string;
    readonly center: RoadPoint;
    /** Direction of a vehicle that is ready to leave, measured from x to z. */
    readonly headingRadians: number;
}

/**
 * Names the purpose of a gate for future vehicle routes.
 */
export type DepotGateKind = 'entrance' | 'exit';

/**
 * Describes one opening at the front edge of the lot.
 */
export interface DepotGate {
    readonly kind: DepotGateKind;
    readonly left: RoadPoint;
    readonly right: RoadPoint;
}

/** Describes a rectangle in depot coordinates; the front is at negative z. */
export interface DepotRectangle {
    readonly centerX: number;
    readonly centerZ: number;
    readonly depth: number;
    readonly width: number;
}

/** Paved area of the depot. One scene unit is about 5.85 m. */
export const DEPOT_LOT: DepotRectangle = Object.freeze({
    centerX: 0,
    centerZ: 0,
    depth: 4.6,
    width: 7.2,
});

/** Outline of the single-storey building. */
export const DEPOT_BUILDING: DepotRectangle = Object.freeze({
    centerX: -2,
    centerZ: 1.225,
    depth: 1.75,
    width: 2.8,
});

/** Area that holds all parking spaces beside the building. */
export const DEPOT_PARKING: DepotRectangle = Object.freeze({
    centerX: 1.6,
    centerZ: 1.225,
    depth: 1.75,
    width: 3.4,
});

/** Number of parking spaces: one for each vehicle of the starting fleet. */
export const DEPOT_PARKING_SPACE_COUNT: number = SERVICE_VEHICLE_KINDS.length;

/** Width of an entrance or exit. */
export const DEPOT_GATE_WIDTH: number = 0.9;

/**
 * Gate centres in depot coordinates.
 *
 * With right-hand traffic, vehicles on the near side of the road reach the
 * entrance first.
 */
export const DEPOT_GATE_CENTERS: Readonly<Record<DepotGateKind, number>> =
    Object.freeze({ entrance: -2.9, exit: 2.9 });

/**
 * Converts a point from depot coordinates to the map.
 */
export function toDepotWorldPoint(
    { position, rotationRadians }: RoadServiceDepot,
    x: number,
    z: number,
): RoadPoint {
    const cosine: number = Math.cos(rotationRadians);
    const sine: number = Math.sin(rotationRadians);

    return {
        x: position.x + x * cosine + z * sine,
        z: position.z - x * sine + z * cosine,
    };
}

/**
 * Returns the unit direction from the lot toward its road.
 */
export function getDepotFrontDirection({
    rotationRadians,
}: RoadServiceDepot): RoadPoint {
    return { x: -Math.sin(rotationRadians), z: -Math.cos(rotationRadians) };
}

/**
 * Returns the corners of the paved lot in order.
 */
export function getDepotLotPolygon(
    depot: RoadServiceDepot,
): readonly RoadPoint[] {
    const x: number = DEPOT_LOT.width / 2;
    const z: number = DEPOT_LOT.depth / 2;

    return [
        toDepotWorldPoint(depot, -x, -z),
        toDepotWorldPoint(depot, x, -z),
        toDepotWorldPoint(depot, x, z),
        toDepotWorldPoint(depot, -x, z),
    ];
}

/**
 * Returns the centre of a parking space across the lot, in depot coordinates.
 */
export function getParkingSpaceX(index: number): number {
    const { centerX, width } = DEPOT_PARKING;

    return (
        centerX -
        width / 2 +
        ((index + 0.5) * width) / DEPOT_PARKING_SPACE_COUNT
    );
}

/**
 * Returns the parking spaces of the service vehicles.
 */
export function getDepotParkingSpaces(
    depot: RoadServiceDepot,
): readonly DepotParkingSpace[] {
    const front: RoadPoint = getDepotFrontDirection(depot);

    return Array.from({ length: DEPOT_PARKING_SPACE_COUNT }, (_, index) => ({
        center: toDepotWorldPoint(
            depot,
            getParkingSpaceX(index),
            DEPOT_PARKING.centerZ,
        ),
        headingRadians: Math.atan2(front.z, front.x),
        id: getParkingSpaceId(index),
    }));
}

/**
 * Returns the entrance and the exit.
 */
export function getDepotGates(depot: RoadServiceDepot): readonly DepotGate[] {
    return (['entrance', 'exit'] as const).map((kind) => {
        const x: number = DEPOT_GATE_CENTERS[kind];
        const z: number = -DEPOT_LOT.depth / 2;

        return {
            kind,
            left: toDepotWorldPoint(depot, x - DEPOT_GATE_WIDTH / 2, z),
            right: toDepotWorldPoint(depot, x + DEPOT_GATE_WIDTH / 2, z),
        };
    });
}

/**
 * Creates an identifier that no existing depot uses.
 */
export function createDepotId(depots: readonly RoadServiceDepot[]): string {
    const ids: ReadonlySet<string> = new Set(depots.map(({ id }) => id));
    let sequence: number = 1;
    while (ids.has(`depot-${sequence}`)) sequence += 1;

    return `depot-${sequence}`;
}
