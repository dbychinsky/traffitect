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
    findArrival,
    resolveParkingAccess,
    type ParkingAccess,
    type ParkingLanePosition,
} from '#/traffic/parking/parkingAccess';
import {
    addApproach,
    createArrivalPath,
    createDeparturePath,
    createLotExitPath,
    type ParkingPath,
} from '#/traffic/parking/parkingPath';
import {
    APPROACH_SIGNAL_DISTANCE,
    getArrivalSignal,
    getDepartureSignal,
    getExitSignal,
    getSideOfLane,
} from '#/traffic/parking/siteSignals';
import {
    createArrivalMotion,
    createParkingMotion,
    getParkingMotionPose,
    isParkingMotionFinished,
    YARD_SPEED,
    type ParkingMotion,
} from '#/traffic/parking/parkingMotion';
import {
    canStartSiteMotion,
    createSiteBody,
    getArrivalDelay,
    getTurnOffSeconds,
    type SiteBody,
} from '#/traffic/parking/siteTraffic';
import type { CalculatedRoute } from '#/traffic/routing/model';
import {
    findShortestRoute,
    type RouteSearchOptions,
} from '#/traffic/routing/routeFinder';
import type { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { getNonNegativeFiniteSeconds } from '#/traffic/vehicles/fixedStep';
import type {
    TurnSignalSide,
    VehicleSignalState,
} from '#/traffic/vehicles/signals/vehicleSignals';
import { getStableVehicleFraction } from '#/traffic/vehicles/vehicleMotionPlanning';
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
> & {
    /** Lights of a vehicle that the simulation does not move. */
    readonly signals?: VehicleSignalState;
    /** Signal of a turn off the road or onto it, which the lanes do not know. */
    readonly turnSignal?: TurnSignalSide;
};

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
    /** May use the marked spaces for people with disabilities. */
    readonly hasAccessiblePermit: boolean;
    readonly home: SpaceReference | null;
    readonly id: string;
    readonly typeId: VehicleTypeId;
    /** Way into the space, while the car is still on the road. */
    arrival: CarArrival | null;
    motion: ParkingMotion | null;
    /** Time of the next departure; a car at home waits for a request. */
    nextDepartureAt: number;
    /** Way back, kept while the car waits for a gap in the traffic. */
    plan: DeparturePlan | null;
    phase: CarPhase;
    space: SpaceReference | null;
    trip: CarTrip | null;
    tripCount: number;
    vehicleId: string;
    /** Signal of a car that comes close to its turn off the road. */
    approachSignal: TurnSignalSide | null;
    /** Location outside the map that the car returns to or comes from. */
    outsideLocationId: string | null;
}

interface CarArrival {
    /** The way is free, so the car does not stop on the road. */
    readonly isGranted: boolean;
    readonly motion: ParkingMotion;
    readonly retryAt: number;
}

interface DeparturePlan {
    readonly departure: ParkingLanePosition | null;
    readonly route: CalculatedRoute;
}

