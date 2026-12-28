import type { RoadPoint } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { calculateRoadPathLength } from '#/roads/roadNetworkPrimitives';
import type { RoadServiceDepot } from '#/roadService/depot';
import {
    createDepotEntrance,
    createDepotExit,
} from '#/roadService/depotAccess';
import type { ServiceVehicle } from '#/roadService/serviceVehicles';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    findClosestLanePosition,
    type LanePositionSelection,
} from '#/traffic/lanes/laneInspection';
import type {
    RoutingLanePosition,
    RoutingResult,
} from '#/traffic/routing/model';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type {
    RoadsideAccess,
    RoadsideTripStatus,
} from '#/traffic/vehicles/roadsideAccess';
import type { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

/**
 * Contains the parts of the map that a dispatch depends on.
 */
export interface ServiceDispatchMap {
    readonly depots: readonly RoadServiceDepot[];
    readonly graph: LaneGraph;
    readonly network: RoadNetwork;
}

/**
 * Explains the result of a dispatch request.
 */
export type ServiceDispatchResult = 'accepted' | 'no-road' | 'no-route';

interface ActiveDispatch {
    readonly depot: RoadServiceDepot;
    isReturning: boolean;
    readonly vehicle: ServiceVehicle;
}

interface Departure {
    readonly depot: RoadServiceDepot;
    readonly distance: number;
    readonly exit: RoadsideAccess;
    readonly vehicle: ServiceVehicle;
}

/**
 * Controls the one service car that can be on a trip.
 *
 * It selects a depot and connects it with the vehicle simulation, which moves
 * the car. The trip is not a part of the map.
 */
export class ServiceDispatch {
    private active: ActiveDispatch | null = null;

    /**
     * Sends the service car to a point on a road.
     *
     * Without a car on the road, the depot with the shortest route sends one.
     * A rejected request changes nothing.
     */
    send(
        simulation: VehicleSimulation,
        map: ServiceDispatchMap,
        point: RoadPoint,
    ): ServiceDispatchResult {
        const destinations: readonly RoutingLanePosition[] =
            findRoadDestinations(map.graph, point);
        if (destinations.length === 0) return 'no-road';

        const { active } = this;
        if (active !== null) {
            const isAccepted: boolean = destinations.some((destination) =>
                simulation.redirectRoadsideTrip(active.vehicle.id, destination),
            );
            if (isAccepted) active.isReturning = false;

            return isAccepted ? 'accepted' : 'no-route';
        }

        for (const destination of destinations) {
            const departure: Departure | null = findDeparture(map, destination);
            if (
                departure !== null &&
                simulation.startRoadsideTrip(
                    departure.vehicle.id,
                    departure.exit,
                    destination,
                    'service-car',
                )
            ) {
                this.active = {
                    depot: departure.depot,
                    isReturning: false,
                    vehicle: departure.vehicle,
                };
                return 'accepted';
            }
        }

        return 'no-route';
    }

    /**
     * Sends the service car back to its parking space.
     *
     * Without a route the car keeps its current order. It returns once a road
     * edit opens a route.
     */
    recall(
        simulation: VehicleSimulation,
        map: ServiceDispatchMap,
    ): ServiceDispatchResult {
        if (this.active === null) return 'no-route';
        this.active.isReturning = true;

        return this.startReturn(simulation, map, this.active)
            ? 'accepted'
            : 'no-route';
    }

    /**
     * Adapts the trip to an edited map.
     *
     * A car whose depot is gone leaves the simulation with it.
     */
    updateMap(simulation: VehicleSimulation, map: ServiceDispatchMap): void {
        const { active } = this;
        if (active === null) return;

        const depot: RoadServiceDepot | undefined = map.depots.find(
            ({ id }) => id === active.depot.id,
        );
        if (depot === undefined || !isSamePlace(depot, active.depot)) {
            simulation.reset(active.vehicle.id);
            this.active = null;
            return;
        }

        simulation.replaceRoadsideExit(
            active.vehicle.id,
            createDepotExit(
                map.network,
                map.graph,
                depot,
                active.vehicle.parkingSpaceId,
            ),
        );
        if (active.isReturning && !this.startReturn(simulation, map, active)) {
            simulation.closeRoadsideEntrance(active.vehicle.id);
        }
    }

    /**
     * Returns the depot of the car on a trip.
     */
    getDepot(): RoadServiceDepot | null {
        return this.active?.depot ?? null;
    }

    /**
     * Returns the car on a trip with its state, or null while it is parked.
     *
     * The dispatch ends when the simulation no longer contains the car.
     */
    update(simulation: VehicleSimulation): {
        readonly status: RoadsideTripStatus;
        readonly vehicleId: string;
    } | null {
        if (this.active === null) return null;

        const { isReturning, vehicle } = this.active;
        const status: RoadsideTripStatus | null =
            simulation.getRoadsideTripStatus(vehicle.id);
        if (status === null) {
            this.active = null;
            return null;
        }

        return {
            status:
                isReturning && status === 'arrived'
                    ? 'waiting-for-route'
                    : status,
            vehicleId: vehicle.id,
        };
    }

    private startReturn(
        simulation: VehicleSimulation,
        map: ServiceDispatchMap,
        { depot, vehicle }: ActiveDispatch,
    ): boolean {
        // A car that is still on the lot needs no entrance.
        if (simulation.cancelRoadsideDeparture(vehicle.id)) return true;

        const entrance: RoadsideAccess | null = createDepotEntrance(
            map.network,
            map.graph,
            depot,
            vehicle.parkingSpaceId,
        );

        return (
            entrance !== null &&
            simulation.returnRoadsideTrip(vehicle.id, entrance)
        );
    }
}

function findDeparture(
    { depots, graph, network }: ServiceDispatchMap,
    destination: RoutingLanePosition,
): Departure | null {
    let nearest: Departure | null = null;
    for (const depot of depots) {
        const vehicle: ServiceVehicle | undefined = depot.vehicles.find(
            ({ kind }) => kind === 'service-car',
        );
        const exit: RoadsideAccess | null =
            vehicle === undefined
                ? null
                : createDepotExit(
                      network,
                      graph,
                      depot,
                      vehicle.parkingSpaceId,
                  );
        if (vehicle === undefined || exit === null) continue;

        const result: RoutingResult = findShortestRoute(
            graph,
            exit.lane,
            destination,
        );
        if (
            result.success &&
            (nearest === null || result.route.distance < nearest.distance)
        ) {
            nearest = { depot, distance: result.route.distance, exit, vehicle };
        }
    }

    return nearest;
}

/**
 * Returns the lane under a point, then the other lanes beside it.
 */
function findRoadDestinations(
    graph: LaneGraph,
    point: RoadPoint,
): readonly RoutingLanePosition[] {
    const selected: LanePositionSelection | null = findClosestLanePosition(
        graph.lanes,
        point,
    );
    const lane: Lane | undefined = graph.lanes.find(
        ({ id }) => id === selected?.laneId,
    );
    if (selected === null || lane === undefined) return [];

    const progress: number =
        selected.distance / calculateRoadPathLength(lane.centerline);

    return [
        { distance: selected.distance, laneId: lane.id },
        ...graph.lanes
            .filter(
                ({ id, segmentId }) =>
                    segmentId === lane.segmentId && id !== lane.id,
            )
            .map((other) => ({
                distance:
                    calculateRoadPathLength(other.centerline) *
                    (other.direction === lane.direction
                        ? progress
                        : 1 - progress),
                laneId: other.id,
            })),
    ];
}

function isSamePlace(
    first: RoadServiceDepot,
    second: RoadServiceDepot,
): boolean {
    return (
        first.position.x === second.position.x &&
        first.position.z === second.position.z &&
        first.rotationRadians === second.rotationRadians
    );
}
