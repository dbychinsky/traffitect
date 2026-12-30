import { isHighwayProfile, type RoadPoint } from '#/roads/model';
import { findNearestRoadSegment, type RoadNetwork } from '#/roads/network';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import type { Address } from '#/scenery/addresses';
import type {
    EmergencyServiceId,
    EmergencyVehicle,
} from '#/scenery/emergencyVehicles';
import type {
    EmergencySite,
    ParkingPlace,
    ParkingPose,
} from '#/scenery/parking';
import type { SceneryObject } from '#/scenery/scenery';
import { resolveDutyPosts, type DutyPost } from '#/traffic/emergency/dutyPosts';
import type { EmergencyCall } from '#/traffic/emergency/emergencyDrive';
import {
    findCheapestRoute,
    type PriorityExit,
} from '#/traffic/emergency/emergencyTraffic';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    projectOntoLane,
    resolveParkingAccess,
    type ParkingLanePosition,
} from '#/traffic/parking/parkingAccess';
import {
    createFlowingMotion,
    createParkingMotion,
    getParkingMotionPose,
    getParkingMotionProgress,
    isParkingMotionFinished,
    YARD_SPEED,
    type ParkingMotion,
} from '#/traffic/parking/parkingMotion';
import {
    createArrivalPath,
    createDeparturePath,
    createLotExitPath,
    createUnloadedPath,
    createUnloadingPath,
    joinPaths,
    type ParkingPath,
    type UnloadingWay,
} from '#/traffic/parking/parkingPath';
import {
    APPROACH_SIGNAL_DISTANCE,
    getArrivalSignal,
    getDepartureSignal,
    getExitSignal,
    getSideOfLane,
} from '#/traffic/parking/siteSignals';
import {
    canStartSiteMotion,
    createSiteBody,
    getArrivalDelay,
    getCrossingBodies,
    getTurnOffSeconds,
    type SiteBody,
} from '#/traffic/parking/siteTraffic';
import {
    isRoadClear,
    type DisplayedVehicle,
} from '#/traffic/parking/townTraffic';
import { calculateLaneLength } from '#/traffic/routing/laneEndpoints';
import type {
    CalculatedRoute,
    RoutingLanePosition,
} from '#/traffic/routing/model';
import { getNonNegativeFiniteSeconds } from '#/traffic/vehicles/fixedStep';
import {
    SIGNALS_OFF,
    type TurnSignalSide,
} from '#/traffic/vehicles/signals/vehicleSignals';
import { createVehicleDriver } from '#/traffic/vehicles/vehicleDrivers';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
} from '#/traffic/vehicles/vehiclePath';
import type { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { VehicleTripOptions } from '#/traffic/vehicles/vehicleSimulationTypes';

type UnitPhase =
    /** Stands in its reserved space. */
    | 'parked'
    /** Drives under the canopy to the exit and waits there for a gap. */
    | 'leaving-site'
    /** Belongs to the simulation, also while it moves to the lane. */
    | 'driving'
    /** Left the road and drives to the main entrance of a building. */
    | 'entering-stop'
    /** Stands at the main entrance, or waits there for a free way back. */
    | 'at-stop'
    /** Left the road and drives into its space. */
    | 'parking'
    /** Left the road and brings a patient to the doors. */
    | 'delivering'
    /** Stands in front of the doors. */
    | 'unloading'
    /** Drives from the doors to its space. */
    | 'leaving-doors';

interface CallPlan {
    readonly address: Address;
    /** Stop on the building's side, which the vehicle reaches by a U-turn. */
    readonly sceneAfterTurn: RoutingLanePosition | null;
    /** Set when the trip leads to a post instead of an emergency. */
    readonly post: DutyPost | null;
    readonly departure: ParkingLanePosition;
    readonly returnTo: readonly RoutingLanePosition[];
    readonly route: CalculatedRoute;
}

/** Contains the calls of one service, which do not depend on the others. */
interface ServiceCalls {
    readonly id: EmergencyServiceId;
    nextCallAt: number;
    randomState: number;
}

/** Describes one vehicle, its phase, and its call. */
interface UnitState {
    readonly unit: EmergencyVehicle;
    /** The current trip ends at the doors for patients. */
    bringsPatient: boolean;
    /** Signal of a vehicle that comes close to its turn off the road. */
    approachSignal: TurnSignalSide | null;
    /** Signal while the vehicle pulls out of its post. */
    pullOutSignal: TurnSignalSide | null;
    /** Way into the space, while the vehicle is still on the road. */
    arrival: ParkingMotion | null;
    motion: ParkingMotion | null;
    /** Address of the current trip, until the vehicle drives back. */
    address: Address | null;
    /** Place at which the drivers on the road have to wait. */
    exit: PriorityExit | null;
    /** Time of the next look at a way that was not free. */
    nextCheckAt: number;
    phase: UnitPhase;
    plan: CallPlan | null;
    /** Post of the current duty, from the start until the way back. */
    post: DutyPost | null;
    tripCount: number;
    vehicleId: string;
    /** Way out of the space that is not free yet. */
    wantedMotion: ParkingMotion | null;
}

/** Tells the dispatch what other traffic does on the shared site. */
export interface EmergencyDispatchUpdate {
    /** New calls arrive only while the traffic runs. */
    readonly acceptsCalls: boolean;
    readonly elapsedSeconds: number;
    /** Cars of visitors that move beside the road. */
    readonly siteBodies: readonly SiteBody[];
}

/** A trip with priority to a place beside the road. */
const SITE_CALL: EmergencyCall = {
    endsAtSite: true,
    returnTo: [],
    sceneSeconds: 0,
};

/** The services start at different times. */
const FIRST_CALL_SECONDS: Readonly<Record<EmergencyServiceId, number>> = {
    medical: 6,
    police: 14,
};
const MINIMUM_CALL_PAUSE_SECONDS: number = 10;
const MAXIMUM_CALL_PAUSE_SECONDS: number = 25;
/** One patrol car at a time watches the traffic from a roadside. */
const FIRST_DUTY_SECONDS: number = 3;
const DUTY_SECONDS: number = 45;
const DUTY_PAUSE_SECONDS: number = 15;
const RETRY_SECONDS: number = 0.5;
/** Pause between two looks at a way that is not free. */
const SITE_RETRY_SECONDS: number = 0.2;
const SCENE_SECONDS: number = 7;
/** Distance between a stop and an entrance, with room for a turn. */
const ENTRANCE_GAP: number = 2.8;
/** Shifts of a stop along the street, the smallest first. */
const SCENE_SHIFTS: readonly number[] = [0, 0.5, -0.5, 1, -1, 1.5, -1.5];
/** Speed beside the road with beacons. */
const EMERGENCY_YARD_SPEED: number = 1.35;
/** Drivers on the road stop this long before an emergency vehicle arrives there. */
const EXIT_NOTICE_SECONDS: number = 4;
/** Oncoming drivers stop when an emergency vehicle is this close to its entrance. */
const ENTRY_NOTICE_DISTANCE: number = 7;
/** From here, an emergency vehicle joins a free road without a stop at the exit. */
const EXIT_DECISION_SECONDS: number = 2.5;
/** Share of the calls after which a patient is brought to the doors. */
const PATIENT_SHARE: number = 0.2;
const UNLOADING_SECONDS: number = 8;
/** Room at both ends of a road for stopping and turning around. */
const LANE_END_DISTANCE: number = 2;
/** Way between the U-turn before a scene and the scene. */
const TURN_ROOM: number = 3;
/** Time for which a vehicle holds traffic back at an exit. */
const EXIT_CLAIM_SECONDS: number = 12;
/** Time for which it then lets the traffic drive on. */
const EXIT_PAUSE_SECONDS: number = 8;
/** A building farther away has no street of its own. */
const MAXIMUM_STREET_DISTANCE: number = 6;
/** A call beside the base would not need a trip. */
const MINIMUM_CALL_DISTANCE: number = 6;
/** A completed vehicle this close to the entrance has reached it. */
const ARRIVAL_TOLERANCE: number = 2.5;

/**
 * Sends the ambulances and the patrol cars to the addresses of a map, and one
 * patrol car at a time to watch the traffic beside a street.
 *
 * `VehicleSimulation` moves them on the road. This class only selects the calls
 * and moves the vehicles between the road and their reserved spaces.
 */
export class EmergencyDispatch {
    private calls: readonly ServiceCalls[] = [];
    private duty = { nextAt: 0, randomState: 0 };
    private lastPostId: string | null = null;
    private otherSiteBodies: readonly SiteBody[] = [];
    private posts: readonly DutyPost[] = [];
    private simulationSeconds: number = 0;
    private states: readonly UnitState[] = [];

    constructor(
        private network: RoadNetwork,
        private graph: LaneGraph,
        private readonly units: readonly EmergencyVehicle[],
        private readonly addresses: readonly Address[],
        private readonly seed: number,
        /** Posts need an empty place beside a street. */
        private readonly scenery: readonly SceneryObject[],
    ) {
        this.posts = resolveDutyPosts(network, graph, scenery);
        this.reset();
    }

    /** Uses edited roads for all later calls. */
    updateNetwork(network: RoadNetwork, graph: LaneGraph): void {
        this.network = network;
        this.graph = graph;
        this.posts = resolveDutyPosts(network, graph, this.scenery);
        for (const state of this.states) {
            if (state.phase !== 'leaving-site') continue;
            state.phase = 'parked';
            state.address = null;
            state.exit = null;
            state.motion = null;
            state.plan = null;
            state.post = null;
            state.wantedMotion = null;
        }
    }

    /** Returns all vehicles to their spaces. */
    reset(): void {
        this.simulationSeconds = 0;
        this.duty = { nextAt: FIRST_DUTY_SECONDS, randomState: this.seed };
        this.lastPostId = null;
        this.calls = [...new Set(this.units.map(({ service }) => service))].map(
            (id) => ({
                id,
                nextCallAt: FIRST_CALL_SECONDS[id],
                randomState: this.seed,
            }),
        );
        this.states = this.units.map((unit) => ({
            address: null,
            approachSignal: null,
            pullOutSignal: null,
            unit,
            arrival: null,
            bringsPatient: false,
            exit: null,
            motion: null,
            nextCheckAt: 0,
            phase: 'parked',
            plan: null,
            post: null,
            tripCount: 0,
            vehicleId: unit.id,
            wantedMotion: null,
        }));
    }

    /** Follows the simulation and starts calls and trips. */
    update(
        simulation: VehicleSimulation,
        { acceptsCalls, elapsedSeconds, siteBodies }: EmergencyDispatchUpdate,
    ): void {
        this.simulationSeconds += getNonNegativeFiniteSeconds(elapsedSeconds);
        this.otherSiteBodies = siteBodies;
        for (const state of this.states) {
            this.updateState(state, simulation);
        }
        simulation.setCrossingBodies(
            getCrossingBodies([...siteBodies, ...this.getSiteBodies()]),
        );
        simulation.setPriorityExits(
            this.states.flatMap(({ exit }) => (exit === null ? [] : [exit])),
        );
        if (!acceptsCalls) return;

        for (const calls of this.calls) {
            if (this.simulationSeconds >= calls.nextCallAt) {
                this.receiveCall(calls);
            }
        }
        this.updateDuty();
    }

    /** Returns the vehicles that move beside the road or want to start. */
    getSiteBodies(): readonly SiteBody[] {
        return this.states.flatMap((state) => {
            const { arrival, motion, phase, wantedMotion } = state;
            if (wantedMotion !== null) {
                return [this.createBody(state, wantedMotion, false, true)];
            }
            if (arrival !== null) {
                return [this.createBody(state, arrival, true)];
            }

            const isStandingInTheWay: boolean =
                phase === 'leaving-site' || isStanding(phase);

            return motion === null ||
                (!isStandingInTheWay && this.isMotionFinished(state))
                ? []
                : [this.createBody(state, motion, isEnding(phase))];
        });
    }

    /**
     * Adds the emergency vehicles beside the road to the vehicles of the simulation.
     */
    getDisplayedVehicles(
        vehicles: readonly DisplayedVehicle[],
    ): readonly DisplayedVehicle[] {
        const joining: ReadonlyMap<string, UnitState> = new Map(
            this.states
                .filter(
                    (state) =>
                        state.phase === 'driving' &&
                        !this.isMotionFinished(state),
                )
                .map((state) => [state.vehicleId, state]),
        );

        const approaching: ReadonlyMap<string, UnitState> = new Map(
            this.states
                .filter(({ phase }) => phase === 'driving')
                .map((state) => [state.vehicleId, state]),
        );

        return [
            ...vehicles.map((vehicle) => {
                const state = joining.get(vehicle.id);
                const shown: DisplayedVehicle =
                    state === undefined
                        ? vehicle
                        : { ...vehicle, ...this.getPose(state) };
                const driver = approaching.get(vehicle.id);

                return driver === undefined
                    ? shown
                    : this.addTurnSignal(driver, shown);
            }),
            ...this.states
                .filter(({ phase }) => phase !== 'driving')
                .map((state): DisplayedVehicle =>
                    this.addTurnSignal(state, {
                        ...this.getPose(state),
                        id: state.unit.id,
                        movementState: 'paused',
                        signals: {
                            ...SIGNALS_OFF,
                            // A patrol car on duty needs no beacons.
                            beacons:
                                !isOnDuty(state) &&
                                (state.phase === 'leaving-site' ||
                                    isStanding(state.phase)),
                        },
                        vehicleTypeId: state.unit.vehicleTypeId,
                    }),
                ),
        ];
    }

    private addTurnSignal(
        state: UnitState,
        vehicle: DisplayedVehicle,
    ): DisplayedVehicle {
        const turnSignal: TurnSignalSide | null =
            vehicle.position === null
                ? null
                : this.getTurnSignal(state, vehicle.position);

        return turnSignal === null ? vehicle : { ...vehicle, turnSignal };
    }

    private getTurnSignal(
        state: UnitState,
        position: RoadPoint,
    ): TurnSignalSide | null {
        const { arrival, motion, phase, plan } = state;
        const isMoving: boolean = !this.isMotionFinished(state);
        switch (phase) {
            case 'leaving-site':
                return plan === null
                    ? null
                    : getExitSignal(position, plan.departure.pose);
            case 'driving':
                if (motion !== null && isMoving) {
                    return (
                        state.pullOutSignal ??
                        getDepartureSignal(position, motion)
                    );
                }
                return arrival === null
                    ? state.approachSignal
                    : getArrivalSignal(position, arrival);
            case 'entering-stop':
            case 'delivering':
            case 'parking':
                return motion !== null && isMoving
                    ? getArrivalSignal(position, motion)
                    : null;
            default:
                return null;
        }
    }

    private updateState(state: UnitState, simulation: VehicleSimulation): void {
        const { plan } = state;
        const isDue: boolean = this.simulationSeconds >= state.nextCheckAt;
        switch (state.phase) {
            case 'parked':
                if (plan !== null && isDue) this.leaveSite(state, simulation);
                return;
            case 'leaving-site':
                if (plan !== null) this.approachRoad(state, plan, simulation);
                return;
            case 'driving':
                state.approachSignal = this.getApproachSignal(
                    state,
                    simulation,
                );
                if (this.isMotionFinished(state) && state.arrival === null) {
                    state.exit = this.createEntry(state, simulation);
                }
                if (isDue) this.grantArrival(state, simulation);
                this.followTrip(state, simulation);
                return;
            case 'entering-stop':
                if (this.isMotionFinished(state)) {
                    state.exit = null;
                    state.phase = 'at-stop';
                    state.nextCheckAt =
                        this.simulationSeconds +
                        (state.post === null ? SCENE_SECONDS : DUTY_SECONDS);
                }
                return;
            case 'at-stop':
                if (isDue) this.leaveStop(state, simulation);
                return;
            case 'delivering':
                if (this.isMotionFinished(state)) {
                    state.exit = null;
                    state.phase = 'unloading';
                    state.nextCheckAt =
                        this.simulationSeconds + UNLOADING_SECONDS;
                }
                return;
            case 'unloading':
                if (isDue) this.leaveDoors(state, simulation);
                return;
            case 'leaving-doors':
            case 'parking':
                if (this.isMotionFinished(state)) this.returnHome(state);
        }
    }

    private leaveSite(state: UnitState, simulation: VehicleSimulation): void {
        const { laneWaypoints, site, spaceIndex } = state.unit;
        const path =
            site === null
                ? null
                : createLotExitPath(
                      site.exit ?? site.place,
                      site.place.spaces[spaceIndex],
                      site.exit === null ? [] : laneWaypoints,
                  );
        if (path === null) return;

        const motion = createParkingMotion(
            path,
            this.simulationSeconds,
            EMERGENCY_YARD_SPEED,
        );
        if (!this.canStart(state, motion, simulation)) {
            state.wantedMotion = motion;
            return;
        }
        state.wantedMotion = null;
        state.motion = motion;
        state.phase = 'leaving-site';
    }

    private leaveDoors(state: UnitState, simulation: VehicleSimulation): void {
        const { site, spaceIndex } = state.unit;
        const doors: UnloadingWay | null = getUnloadingWay(state.unit);
        const path: ParkingPath | null =
            site === null || doors === null
                ? null
                : createUnloadedPath(
                      site.place,
                      site.place.spaces[spaceIndex],
                      doors,
                  );
        if (path === null) return;

        const motion = createParkingMotion(path, this.simulationSeconds);
        if (!this.canStart(state, motion, simulation)) return;

        state.motion = motion;
        state.phase = 'leaving-doors';
    }

    private getApproachSignal(
        state: UnitState,
        simulation: VehicleSimulation,
    ): TurnSignalSide | null {
        const place: ParkingPlace | null = getDestination(state);
        const held = simulation.getHeldArrival(state.vehicleId);

        return place === null ||
            held === null ||
            held.distance >= APPROACH_SIGNAL_DISTANCE
            ? null
            : getSideOfLane(held.pose, place.entrance.position);
    }

    /** Lets a vehicle turn off the road as soon as its way is free. */
    private grantArrival(
        state: UnitState,
        simulation: VehicleSimulation,
    ): void {
        const place: ParkingPlace | null = getDestination(state);
        const held = simulation.getHeldArrival(state.vehicleId);
        const delay: number | null =
            held === null ? null : getArrivalDelay(held);
        if (place === null || held === null || delay === null) return;

        const motion: ParkingMotion = createParkingMotion(
            createSiteArrivalPath(state, place, held.pose),
            this.simulationSeconds + delay,
        );
        if (!this.canStart(state, motion, simulation, held.pose, true)) return;

        state.arrival = motion;
        simulation.releaseArrival(
            state.vehicleId,
            getTurnOffSeconds(state.unit.vehicleTypeId),
        );
    }

    private canStart(
        state: UnitState,
        motion: ParkingMotion,
        simulation: VehicleSimulation,
        lanePose: ParkingPose | null = null,
        isArriving: boolean = false,
    ): boolean {
        const canStart: boolean = canStartSiteMotion(
            this.createBody(state, motion, isArriving),
            {
                bodies: [...this.getSiteBodies(), ...this.otherSiteBodies],
                road: simulation,
            },
            { hasPriority: state.exit !== null, lanePose },
        );
        if (!canStart) {
            state.nextCheckAt = this.simulationSeconds + SITE_RETRY_SECONDS;
        }

        return canStart;
    }

    private createBody(
        { unit, vehicleId }: UnitState,
        motion: ParkingMotion,
        isArriving: boolean,
        isWaiting: boolean = false,
    ): SiteBody {
        return createSiteBody(
            { typeId: unit.vehicleTypeId, vehicleId },
            motion,
            this.simulationSeconds,
            { isArriving, isWaiting },
        );
    }

    /** Asks the drivers for room and joins the road as soon as it is free. */
    private approachRoad(
        state: UnitState,
        plan: CallPlan,
        simulation: VehicleSimulation,
    ): void {
        const { motion } = state;
        const { site } = state.unit;
        if (motion === null || site === null) return;

        const remaining: number =
            motion.startedAt + motion.seconds - this.simulationSeconds;
        if (remaining > EXIT_NOTICE_SECONDS) return;

        // Vehicles that queue across the exit cannot be held back, and the
        // ones held for it may block them. So the claim pauses now and then.
        const waited: number = Math.max(0, -remaining);
        const isClaiming: boolean =
            waited % (EXIT_CLAIM_SECONDS + EXIT_PAUSE_SECONDS) <
            EXIT_CLAIM_SECONDS;
        // Without beacons, a car waits for a gap like every driver.
        state.exit =
            plan.post === null && isClaiming
                ? this.createExit(site.exit ?? site.place, plan.departure)
                : null;
        if (
            remaining <= EXIT_DECISION_SECONDS &&
            this.simulationSeconds >= state.nextCheckAt
        ) {
            this.joinRoad(state, motion, plan, simulation);
        }
    }

    /**
     * Stops the oncoming drivers for a vehicle with beacons that is about to
     * turn off the road across their lane.
     */
    private createEntry(
        state: UnitState,
        simulation: VehicleSimulation,
    ): PriorityExit | null {
        const place: ParkingPlace | null = getDestination(state);
        const vehicle: Vehicle | null = simulation.getVehicle(state.vehicleId);
        const isUrgent: boolean =
            !isOnDuty(state) &&
            ((state.address?.stop ?? null) !== null || state.bringsPatient);
        if (
            !isUrgent ||
            place === null ||
            (simulation.getRemainingDistance(state.vehicleId) ?? Infinity) >
                ENTRY_NOTICE_DISTANCE
        ) {
            return null;
        }

        const lane: Lane | undefined = this.graph.lanes.find(
            ({ id }) => id === vehicle?.path?.id,
        );
        const arrival = resolveParkingAccess(
            this.network,
            this.graph,
            place,
        ).arrivals.find(({ laneId }) => laneId === lane?.id);

        return lane === undefined || arrival === undefined || arrival.isNearSide
            ? null
            : {
                  position: place.entrance.position,
                  segmentId: lane.segmentId,
                  startNodeId: lane.endNodeId,
              };
    }

    private createExit(
        { entrance }: ParkingPlace,
        { isNearSide, laneId }: ParkingLanePosition,
    ): PriorityExit | null {
        const lane: Lane | undefined = this.graph.lanes.find(
            ({ id }) => id === laneId,
        );

        return lane === undefined
            ? null
            : {
                  position: entrance.position,
                  segmentId: lane.segmentId,
                  // The way to the far side also crosses the near lane.
                  startNodeId: isNearSide ? lane.startNodeId : null,
              };
    }

    private joinRoad(
        state: UnitState,
        current: ParkingMotion,
        { address, departure, post, returnTo, route, sceneAfterTurn }: CallPlan,
        simulation: VehicleSimulation,
    ): void {
        const { site, spaceIndex } = state.unit;
        if (site === null) return;

        const { share, speed } = getParkingMotionProgress(
            current,
            this.simulationSeconds,
        );
        const motion: ParkingMotion = createFlowingMotion(
            joinPaths(
                current.path,
                share,
                createDeparturePath(
                    departure.pose,
                    site.exit ?? site.place,
                    site.place.spaces[spaceIndex],
                ),
            ),
            this.simulationSeconds,
            { end: EMERGENCY_YARD_SPEED, start: speed },
        );
        if (!this.canJoin(state, motion, departure.pose, simulation)) return;

        const bringsPatient: boolean = this.drawPatient(state.unit);
        const hasStarted: boolean = this.startTrip(
            state,
            motion,
            route,
            simulation,
            {
                departureSpeed: EMERGENCY_YARD_SPEED,
                ...(post === null
                    ? {
                          emergency:
                              address.stop === null
                                  ? {
                                        bringsPatient,
                                        returnTo,
                                        sceneSeconds: SCENE_SECONDS,
                                        ...(sceneAfterTurn && {
                                            sceneAfterTurn,
                                        }),
                                    }
                                  : SITE_CALL,
                      }
                    : {}),
            },
        );
        if (!hasStarted) return;

        state.address = address;
        state.bringsPatient = bringsPatient;
        state.plan = null;
        state.post = post;
        state.pullOutSignal = null;
    }

    /** Backs out of a stop and starts the way back to the base. */
    private leaveStop(state: UnitState, simulation: VehicleSimulation): void {
        const { address, unit, bringsPatient } = state;
        const stop: ParkingPlace | null = address?.stop ?? null;
        const { post } = state;
        const way =
            stop === null || unit.site === null
                ? null
                : post === null
                  ? this.findWay(stop, this.getReturnPositions(unit.site))
                  : this.findPostWay(post, this.getReturnPositions(unit.site));
        if (stop === null || way === null) {
            this.returnHome(state);
            return;
        }

        const { departure, route } = way;
        // Without a patient, the vehicle waits for a gap like every driver.
        state.exit = bringsPatient ? this.createExit(stop, departure) : null;
        const motion: ParkingMotion = createParkingMotion(
            // A car leaves its post forward, not backward like a driveway.
            post === null
                ? createDeparturePath(departure.pose, stop, stop.spaces[0])
                : createArrivalPath(stop.spaces[0].pose, stop, {
                      aisle: null,
                      pose: departure.pose,
                  }),
            this.simulationSeconds,
        );
        if (
            this.canJoin(state, motion, departure.pose, simulation) &&
            this.startTrip(
                state,
                motion,
                route,
                simulation,
                bringsPatient ? { emergency: SITE_CALL } : {},
            )
        ) {
            state.address = null;
            state.post = null;
            // A post lies on the right of its lane.
            state.pullOutSignal = post === null ? null : 'left';
        }
    }

    private canJoin(
        state: UnitState,
        motion: ParkingMotion,
        lanePose: ParkingPose,
        simulation: VehicleSimulation,
    ): boolean {
        const vehicles: readonly Vehicle[] = simulation
            .getVehicles()
            .filter(
                ({ id }) =>
                    state.exit === null || !simulation.isHeldForExit(id),
            );
        if (!isRoadClear(vehicles, lanePose)) {
            state.nextCheckAt = this.simulationSeconds + SITE_RETRY_SECONDS;
            return false;
        }

        return this.canStart(state, motion, simulation, lanePose);
    }

    /** Hands a vehicle over to the simulation. */
    private startTrip(
        state: UnitState,
        motion: ParkingMotion,
        route: CalculatedRoute,
        simulation: VehicleSimulation,
        options: Pick<VehicleTripOptions, 'departureSpeed' | 'emergency'>,
    ): boolean {
        const { id, vehicleTypeId } = state.unit;
        const vehicleId: string = `${id}#${state.tripCount + 1}`;
        const vehicle: Vehicle | null = simulation.spawn(
            vehicleId,
            route,
            0,
            0,
            undefined,
            vehicleTypeId,
            {
                arrivalSpeed: YARD_SPEED,
                departureHoldSeconds: motion.seconds,
                driver: createVehicleDriver(vehicleTypeId, id),
                waitsForArrival: true,
                ...options,
            },
        );
        if (vehicle === null) return false;

        state.motion = motion;
        state.phase = 'driving';
        state.tripCount += 1;
        state.vehicleId = vehicleId;
        return true;
    }

    private returnHome(state: UnitState): void {
        state.address = null;
        state.exit = null;
        state.motion = null;
        state.phase = 'parked';
        state.post = null;
    }

    private followTrip(state: UnitState, simulation: VehicleSimulation): void {
        const vehicle: Vehicle | null = simulation.getVehicle(state.vehicleId);
        if (
            vehicle?.movementState === 'running' ||
            vehicle?.movementState === 'paused'
        ) {
            return;
        }

        state.arrival = null;
        const place: ParkingPlace | null = getDestination(state);
        const isAtSite: boolean =
            vehicle?.movementState === 'completed' &&
            vehicle.position !== null &&
            place !== null &&
            Math.hypot(
                vehicle.position.x - place.entrance.position.x,
                vehicle.position.z - place.entrance.position.z,
            ) <= ARRIVAL_TOLERANCE;
        if (
            !isAtSite ||
            place === null ||
            vehicle === null ||
            vehicle.position === null
        ) {
            // A removed road ends the trip, and the vehicle is back again.
            this.returnHome(state);
            return;
        }

        state.motion = createParkingMotion(
            createSiteArrivalPath(state, place, {
                headingRadians: vehicle.headingRadians,
                position: vehicle.position,
            }),
            this.simulationSeconds,
        );
        if (state.address?.stop) state.phase = 'entering-stop';
        else state.phase = state.bringsPatient ? 'delivering' : 'parking';
    }

    /** Sends the next patrol car to a post some time after the last one. */
    private updateDuty(): void {
        if (this.states.some(isOnDuty)) {
            this.duty.nextAt = this.simulationSeconds + DUTY_PAUSE_SECONDS;
            return;
        }
        if (this.simulationSeconds < this.duty.nextAt) return;

        const available: readonly UnitState[] = this.states.filter(
            ({ unit, phase, plan }) =>
                unit.service === 'police' &&
                phase === 'parked' &&
                plan === null &&
                unit.site !== null,
        );
        // The same post twice in a row would look like a broken car.
        const posts: readonly DutyPost[] = this.posts.filter(
            ({ place }) =>
                this.posts.length < 2 || place.id !== this.lastPostId,
        );
        const state: UnitState | undefined =
            available[
                Math.floor(getNextRandomUnit(this.duty) * available.length)
            ];
        const post: DutyPost | undefined =
            posts[Math.floor(getNextRandomUnit(this.duty) * posts.length)];
        const plan: CallPlan | null =
            state === undefined || post === undefined
                ? null
                : this.createDutyPlan(state.unit, post);
        if (state === undefined || post === undefined || plan === null) {
            this.duty.nextAt = this.simulationSeconds + RETRY_SECONDS;
            return;
        }

        state.plan = plan;
        this.lastPostId = post.place.id;
    }

    private createDutyPlan(
        { site }: EmergencyVehicle,
        post: DutyPost,
    ): CallPlan | null {
        if (site === null) return null;

        const returnTo: readonly RoutingLanePosition[] =
            this.getReturnPositions(site);
        const way = this.findWay(site.exit ?? site.place, [post.arrival]);
        if (way === null || this.findPostWay(post, returnTo) === null) {
            return null;
        }

        const { position } = post.place.spaces[0].pose;

        return {
            address: {
                buildingId: post.place.id,
                entrances: [],
                front: position,
                stop: post.place,
            },
            post,
            returnTo,
            sceneAfterTurn: null,
            ...way,
        };
    }

    /** Finds the way home from a post, without a U-turn if possible. */
    private findPostWay(
        post: DutyPost,
        returnTo: readonly RoutingLanePosition[],
    ): Pick<CallPlan, 'departure' | 'route'> | null {
        for (const departure of post.departures) {
            const way = this.findRoute(departure, returnTo);
            if (way !== null) return way;
        }

        return null;
    }

    private findRoute(
        departure: ParkingLanePosition,
        destinations: readonly RoutingLanePosition[],
    ): Pick<CallPlan, 'departure' | 'route'> | null {
        const route = findCheapestRoute(this.graph, departure, destinations);

        return route === null ? null : { departure, route };
    }

    /** Gives one call to a free vehicle of a service, or tries again soon. */
    private receiveCall(calls: ServiceCalls): void {
        const available: readonly UnitState[] = this.states.filter(
            ({ unit, phase, plan }) =>
                unit.service === calls.id &&
                phase === 'parked' &&
                plan === null &&
                unit.site !== null,
        );
        const state: UnitState | undefined =
            available[Math.floor(getNextRandomUnit(calls) * available.length)];
        const plan: CallPlan | null =
            state === undefined ? null : this.createPlan(state.unit, calls);
        if (state === undefined || plan === null) {
            calls.nextCallAt = this.simulationSeconds + RETRY_SECONDS;
            return;
        }

        state.plan = plan;
        calls.nextCallAt =
            this.simulationSeconds +
            MINIMUM_CALL_PAUSE_SECONDS +
            getNextRandomUnit(calls) *
                (MAXIMUM_CALL_PAUSE_SECONDS - MINIMUM_CALL_PAUSE_SECONDS);
    }

    /** Selects a random address and the way to its main entrance. */
    private createPlan(
        { baseId, site }: EmergencyVehicle,
        calls: ServiceCalls,
    ): CallPlan | null {
        // Two vehicles at one entrance would wait for each other.
        const addresses: readonly Address[] = this.addresses.filter(
            ({ buildingId }) =>
                buildingId !== baseId &&
                this.states.every(
                    ({ address, plan }) =>
                        (address ?? plan?.address)?.buildingId !== buildingId,
                ),
        );
        const address: Address | undefined =
            addresses[Math.floor(getNextRandomUnit(calls) * addresses.length)];
        if (site === null || address === undefined) return null;

        const returnTo: readonly RoutingLanePosition[] =
            this.getReturnPositions(site);
        const { stop } = address;
        if (stop !== null) {
            const way = this.findWay(
                site.exit ?? site.place,
                resolveParkingAccess(this.network, this.graph, stop).arrivals,
            );

            return way === null ||
                way.route.distance < MINIMUM_CALL_DISTANCE ||
                this.findWay(stop, returnTo) === null
                ? null
                : {
                      address,
                      post: null,
                      returnTo,
                      sceneAfterTurn: null,
                      ...way,
                  };
        }

        // Only the stop on the side of the building will do.
        const [scene] = this.getScenes(address);
        if (scene === undefined) return null;

        const way = this.canReturn(scene, returnTo)
            ? this.findWay(site.exit ?? site.place, [scene])
            : null;
        if (way !== null && way.route.distance >= MINIMUM_CALL_DISTANCE) {
            return {
                address,
                post: null,
                returnTo,
                sceneAfterTurn: null,
                ...way,
            };
        }

        return this.createPlanWithTurn(address, site, scene, returnTo);
    }

    /**
     * Passes a building on the far side of the street and turns around, when no
     * road leads to its side directly.
     */
    private createPlanWithTurn(
        address: Address,
        site: EmergencySite,
        scene: RoutingLanePosition,
        returnTo: readonly RoutingLanePosition[],
    ): CallPlan | null {
        const lane = this.graph.lanes.find(({ id }) => id === scene.laneId);
        const metrics =
            lane === undefined
                ? null
                : createVehiclePathMetrics(lane.centerline);
        if (lane === undefined || metrics === null) return null;

        const turnDistance: number = Math.max(
            LANE_END_DISTANCE,
            scene.distance - TURN_ROOM,
        );
        const stop: RoutingLanePosition = {
            distance: Math.max(scene.distance, turnDistance + TURN_ROOM),
            laneId: lane.id,
        };
        const { position } = sampleVehiclePath(metrics, turnDistance);
        const turnPoints: readonly RoutingLanePosition[] =
            this.getOppositeLanes(lane).flatMap((opposite) => {
                const projection = projectOntoLane(opposite, position);

                return projection === null
                    ? []
                    : [{ distance: projection.distance, laneId: opposite.id }];
            });
        const way = this.findWay(site.exit ?? site.place, turnPoints);

        return way === null ||
            way.route.distance < MINIMUM_CALL_DISTANCE ||
            stop.distance > calculateLaneLength(lane) - LANE_END_DISTANCE ||
            findCheapestRoute(this.graph, stop, returnTo) === null
            ? null
            : {
                  address,
                  post: null,
                  returnTo,
                  sceneAfterTurn: stop,
                  ...way,
              };
    }

    private getReturnPositions({
        place,
    }: EmergencySite): readonly RoutingLanePosition[] {
        return resolveParkingAccess(this.network, this.graph, place).arrivals;
    }

    /** Finds the fastest way out of a place to one of several positions. */
    private findWay(
        place: ParkingPlace,
        destinations: readonly RoutingLanePosition[],
    ): Pick<CallPlan, 'departure' | 'route'> | null {
        return resolveParkingAccess(this.network, this.graph, place)
            .departures.flatMap((departure) => {
                const route = findCheapestRoute(
                    this.graph,
                    departure,
                    destinations,
                );
                return route === null ? [] : [{ departure, route }];
            })
            .reduce<Pick<CallPlan, 'departure' | 'route'> | null>(
                (best, way) =>
                    best === null ||
                    way.route.costSeconds < best.route.costSeconds
                        ? way
                        : best,
                null,
            );
    }

    /** Returns the stops at an address, starting on its side of the street. */
    private getScenes({
        entrances,
        front,
    }: Address): readonly RoutingLanePosition[] {
        const segmentId: string | undefined = findNearestRoadSegment(
            this.network,
            front,
            MAXIMUM_STREET_DISTANCE,
        )?.segmentId;
        const segment = this.network.segments.find(
            ({ id }) => id === segmentId,
        );
        if (segment === undefined || isHighwayProfile(segment.profile)) {
            return [];
        }

        return this.graph.lanes
            .flatMap((lane) => {
                const projection =
                    lane.segmentId === segmentId && lane.index === 0
                        ? projectOntoLane(lane, front)
                        : null;
                const room: number =
                    calculateLaneLength(lane) - LANE_END_DISTANCE;

                return projection === null || room < LANE_END_DISTANCE
                    ? []
                    : [
                          {
                              offset: projection.offset,
                              position: {
                                  distance: findFreeDistance(
                                      lane,
                                      Math.min(
                                          room,
                                          Math.max(
                                              LANE_END_DISTANCE,
                                              projection.distance,
                                          ),
                                      ),
                                      room,
                                      entrances,
                                  ),
                                  laneId: lane.id,
                              },
                          },
                      ];
            })
            .sort((first, second) => first.offset - second.offset)
            .map(({ position }) => position);
    }

    private canReturn(
        scene: RoutingLanePosition,
        returnTo: readonly RoutingLanePosition[],
    ): boolean {
        if (findCheapestRoute(this.graph, scene, returnTo) !== null) {
            return true;
        }

        const lane = this.graph.lanes.find(({ id }) => id === scene.laneId);
        if (lane === undefined) return false;

        const metrics = createVehiclePathMetrics(lane.centerline);
        if (metrics === null) return false;

        const { position } = sampleVehiclePath(metrics, scene.distance);
        return this.getOppositeLanes(lane).some((opposite) => {
            const start = projectOntoLane(opposite, position);

            return (
                start !== null &&
                findCheapestRoute(this.graph, start, returnTo) !== null
            );
        });
    }

    private getOppositeLanes(lane: Lane): readonly Lane[] {
        return this.graph.lanes.filter(
            ({ segmentId, startNodeId }) =>
                segmentId === lane.segmentId &&
                startNodeId !== lane.startNodeId,
        );
    }

    private isMotionFinished({ motion }: UnitState): boolean {
        return isParkingMotionFinished(motion, this.simulationSeconds);
    }

    private getPose({ unit, motion, phase }: UnitState): ParkingPose {
        return motion === null
            ? unit.parkingPose
            : getParkingMotionPose(
                  motion,
                  this.simulationSeconds,
                  isEnding(phase),
              );
    }

    /** Decides whether an ambulance returns with a patient. */
    private drawPatient({ service, unloadingPose }: EmergencyVehicle): boolean {
        const calls: ServiceCalls | undefined = this.calls.find(
            ({ id }) => id === service,
        );

        return (
            unloadingPose !== null &&
            calls !== undefined &&
            getNextRandomUnit(calls) < PATIENT_SHARE
        );
    }
}

function isOnDuty({ plan, post }: UnitState): boolean {
    return post !== null || (plan?.post ?? null) !== null;
}

function getNextRandomUnit(calls: Pick<ServiceCalls, 'randomState'>): number {
    let value: number = (calls.randomState += 0x6d2b79f5);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);

    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

/** The vehicle drives to a place in front of a door or stands there. */
function isStanding(phase: UnitPhase): boolean {
    return (
        phase === 'at-stop' ||
        phase === 'delivering' ||
        phase === 'entering-stop' ||
        phase === 'unloading'
    );
}

/** An arriving vehicle keeps its speed at first and stops gently. */
function isEnding(phase: UnitPhase): boolean {
    return phase === 'parking' || isStanding(phase);
}

/** Returns the place beside the road at which the current trip ends. */
function getDestination({ address, unit }: UnitState): ParkingPlace | null {
    return address?.stop ?? unit.site?.place ?? null;
}

/** Creates the way to a main entrance, to the doors, or into the space. */
function createSiteArrivalPath(
    { address, unit, bringsPatient }: UnitState,
    place: ParkingPlace,
    lanePose: ParkingPose,
): ParkingPath {
    if (address?.stop) {
        return createArrivalPath(lanePose, place, place.spaces[0]);
    }

    const doors: UnloadingWay | null = bringsPatient
        ? getUnloadingWay(unit)
        : null;

    return doors === null
        ? createArrivalPath(lanePose, place, place.spaces[unit.spaceIndex])
        : createUnloadingPath(lanePose, place, doors);
}

function getUnloadingWay({
    laneWaypoints,
    unloadingPose,
}: EmergencyVehicle): UnloadingWay | null {
    return (
        unloadingPose && { doors: unloadingPose, waypoint: laneWaypoints[0] }
    );
}

/**
 * Moves a stop along the lane until it blocks no entrance. Without such a
 * place, it uses the one with the largest distance to the entrances.
 */
function findFreeDistance(
    lane: Lane,
    wanted: number,
    room: number,
    entrances: readonly RoadPoint[],
): number {
    const metrics = createVehiclePathMetrics(lane.centerline);
    if (metrics === null || entrances.length === 0) return wanted;

    let best: number = wanted;
    let bestGap: number = -Infinity;
    for (const shift of SCENE_SHIFTS) {
        const distance: number = wanted + shift;
        if (distance < LANE_END_DISTANCE || distance > room) continue;

        const { position } = sampleVehiclePath(metrics, distance);
        const gap: number = Math.min(
            ENTRANCE_GAP,
            ...entrances.map((entrance) =>
                calculateDistance(entrance, position),
            ),
        );
        if (gap > bestGap) {
            best = distance;
            bestGap = gap;
        }
    }

    return best;
}