/** About one car of twenty. */
const ACCESSIBLE_PERMIT_SHARE: number = 0.05;
const MINIMUM_VISIT_SECONDS: number = 25;
const MAXIMUM_VISIT_SECONDS: number = 90;
const MINIMUM_REST_SECONDS: number = 15;
const UNREACHABLE_RETRY_SECONDS: number = 5;
/** Pause between two looks at a way that is not free. */
const SITE_RETRY_SECONDS: number = 0.2;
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
    private otherSiteBodies: readonly SiteBody[] = [];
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

    /** Sets the vehicles of other owners that move beside the road. */
    setOtherSiteBodies(bodies: readonly SiteBody[]): void {
        this.otherSiteBodies = bodies;
    }

    /** Returns the cars that move beside the road or wait there for a gap. */
    getSiteBodies(): readonly SiteBody[] {
        return this.cars.flatMap((car) => {
            const { arrival, motion, phase } = car;
            if (arrival !== null) {
                return [
                    createSiteBody(
                        car,
                        arrival.motion,
                        this.simulationSeconds,
                        {
                            isArriving: true,
                            isWaiting: !arrival.isGranted,
                        },
                    ),
                ];
            }

            return motion === null ||
                (phase !== 'leaving-lot' && this.isMotionFinished(car))
                ? []
                : [
                      createSiteBody(car, motion, this.simulationSeconds, {
                          isArriving: phase === 'parking',
                      }),
                  ];
        });
    }

    /** Returns whether a car moves between its space and the road. */
    private hasMovingCar(placeId: string): boolean {
        return this.cars.some(
            (car) =>
                car.space?.place.id === placeId && !this.isMotionFinished(car),
        );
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
        this.grantArrivals(simulation);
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

        const freeSpaces: readonly SpaceReference[] =
            this.getFreeSpaces(target);
        if (target.parkingIds !== undefined && freeSpaces.length === 0) {
            return { status: 'unavailable' };
        }

        const candidates: readonly TownCar[] =
            origin.parkingIds === undefined
                ? [this.createVisitor(origin.id)]
                : this.pickCarsAtHome(origin);
        let status: 'blocked' | 'unavailable' = 'unavailable';
        for (const car of candidates) {
            const destination: SpaceReference | null = this.pickSpace(
                car,
                freeSpaces,
            );
            if (target.parkingIds !== undefined && destination === null) {
                continue;
            }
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

            if (car.home === null) {
                this.cars.push(car);
                this.nextVisitorSequence += 1;
            }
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
            if (
                car.phase === 'parked' &&
                this.startLeavingLot(car, simulation)
            ) {
                continue;
            }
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
            if (car === undefined) return vehicle;

            return this.addTurnSignal(
                car,
                this.isMotionFinished(car)
                    ? vehicle
                    : { ...vehicle, ...this.getMotionPose(car) },
            );
        });
        for (const car of this.cars) {
            if (car.phase === 'driving' || car.phase === 'away') continue;

            const pose: ParkingPose | null =
                car.motion === null
                    ? getSpace(car.space)
                    : this.getMotionPose(car);
            if (pose === null) continue;
            displayed.push(
                this.addTurnSignal(car, {
                    headingRadians: pose.headingRadians,
                    id: car.id,
                    movementState: 'paused',
                    position: pose.position,
                    vehicleTypeId: car.typeId,
                }),
            );
        }

        return displayed;
    }

    private addTurnSignal(
        car: TownCar,
        vehicle: DisplayedVehicle,
    ): DisplayedVehicle {
        const turnSignal: TurnSignalSide | null =
            vehicle.position === null
                ? null
                : this.getTurnSignal(car, vehicle.position);

        return turnSignal === null ? vehicle : { ...vehicle, turnSignal };
    }

    private getTurnSignal(
        car: TownCar,
        position: RoadPoint,
    ): TurnSignalSide | null {
        const { arrival, motion, phase, plan } = car;
        if (phase === 'leaving-lot') {
            const departure = plan?.departure ?? null;

            return departure === null
                ? null
                : getExitSignal(position, departure.pose);
        }
        if (motion !== null && !this.isMotionFinished(car)) {
            return phase === 'parking'
                ? getArrivalSignal(position, motion)
                : getDepartureSignal(position, motion);
        }
        if (phase !== 'driving') return null;

        return arrival === null
            ? car.approachSignal
            : getArrivalSignal(position, arrival.motion);
    }

    private createCar(id: string, home: SpaceReference | null): TownCar {
        return {
            approachSignal: null,
            arrival: null,
            hasAccessiblePermit: hasAccessiblePermit(id, this.seed),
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

    /**
     * Creates the next visitor. It stays the next one until its trip starts, so
     * repeated requests do not search for a visitor with a permit.
     */
    private createVisitor(outsideLocationId: string): TownCar {
        const car: TownCar = this.createCar(
            `visitor-${this.nextVisitorSequence}`,
            null,
        );
        car.outsideLocationId = outsideLocationId;
        car.phase = 'away';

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
                !this.hasMovingCar(car.home.place.id),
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

    /** Lets cars turn off the road as soon as their way is free. */
    private grantArrivals(simulation: VehicleSimulation): void {
        for (const [vehicleId, car] of this.carsByVehicleId) {
            const destination = car.trip?.destination ?? null;
            car.approachSignal = null;
            if (destination !== null) {
                const near = simulation.getHeldArrival(vehicleId);
                if (near !== null && near.distance < APPROACH_SIGNAL_DISTANCE) {
                    car.approachSignal = getSideOfLane(
                        near.pose,
                        destination.place.entrance.position,
                    );
                }
            }
            if (
                destination === null ||
                car.arrival?.isGranted === true ||
                this.simulationSeconds < (car.arrival?.retryAt ?? 0)
            ) {
                continue;
            }

            const held = simulation.getHeldArrival(vehicleId);
            const delay: number | null =
                held === null ? null : getArrivalDelay(held);
            if (held === null || delay === null) {
                car.arrival = null;
                continue;
            }

            const { index, place } = destination;
            const { approach, pose } = findArrival(
                this.getAccess(place),
                held.pose,
            );
            const { approachSeconds, motion } = createArrivalMotion(
                createArrivalPath(pose, place, place.spaces[index]),
                approach,
                this.simulationSeconds + delay,
            );
            const isGranted: boolean = this.canStart(car, motion, simulation, {
                isArriving: true,
                lanePose: pose,
            });
            car.arrival = {
                isGranted,
                motion,
                retryAt: this.simulationSeconds + SITE_RETRY_SECONDS,
            };
            if (isGranted) {
                simulation.releaseArrival(
                    vehicleId,
                    approachSeconds + getTurnOffSeconds(car.typeId),
                );
            }
        }
    }

    private canStart(
        car: TownCar,
        motion: ParkingMotion,
        simulation: VehicleSimulation,
        {
            isArriving = false,
            lanePose,
            yieldsToWaiting,
        }: {
            readonly isArriving?: boolean;
            readonly lanePose?: ParkingPose;
            readonly yieldsToWaiting?: boolean;
        },
    ): boolean {
        return canStartSiteMotion(
            createSiteBody(car, motion, this.simulationSeconds, {
                isArriving,
            }),
            {
                bodies: [...this.getSiteBodies(), ...this.otherSiteBodies],
                road: simulation,
            },
            { lanePose, yieldsToWaiting },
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
            if (!isRoadClear(simulation.getVehicles(), departure.pose)) {
                return null;
            }
            path = addApproach(
                createDeparturePath(
                    departure.pose,
                    space.place,
                    space.place.spaces[space.index],
                ),
                departure.approach,
                'end',
            );
        }

        const motion: ParkingMotion | null =
            path === null ? null : this.createMotion(path);
        if (
            motion !== null &&
            departure !== null &&
            !this.canStart(car, motion, simulation, {
                lanePose: departure.pose,
                yieldsToWaiting: car.phase === 'parked',
            })
        ) {
            car.nextDepartureAt = this.simulationSeconds + SITE_RETRY_SECONDS;
            return null;
        }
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
                    : { arrivalSpeed: YARD_SPEED, waitsForArrival: true }),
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
    private startLeavingLot(
        car: TownCar,
        simulation: VehicleSimulation,
    ): boolean {
        if (car.space === null) return false;

        const { index, place } = car.space;
        const path: ParkingPath | null = createLotExitPath(
            place,
            place.spaces[index],
        );
        if (path === null) return false;

        const motion: ParkingMotion = this.createMotion(path);
        if (this.canStart(car, motion, simulation, { yieldsToWaiting: true })) {
            car.motion = motion;
            car.phase = 'leaving-lot';
        } else {
            car.nextDepartureAt = this.simulationSeconds + SITE_RETRY_SECONDS;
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
        car.arrival = null;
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

        car.arrival = null;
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

    /**
     * Returns a free space that a car may use. A car with a permit takes a marked
     * space if there is one, and no other car stands there.
     */
    private pickSpace(
        { hasAccessiblePermit }: TownCar,
        freeSpaces: readonly SpaceReference[],
    ): SpaceReference | null {
        const marked: readonly SpaceReference[] = hasAccessiblePermit
            ? freeSpaces.filter(isAccessibleSpace)
            : [];

        return this.pickRandom(
            marked.length > 0
                ? marked
                : freeSpaces.filter((space) => !isAccessibleSpace(space)),
        );
    }

    private createMotion(path: ParkingPath): ParkingMotion {
        return createParkingMotion(path, this.simulationSeconds);
    }

    private isMotionFinished({ motion }: TownCar): boolean {
        return isParkingMotionFinished(motion, this.simulationSeconds);
    }

    private getMotionPose(car: TownCar): ParkingPose | null {
        return car.motion === null
            ? null
            : getParkingMotionPose(
                  car.motion,
                  this.simulationSeconds,
                  car.phase === 'parking',
              );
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
export function isRoadClear(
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

/** The same car of the same town always has a permit or never. */
export function hasAccessiblePermit(carId: string, seed: number): boolean {
    return (
        getStableVehicleFraction(`${seed}:${carId}:permit`) <
        ACCESSIBLE_PERMIT_SHARE
    );
}

function isAccessibleSpace({ index, place }: SpaceReference): boolean {
    return place.spaces[index].isAccessible === true;
}

function getSpaceId({ index, place }: SpaceReference): string {
    return `${place.id}-car-${index + 1}`;
}

function getSpace(space: SpaceReference | null): ParkingPose | null {
    const parkingSpace: ParkingSpace | undefined =
        space?.place.spaces[space.index];

    return parkingSpace?.pose ?? null;
}
