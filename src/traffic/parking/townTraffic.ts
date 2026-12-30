import {
    resolveTrafficLocationArrivalLanes,
    resolveTrafficLocationDepartureLanes,
    type ScenarioTrafficLocation,
    type ScenarioTrafficRelationship,
    type TrafficLocationLaneResolution,
} from '#/gameplay/scenarioTraffic';
import type { RoadPoint } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import type {
    ParkingPlace,
    ParkingPose,
    ParkingSpace,
} from '#/scenery/parking';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    resolveParkingAccess,
    type ParkingAccess,
    type ParkingLanePosition,
} from '#/traffic/parking/parkingAccess';
import {
    createArrivalPath,
    createDeparturePath,
    createLotExitPath,
    sampleParkingPath,
    type ParkingPath,
} from '#/traffic/parking/parkingPath';
import type { CalculatedRoute } from '#/traffic/routing/model';
import {
    findShortestRoute,
    type RouteSearchOptions,
} from '#/traffic/routing/routeFinder';
import type { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { getNonNegativeFiniteSeconds } from '#/traffic/vehicles/fixedStep';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import type { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import { createVehicleDriver } from '#/traffic/vehicles/vehicleDrivers';
import {
    selectVehicleTypeId,
    type VehicleTypeId,
} from '#/traffic/vehicles/vehicleTypes';

/**
 * Contains what the renderer needs to draw a moving or parked vehicle.
 */
export type DisplayedVehicle = Pick<
    Vehicle,
    'headingRadians' | 'id' | 'movementState' | 'position' | 'vehicleTypeId'
>;

/**
 * Reports the result of an attempt to start a requested trip.
 */
export type TownTripResult =
    | { readonly status: 'blocked' | 'unavailable' }
    | { readonly status: 'started'; readonly vehicle: Vehicle };

/**
 * Configures the cars and the destinations of a town.
 */
export interface TownTrafficOptions {
    readonly locations: readonly ScenarioTrafficLocation[];
    readonly places: ReadonlyMap<string, ParkingPlace>;
    readonly seed: number;
}

/** Identifies one space of a parking place. */
interface SpaceReference {
    readonly index: number;
    readonly place: ParkingPlace;
}

interface CarMotion {
    readonly path: ParkingPath;
    readonly seconds: number;
    readonly startedAt: number;
}

/**
 * Contains the way of a car to its next stop. A trip without a space ends on
 * the edge of the map.
 */
interface CarTrip {
    readonly destination: SpaceReference | null;
    readonly isReturn: boolean;
    readonly relationshipId: string;
}

type CarPhase =
    /** Stands in its space. */
    | 'parked'
    /** Drives through a lot to the entrance and waits there for a gap. */
    | 'leaving-lot'
    /** Belongs to the simulation, also while it moves to the lane. */
    | 'driving'
    /** Left the road and drives into its space. */
    | 'parking'
    /** Left the map and comes back later. */
    | 'away';

interface TownCar {
    readonly home: SpaceReference | null;
    readonly id: string;
    readonly typeId: VehicleTypeId;
    motion: CarMotion | null;
    /** Time of the next departure; a car at home waits for a request. */
    nextDepartureAt: number;
    /** Way back, kept while the car waits for a gap in the traffic. */
    plan: DeparturePlan | null;
    phase: CarPhase;
    space: SpaceReference | null;
    trip: CarTrip | null;
    tripCount: number;
    vehicleId: string;
    /** Location outside the map that the car returns to or comes from. */
    outsideLocationId: string | null;
}

interface DeparturePlan {
    readonly departure: ParkingLanePosition | null;
    readonly route: CalculatedRoute;
}

/** Speed at which a car leaves the lane and moves on private ground. */
const YARD_SPEED: number = 0.9;
/** The motion eases in or out, so its average is lower than its top speed. */
const EASING_SHARE: number = 1.5;
const MINIMUM_VISIT_SECONDS: number = 25;
const MAXIMUM_VISIT_SECONDS: number = 90;
const MINIMUM_REST_SECONDS: number = 15;
const UNREACHABLE_RETRY_SECONDS: number = 5;
/** Extra time that a driver accepts instead of crossing the other lane. */
const FAR_SIDE_PENALTY_SECONDS: number = 15;
const DEPARTURE_CANDIDATE_COUNT: number = 4;
/** A completed vehicle this close to an entrance has reached it. */
const ARRIVAL_TOLERANCE: number = 2.5;
/** Gap to a standing vehicle, and the time gap to a moving one. */
const MINIMUM_ROAD_GAP: number = 1.05;
const ROAD_GAP_SECONDS: number = 1.1;
const LANE_HALF_WIDTH: number = 0.32;
const TRIP_SEPARATOR: string = '#';

/**
 * Moves the cars of a town between homes, shops, and the edge of the map.
 *
 * Every parking space of a residential location owns one car. A car leaves its
 * home for a requested trip, stays at the destination for some time, and drives
 * back. Cars of visitors enter and leave the map on its external roads.
 *
 * `VehicleSimulation` moves the cars on the road. This class only moves them
 * between a lane and a parking space.
 */
export class TownTraffic {
    private readonly accessByPlaceId: Map<string, ParkingAccess> = new Map();
    private readonly carsByVehicleId: Map<string, TownCar> = new Map();
    private readonly locations: ReadonlyMap<string, ScenarioTrafficLocation>;
    private readonly occupiedSpaces: Set<string> = new Set();
    private readonly places: ReadonlyMap<string, ParkingPlace>;
    private readonly seed: number;
    private cars: TownCar[] = [];
    private nextVisitorSequence: number = 1;
    private randomState: number;
    /** The clock of the simulation stops while no vehicle uses the roads. */
    private simulationSeconds: number = 0;

    constructor(
        private network: RoadNetwork,
        private graph: LaneGraph,
        { locations, places, seed }: TownTrafficOptions,
    ) {
        this.locations = new Map(
            locations.map((location) => [location.id, location]),
        );
        this.places = places;
        this.seed = seed;
        this.randomState = seed;
        this.reset();
    }

    /**
     * Returns whether trips of a relationship use parking spaces.
     */
    serves(relationship: ScenarioTrafficRelationship): boolean {
        return [
            relationship.originLocationId,
            relationship.destinationLocationId,
        ].some((id) => this.locations.get(id)?.parkingIds !== undefined);
    }

    /**
     * Uses edited roads for all later trips.
     */
    updateNetwork(network: RoadNetwork, graph: LaneGraph): void {
        this.network = network;
        this.graph = graph;
        this.accessByPlaceId.clear();
        for (const car of this.cars) car.plan = null;
    }

    /**
     * Returns all cars to their homes.
     */
    reset(): void {
        this.randomState = this.seed;
        this.simulationSeconds = 0;
        this.nextVisitorSequence = 1;
        this.carsByVehicleId.clear();
        this.occupiedSpaces.clear();
        this.cars = [...this.locations.values()]
            .filter(({ type }) => type === 'residential')
            .flatMap((location) => this.getSpaces(location))
            .map((home) => this.createCar(getSpaceId(home), home));
    }

    /**
     * Follows the simulation and returns the relationships of completed trips.
     *
     * The elapsed time continues all visits and movements beside the road.
     */
    update(
        simulation: VehicleSimulation,
        elapsedSeconds: number,
    ): readonly string[] {
        this.simulationSeconds += getNonNegativeFiniteSeconds(elapsedSeconds);
        const completedRelationshipIds: string[] = [];

        for (const [vehicleId, car] of [...this.carsByVehicleId]) {
            const vehicle: Vehicle | null = simulation.getVehicle(vehicleId);
            if (
                vehicle?.movementState === 'running' ||
                vehicle?.movementState === 'paused'
            ) {
                continue;
            }

            const { trip } = car;
            this.carsByVehicleId.delete(vehicleId);
            if (trip === null) continue;
            if (
                vehicle?.movementState === 'completed' &&
                this.hasArrived(vehicle, trip, car)
            ) {
                completedRelationshipIds.push(trip.relationshipId);
                this.finishTrip(car, trip, vehicle);
            } else {
                this.abandonTrip(car, trip);
            }
        }
        for (const car of this.cars) {
            if (car.phase === 'parking' && this.isMotionFinished(car)) {
                car.phase = 'parked';
                car.motion = null;
            }
        }

        return completedRelationshipIds;
    }

    /**
     * Starts a trip from a home or from the edge of the map.
     */
    startTrip(
        relationship: ScenarioTrafficRelationship,
        simulation: VehicleSimulation,
        generator: AutomaticTrafficGenerator,
    ): TownTripResult {
        const origin = this.locations.get(relationship.originLocationId);
        const target = this.locations.get(relationship.destinationLocationId);
        if (origin === undefined || target === undefined) {
            return { status: 'unavailable' };
        }
        if (!generator.canSpawn(simulation)) return { status: 'blocked' };

        const destination: SpaceReference | null =
            target.parkingIds === undefined
                ? null
                : this.pickRandom(this.getFreeSpaces(target));
        if (target.parkingIds !== undefined && destination === null) {
            return { status: 'unavailable' };
        }

        const candidates: readonly TownCar[] =
            origin.parkingIds === undefined
                ? [this.createVisitor(origin.id)]
                : this.pickCarsAtHome(origin);
        let status: 'blocked' | 'unavailable' = 'unavailable';
        for (const car of candidates) {
            // A route search costs much more than a look at the road.
            if (!this.hasGap(car, simulation)) {
                status = 'blocked';
                continue;
            }

            const plan: DeparturePlan | null = this.createPlan(
                car.space?.place ?? origin,
                destination?.place ?? target,
                simulation.getTripRouteOptions(),
            );
            if (plan === null) continue;

            const vehicle: Vehicle | null = this.depart(
                car,
                plan,
                {
                    destination,
                    isReturn: false,
                    relationshipId: relationship.id,
                },
                simulation,
                generator,
            );
            if (vehicle === null) {
                status = 'blocked';
                continue;
            }

            if (car.home === null) this.cars.push(car);
            if (destination === null) car.outsideLocationId = target.id;
            if (destination !== null) {
                this.occupiedSpaces.add(getSpaceId(destination));
            }
            return { status: 'started', vehicle };
        }

        return { status };
    }

    /**
     * Sends cars back whose visit is over and returns the relationship of every
     * started trip.
     */
    startReturnTrips(
        simulation: VehicleSimulation,
        generator: AutomaticTrafficGenerator,
    ): readonly string[] {
        const startedRelationshipIds: string[] = [];
        let plannedCount: number = 0;

        for (const car of this.cars) {
            const { trip } = car;
            if (
                trip === null ||
                (car.phase !== 'parked' &&
                    car.phase !== 'away' &&
                    car.phase !== 'leaving-lot') ||
                this.simulationSeconds < car.nextDepartureAt ||
                !this.isMotionFinished(car)
            ) {
                continue;
            }

            if (car.plan === null) {
                // Searching one route per call keeps a frame short.
                if (plannedCount > 0) continue;
                plannedCount += 1;
                car.plan = this.createReturnPlan(
                    car,
                    simulation.getTripRouteOptions(),
                );
            }
            if (car.plan === null) {
                car.nextDepartureAt =
                    this.simulationSeconds + UNREACHABLE_RETRY_SECONDS;
                continue;
            }
            if (car.phase === 'parked' && this.startLeavingLot(car)) continue;
            if (!generator.canSpawn(simulation)) continue;

            const { space } = car;
            const vehicle: Vehicle | null = this.depart(
                car,
                car.plan,
                { ...trip, destination: car.home, isReturn: true },
                simulation,
                generator,
            );
            if (vehicle === null) continue;

            if (space !== null) this.occupiedSpaces.delete(getSpaceId(space));
            startedRelationshipIds.push(trip.relationshipId);
        }

        return startedRelationshipIds;
    }

    /**
     * Adds the parked cars to the vehicles of the simulation.
     *
     * A car that still moves from its space to the lane is shown there and not
     * at its position in the simulation.
     */
    getDisplayedVehicles(
        vehicles: readonly Vehicle[],
    ): readonly DisplayedVehicle[] {
        const displayed: DisplayedVehicle[] = vehicles.map((vehicle) => {
            const car = this.carsByVehicleId.get(vehicle.id);

            return car === undefined || this.isMotionFinished(car)
                ? vehicle
                : { ...vehicle, ...this.getMotionPose(car) };
        });
        for (const car of this.cars) {
            if (car.phase === 'driving' || car.phase === 'away') continue;

            const pose: ParkingPose | null =
                car.motion === null
                    ? getSpace(car.space)
                    : this.getMotionPose(car);
            if (pose === null) continue;
            displayed.push({
                headingRadians: pose.headingRadians,
                id: car.id,
                movementState: 'paused',
                position: pose.position,
                vehicleTypeId: car.typeId,
            });
        }

        return displayed;
    }

    private createCar(id: string, home: SpaceReference | null): TownCar {
        return {
            home,
            id,
            motion: null,
            nextDepartureAt: 0,
            outsideLocationId: null,
            phase: 'parked',
            plan: null,
            space: home,
            trip: null,
            tripCount: 0,
            typeId: selectVehicleTypeId('passenger-car', this.nextRandomUnit()),
            vehicleId: id,
        };
    }

    private createVisitor(outsideLocationId: string): TownCar {
        const car: TownCar = this.createCar(
            `visitor-${this.nextVisitorSequence}`,
            null,
        );
        car.outsideLocationId = outsideLocationId;
        car.phase = 'away';
        this.nextVisitorSequence += 1;

        return car;
    }

    private pickCarsAtHome(origin: ScenarioTrafficLocation): TownCar[] {
        const placeIds: ReadonlySet<string> = new Set(origin.parkingIds);
        const available: TownCar[] = this.cars.filter(
            (car) =>
                car.phase === 'parked' &&
                car.trip === null &&
                car.home !== null &&
                placeIds.has(car.home.place.id) &&
                car.nextDepartureAt <= this.simulationSeconds &&
                !this.isPlaceBusy(car.home.place),
        );
        const picked: TownCar[] = [];
        while (
            picked.length < DEPARTURE_CANDIDATE_COUNT &&
            available.length > 0
        ) {
            const index: number = Math.floor(
                this.nextRandomUnit() * available.length,
            );
            picked.push(...available.splice(index, 1));
        }

        return picked;
    }

    /** Returns whether a car could leave its home on one side of the road. */
    private hasGap({ space }: TownCar, simulation: VehicleSimulation): boolean {
        if (space === null) return true;

        const { departures } = this.getAccess(space.place);

        // Without a road there is nothing to wait for.
        return (
            departures.length === 0 ||
            departures.some(({ pose }) =>
                isRoadClear(simulation.getVehicles(), pose),
            )
        );
    }

    /** Cars beside each other would touch if they moved at the same time. */
    private isPlaceBusy({ id }: ParkingPlace): boolean {
        return this.cars.some(
            (car) => car.space?.place.id === id && !this.isMotionFinished(car),
        );
    }

    private depart(
        car: TownCar,
        { departure, route }: DeparturePlan,
        trip: CarTrip,
        simulation: VehicleSimulation,
        generator: AutomaticTrafficGenerator,
    ): Vehicle | null {
        const { space } = car;
        let path: ParkingPath | null = null;
        if (space !== null && departure !== null) {
            if (
                (car.phase === 'parked' && this.isPlaceBusy(space.place)) ||
                !isRoadClear(simulation.getVehicles(), departure.pose)
            ) {
                return null;
            }
            path = createDeparturePath(
                departure.pose,
                space.place,
                space.place.spaces[space.index],
            );
        }

        const motion: CarMotion | null =
            path === null ? null : this.createMotion(path);
        const vehicleId: string = `${car.id}${TRIP_SEPARATOR}${car.tripCount + 1}`;
        const { vehicle } = generator.trySpawnRoute(
            vehicleId,
            route,
            simulation,
            car.typeId,
            {
                // A car keeps its driver on every trip.
                driver: createVehicleDriver(car.typeId, car.id),
                ...(trip.destination === null
                    ? {}
                    : { arrivalSpeed: YARD_SPEED }),
                ...(motion === null
                    ? {}
                    : { departureHoldSeconds: motion.seconds }),
            },
        );
        if (vehicle === null) return null;

        car.motion = motion;
        car.phase = 'driving';
        car.plan = null;
        car.trip = trip;
        car.tripCount += 1;
        car.vehicleId = vehicleId;
        this.carsByVehicleId.set(vehicleId, car);

        return vehicle;
    }

    /** Returns false for a space directly beside the road. */
    private startLeavingLot(car: TownCar): boolean {
        if (car.space === null) return false;

        const { index, place } = car.space;
        const path: ParkingPath | null = createLotExitPath(
            place,
            place.spaces[index],
        );
        if (path === null) return false;

        // One car at a time drives through the aisle.
        if (!this.isPlaceBusy(place)) {
            car.motion = this.createMotion(path);
            car.phase = 'leaving-lot';
        }
        return true;
    }

    private finishTrip(car: TownCar, trip: CarTrip, vehicle: Vehicle): void {
        car.plan = null;
        if (trip.destination === null) {
            this.leaveMap(car, trip);
            return;
        }

        const { index, place } = trip.destination;
        car.space = trip.destination;
        car.phase = 'parking';
        car.motion = this.createMotion(
            createArrivalPath(
                {
                    headingRadians: vehicle.headingRadians,
                    position: vehicle.position ?? place.entrance.position,
                },
                place,
                place.spaces[index],
            ),
        );
        if (trip.isReturn) {
            car.trip = null;
            car.nextDepartureAt = this.simulationSeconds + MINIMUM_REST_SECONDS;
        } else {
            car.nextDepartureAt = this.simulationSeconds + this.pickVisitTime();
        }
    }

    private leaveMap(car: TownCar, trip: CarTrip): void {
        if (trip.isReturn || car.home === null) {
            this.cars = this.cars.filter((candidate) => candidate !== car);
            return;
        }

        car.space = null;
        car.motion = null;
        car.phase = 'away';
        car.nextDepartureAt = this.simulationSeconds + this.pickVisitTime();
    }

    /** A removed road or a lost route ends a trip; residents start again. */
    private abandonTrip(car: TownCar, { destination }: CarTrip): void {
        if (destination !== null && destination !== car.home) {
            this.occupiedSpaces.delete(getSpaceId(destination));
        }
        if (car.home === null) {
            this.cars = this.cars.filter((candidate) => candidate !== car);
            return;
        }

        car.motion = null;
        car.phase = 'parked';
        car.plan = null;
        car.space = car.home;
        car.trip = null;
        car.nextDepartureAt = this.simulationSeconds + MINIMUM_REST_SECONDS;
    }

    private hasArrived(
        { path, position }: Vehicle,
        { destination }: CarTrip,
        car: TownCar,
    ): boolean {
        if (position === null) return false;
        if (destination !== null) {
            const entrance = destination.place.entrance.position;

            return (
                Math.hypot(position.x - entrance.x, position.z - entrance.z) <=
                ARRIVAL_TOLERANCE
            );
        }

        const location = this.locations.get(car.outsideLocationId ?? '');
        const lanes: TrafficLocationLaneResolution | null =
            location === undefined
                ? null
                : resolveTrafficLocationArrivalLanes(
                      this.network,
                      this.graph,
                      location,
                  );

        return (
            lanes?.status === 'available' &&
            lanes.laneEndpoints.some(({ laneId }) => laneId === path?.id)
        );
    }

    private createReturnPlan(
        car: TownCar,
        routeOptions: RouteSearchOptions,
    ): DeparturePlan | null {
        const outside = this.locations.get(car.outsideLocationId ?? '');
        const origin = car.space?.place ?? outside;
        const target = car.home?.place ?? outside;

        return origin === undefined || target === undefined
            ? null
            : this.createPlan(origin, target, routeOptions);
    }

    private createPlan(
        origin: ParkingPlace | ScenarioTrafficLocation,
        target: ParkingPlace | ScenarioTrafficLocation,
        routeOptions: RouteSearchOptions,
    ): DeparturePlan | null {
        const highestSpeedLimit: number = this.getHighestSpeedLimit();
        const departures: readonly PlannedLanePosition[] =
            'spaces' in origin
                ? this.getAccess(origin).departures.map(createPlannedPosition)
                : this.getMapEdgeLanes(origin, 'departure');
        const arrivals: readonly PlannedLanePosition[] =
            'spaces' in target
                ? this.getAccess(target).arrivals.map(createPlannedPosition)
                : this.getMapEdgeLanes(target, 'arrival');
        let best: DeparturePlan | null = null;
        let bestCost: number = Infinity;

        for (const departure of departures) {
            for (const arrival of arrivals) {
                const penalty: number = departure.penalty + arrival.penalty;
                // No route is faster than a straight road with the highest limit.
                if (
                    penalty +
                        Math.hypot(
                            departure.point.x - arrival.point.x,
                            departure.point.z - arrival.point.z,
                        ) /
                            highestSpeedLimit >=
                    bestCost
                ) {
                    continue;
                }

                const result = findShortestRoute(
                    this.graph,
                    departure.position,
                    arrival.position,
                    routeOptions,
                );
                if (!result.success) continue;

                const cost: number = result.route.costSeconds + penalty;
                if (cost < bestCost) {
                    bestCost = cost;
                    best = { departure: departure.lane, route: result.route };
                }
            }
        }

        return best;
    }

    private getHighestSpeedLimit(): number {
        return this.graph.lanes.reduce(
            (highest, { speedLimit }) => Math.max(highest, speedLimit),
            0,
        );
    }

    private getMapEdgeLanes(
        location: ScenarioTrafficLocation,
        direction: 'arrival' | 'departure',
    ): readonly PlannedLanePosition[] {
        const isArrival: boolean = direction === 'arrival';
        const lanes: TrafficLocationLaneResolution = isArrival
            ? resolveTrafficLocationArrivalLanes(
                  this.network,
                  this.graph,
                  location,
              )
            : resolveTrafficLocationDepartureLanes(
                  this.network,
                  this.graph,
                  location,
              );
        if (lanes.status !== 'available') return [];

        return lanes.laneEndpoints.flatMap(({ laneId, length }) => {
            const point: RoadPoint | undefined = this.graph.lanes
                .find(({ id }) => id === laneId)
                ?.centerline.at(isArrival ? -1 : 0);

            return point === undefined
                ? []
                : [
                      {
                          lane: null,
                          penalty: 0,
                          point,
                          position: {
                              distance: isArrival ? length : 0,
                              laneId,
                          },
                      },
                  ];
        });
    }

    private getAccess(place: ParkingPlace): ParkingAccess {
        let access: ParkingAccess | undefined = this.accessByPlaceId.get(
            place.id,
        );
        if (access === undefined) {
            access = resolveParkingAccess(this.network, this.graph, place);
            this.accessByPlaceId.set(place.id, access);
        }

        return access;
    }

    private getSpaces({
        parkingIds = [],
    }: ScenarioTrafficLocation): SpaceReference[] {
        return parkingIds.flatMap((id) => {
            const place: ParkingPlace | undefined = this.places.get(id);

            return place === undefined
                ? []
                : place.spaces.map((_, index) => ({ index, place }));
        });
    }

    /** The spaces of a home belong to its own cars. */
    private getFreeSpaces(location: ScenarioTrafficLocation): SpaceReference[] {
        return location.type === 'residential'
            ? []
            : this.getSpaces(location).filter(
                  (space) => !this.occupiedSpaces.has(getSpaceId(space)),
              );
    }

    private createMotion(path: ParkingPath): CarMotion {
        return {
            path,
            seconds: (path.length * EASING_SHARE) / YARD_SPEED,
            startedAt: this.simulationSeconds,
        };
    }

    private isMotionFinished({ motion }: TownCar): boolean {
        return (
            motion === null ||
            this.simulationSeconds >= motion.startedAt + motion.seconds
        );
    }

    private getMotionPose(car: TownCar): ParkingPose | null {
        if (car.motion === null) return null;

        const { path, seconds, startedAt } = car.motion;
        const time: number =
            seconds === 0
                ? 1
                : Math.min(1, (this.simulationSeconds - startedAt) / seconds);
        // An arriving car keeps its speed at first and stops gently.
        const share: number =
            car.phase === 'parking'
                ? 1 - (1 - time) ** EASING_SHARE
                : time * time * (3 - 2 * time);

        return sampleParkingPath(path, share);
    }

    private pickVisitTime(): number {
        return (
            MINIMUM_VISIT_SECONDS +
            this.nextRandomUnit() *
                (MAXIMUM_VISIT_SECONDS - MINIMUM_VISIT_SECONDS)
        );
    }

    private pickRandom<Item>(items: readonly Item[]): Item | null {
        return items[Math.floor(this.nextRandomUnit() * items.length)] ?? null;
    }

    private nextRandomUnit(): number {
        let value: number = (this.randomState += 0x6d2b79f5);
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);

        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    }
}

/**
 * Returns the part of a vehicle ID that stays the same for all trips of a car.
 */
export function getCarId(vehicleId: string): string {
    return vehicleId.split(TRIP_SEPARATOR, 1)[0];
}

interface PlannedLanePosition {
    /** Position beside a parking place, or null at the edge of the map. */
    readonly lane: ParkingLanePosition | null;
    readonly penalty: number;
    readonly point: RoadPoint;
    readonly position: { readonly distance: number; readonly laneId: string };
}

function createPlannedPosition(lane: ParkingLanePosition): PlannedLanePosition {
    return {
        lane,
        penalty: lane.isNearSide ? 0 : FAR_SIDE_PENALTY_SECONDS,
        point: lane.pose.position,
        position: { distance: lane.distance, laneId: lane.laneId },
    };
}

/** Checks the lane beside an entrance, so that no driver has to brake hard. */
function isRoadClear(
    vehicles: readonly Vehicle[],
    { headingRadians, position }: ParkingPose,
): boolean {
    const forwardX: number = Math.cos(headingRadians);
    const forwardZ: number = Math.sin(headingRadians);

    return vehicles.every((vehicle) => {
        if (vehicle.position === null) return true;

        const x: number = vehicle.position.x - position.x;
        const z: number = vehicle.position.z - position.z;
        const ahead: number = x * forwardX + z * forwardZ;
        const aside: number = Math.abs(x * forwardZ - z * forwardX);
        if (aside > LANE_HALF_WIDTH) return true;

        return ahead >= 0
            ? ahead > MINIMUM_ROAD_GAP
            : -ahead > MINIMUM_ROAD_GAP + vehicle.speed * ROAD_GAP_SECONDS;
    });
}

function getSpaceId({ index, place }: SpaceReference): string {
    return `${place.id}-car-${index + 1}`;
}

function getSpace(space: SpaceReference | null): ParkingPose | null {
    const parkingSpace: ParkingSpace | undefined =
        space?.place.spaces[space.index];

    return parkingSpace?.pose ?? null;
}
