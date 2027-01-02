import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import type { RoadPoint } from '#/roads/model';
import {
    isDrivingWithPriority,
    BESIDE_LANE_OFFSET,
    isPassingBesideLane,
    type EmergencyDrive,
    type EmergencyPhase,
    type EmergencyTurn,
} from '#/traffic/emergency/emergencyDrive';
import {
    advanceLateralPosition,
    applyLateralPosition,
    type LateralPosition,
    type LateralSteering,
} from '#/traffic/emergency/lateralPosition';
import type { Lane, LaneGraph } from '#/traffic/lanes/laneGraph';
import {
    projectOntoLane,
    type LaneProjection,
} from '#/traffic/parking/parkingAccess';
import {
    type ParkingPath,
    createTurnAroundPath,
    sampleParkingPath,
} from '#/traffic/parking/parkingPath';
import type {
    CalculatedRoute,
    RoutingLanePosition,
} from '#/traffic/routing/model';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import {
    resolveVehicleRoutePaths,
    type VehicleRoutePath,
} from '#/traffic/vehicles/routePaths';
import {
    createFootprintPolygon,
    isFootprintPolygonOverlapping,
    type FootprintPolygon,
    type VehicleFootprint,
} from '#/traffic/vehicles/vehicleFootprint';
import type { Vehicle, VehicleId } from '#/traffic/vehicles/vehicleModel';
import {
    calculateNextSpeed,
    calculateTravelDistance,
    limitVehicleStepToDistance,
} from '#/traffic/vehicles/vehicleMotionPlanning';
import { sampleVehiclePath } from '#/traffic/vehicles/vehiclePath';
import { getAbsoluteLaneProgress } from '#/traffic/vehicles/vehicleRouteProgress';
import {
    DISTANCE_EPSILON,
    STANDSTILL_SPEED,
} from '#/traffic/vehicles/vehicleSimulationConstants';
import {
    createVehicleOnPath,
    type VehicleRuntime,
    type VehicleStepPlan,
} from '#/traffic/vehicles/vehicleSimulationRuntime';
import { calculateLimitTargetSpeed } from '#/traffic/vehicles/vehicleStepPlanning';

/** Tells how an emergency vehicle enters the junction ahead. */
export type JunctionApproach =
    /** Nobody crosses the way, as on a bend. */
    | 'none'
    /** Has the right of way, for example a green light. */
    | 'clear'
    /** Has a red light, or a STOP or YIELD sign. */
    | 'controlled';

/** Connects the emergency traffic with the simulation that owns it. */
export interface EmergencyTrafficOptions {
    readonly fixedStepSeconds: number;
    readonly getJunctionApproach: (runtime: VehicleRuntime) => JunctionApproach;
    readonly graph: LaneGraph;
    /** Called after a vehicle got the route back to its base. */
    readonly onRouteChanged: (runtime: VehicleRuntime) => void;
    readonly vehicles: ReadonlyMap<VehicleId, VehicleRuntime>;
}

/**
 * Describes a vehicle between the road and a place beside it. It belongs to no
 * lane, so an emergency vehicle needs its outline.
 */
export interface CrossingBody {
    /** Outlines from now on, which show where the vehicle is going. */
    readonly footprints: readonly VehicleFootprint[];
    readonly vehicleId: VehicleId;
}

/** Describes where an emergency vehicle joins or leaves a road first. */
export interface PriorityExit {
    /** Place at the edge of the road. */
    readonly position: RoadPoint;
    readonly segmentId: string;
    /** Start of the only lanes in the way, or null for both directions. */
    readonly startNodeId: string | null;
}

/** Half of the road that a vehicle needs to turn out of an exit. */
const EXIT_HALF_LENGTH: number = 1.3;
/** Way that a waiting driver keeps free before the area. */
const STOP_RESERVE: number = 0.12;

/** Distance at which drivers notice the beacons and start to make room. */
const YIELD_DISTANCE: number = 7;
/** Distance at which a junction is kept free. */
const JUNCTION_DISTANCE: number = 8;
/** Speed of a driver who moves to the edge of the road. */
const PULL_OVER_SPEED: number = 0.55;
const PULL_OVER_TOLERANCE: number = 0.03;
/** Distance at which drivers react to an emergency vehicle at a scene. */
const SCENE_AWARENESS_DISTANCE: number = 7;
/** Distance at which drivers steer to the side of the scene. */
const SCENE_STEERING_DISTANCE: number = 3.5;
const SCENE_PASSING_SPEED: number = 1.1;
/** Gap between a passing vehicle and the one at the scene. */
const SCENE_SIDE_GAP: number = 0.05;
/** Gap between the area of a turn and a waiting vehicle. */
const TURN_CLEARANCE: number = 0.2;
/** Vehicles that just left the lane clear the road in this time. */
const TURN_NOTICE_SECONDS: number = 1.5;
/** After this time, a turn only needs its own area to be free. */
const TURN_PATIENCE_SECONDS: number = 20;
/** A vehicle that cannot finish its turn drives back after this time. */
const TURN_BLOCKED_SECONDS: number = 1.5;
const TURN_SAMPLE_DISTANCE: number = 0.1;

const LOOKAHEAD_DISTANCE: number = 7;
const LOOKAHEAD_STEP: number = 0.2;
const SIDE_MARGIN: number = 0.03;
const FRONT_MARGIN: number = 0.08;
/** Gap that leaves room to steer around a standing vehicle. */
const PASSING_GAP: number = 1.1;
const PASSING_SPEED: number = 1.5;
const CONTROLLED_JUNCTION_SPEED: number = 0.9;
const CLEAR_JUNCTION_SPEED: number = 1.7;
/** Advantage from which the vehicle changes its lateral position. */
const POSITION_ADVANTAGE: number = 0.3;
/** Crossing vehicles are also expected at these later times. */
const CROSSING_SECONDS: readonly number[] = [0.35, 0.7, 1.05];
const CROSSING_COSINE: number = 0.75;

/** Lateral positions from which a driver can choose, for a lane of width one. */
const PASSING_OFFSETS: readonly number[] = [-0.5, -0.625, -1];
const SCENE_DISTANCE: number = 2.5;
const SCENE_OFFSET: number = 0.12;

/** Before the entrance of its base, a vehicle returns to its lane. */
const TURN_OFF_PREPARATION_DISTANCE: number = 2.5;
const JAM_SECONDS: number = 6;
/** A patrol car this close to the end of its way has arrived. */
const PATROL_END_DISTANCE: number = 0.05;
/** After this time, the drivers of a standing queue squeeze to the side. */
const SQUEEZE_DELAY_SECONDS: number = 1;
const SQUEEZE_SECONDS: number = 6;
/** Sideways speed of a car that manoeuvres almost on the spot. */
const SQUEEZE_SPEED: number = 0.08;
const YIELD_PAUSE_SECONDS: number = 6;
const TURN_SPEED: number = 0.5;
const TURN_ACCELERATION: number = 0.8;
/** Distance by which the turn ends behind its start. */
const TURN_SHIFT: number = 0.25;

const ORDINARY_STEERING: LateralSteering = { maximumSlope: 0.35, slopeRate: 2 };
const FAST_STEERING: LateralSteering = { maximumSlope: 0.4, slopeRate: 1.6 };
const TIGHT_STEERING: LateralSteering = { maximumSlope: 1, slopeRate: 4 };
const TIGHT_STEERING_SPEED: number = 0.8;

/** Contains a vehicle that can block the way. */
interface Obstacle {
    /** Speed along the way of the emergency vehicle; negative if oncoming. */
    readonly alongSpeed: number;
    readonly bodies: readonly FootprintPolygon[];
    readonly position: RoadPoint;
    readonly reach: number;
    readonly hasMargin: boolean;
    /** The vehicle is being passed, so its lane is not free yet. */
    readonly isOnRightSide: boolean;
}

/** Describes where an emergency vehicle stands on the way of a driver. */
interface SceneOnWay {
    readonly distance: number;
    readonly emergency: VehicleRuntime;
    readonly isSameDirection: boolean;
}

interface Clearance {
    readonly distance: number;
    readonly obstacleSpeed: number | null;
}

/**
 * Gives emergency vehicles priority in the traffic.
 *
 * Other drivers move to the edge of the road and stop, and nobody enters a
 * junction that the vehicle needs. When a queue cannot make room, the vehicle
 * passes it in the middle of the road or in the oncoming lane.
 */
export class EmergencyTraffic {
    private crossingBodies: readonly CrossingBody[] = [];
    private exits: readonly PriorityExit[] = [];
    private readonly lanesById: ReadonlyMap<string, Lane>;
    private readonly lanesBySegmentId: ReadonlyMap<string, readonly Lane[]>;

    constructor(private readonly options: EmergencyTrafficOptions) {
        const { lanes } = options.graph;
        this.lanesById = new Map(lanes.map((lane) => [lane.id, lane]));
        const bySegment: Map<string, Lane[]> = new Map();
        for (const lane of lanes) {
            const others: Lane[] | undefined = bySegment.get(lane.segmentId);
            if (others === undefined) bySegment.set(lane.segmentId, [lane]);
            else others.push(lane);
        }
        this.lanesBySegmentId = bySegment;
    }

    /**
     * Lets drivers react before a step and returns the plans of the emergency
     * vehicles, which do not follow the ordinary rules.
     */
    prepareStep(): Map<VehicleId, VehicleStepPlan> {
        const emergencies: readonly VehicleRuntime[] = this.getEmergencies();
        const plans: Map<VehicleId, VehicleStepPlan> = new Map();

        for (const runtime of this.options.vehicles.values()) {
            this.updateYielding(runtime, emergencies);
            this.updateExitHold(runtime);
        }
        for (const runtime of emergencies) {
            const { emergency } = runtime;
            if (
                emergency === undefined ||
                runtime.laneChange !== null ||
                runtime.departureHoldSeconds > 0 ||
                emergency.phase === 'returning' ||
                emergency.phase === 'patrolling'
            ) {
                continue;
            }
            plans.set(
                runtime.currentVehicle.id,
                isDrivingWithPriority(emergency)
                    ? this.planResponse(runtime, emergency)
                    : { nextSpeed: 0, travelDistance: 0 },
            );
        }

        return plans;
    }

    /**
     * Continues stops and turns after all vehicles have moved. Returns the
     * vehicles without a way back, whose trips end at the scene.
     */
    finishStep(): readonly VehicleId[] {
        const strandedIds: VehicleId[] = [];
        for (const runtime of this.options.vehicles.values()) {
            this.keepPositionOfStandingVehicle(runtime);
        }
        for (const runtime of this.getEmergencies()) {
            const { emergency } = runtime;
            if (emergency === undefined) continue;

            switch (emergency.phase) {
                case 'responding':
                case 'transporting':
                    this.finishResponse(runtime, emergency);
                    break;
                case 'at-scene':
                    if (!this.continueScene(runtime, emergency)) {
                        strandedIds.push(runtime.currentVehicle.id);
                    }
                    break;
                case 'turning':
                    this.continueTurn(runtime, emergency);
                    break;
                case 'patrolling':
                    if (!this.continuePatrol(runtime, emergency)) {
                        strandedIds.push(runtime.currentVehicle.id);
                    }
                    break;
                case 'returning':
                    break;
            }
        }

        return strandedIds;
    }

    /**
     * Returns whether a vehicle has to stay out of a junction, because an
     * emergency vehicle needs it.
     */
    mustKeepJunctionFree(
        runtime: VehicleRuntime,
        reservedNodes: ReadonlyMap<string, ReadonlySet<string>>,
    ): boolean {
        const lane: Lane | undefined = this.getLane(runtime);
        if (lane === undefined || isDrivingWithPriority(runtime.emergency)) {
            return false;
        }
        const approaches: ReadonlySet<string> | undefined = reservedNodes.get(
            lane.endNodeId,
        );

        return approaches !== undefined && !approaches.has(lane.id);
    }

    /**
     * Returns the junctions that emergency vehicles need now, with the lanes on
     * which they arrive.
     */
    getReservedNodes(): ReadonlyMap<string, ReadonlySet<string>> {
        const nodes: Map<string, Set<string>> = new Map();

        for (const runtime of this.getEmergencies()) {
            if (!hasPriority(runtime)) continue;

            const { currentVehicle, routePaths, routeStepIndex } = runtime;
            let distance: number = -currentVehicle.progress;
            for (
                let index: number = routeStepIndex;
                index < routePaths.length && distance < JUNCTION_DISTANCE;
                index += 1
            ) {
                const { metrics, step } = routePaths[index];
                distance += metrics.length;
                if (step.kind !== 'connection') continue;

                const next: Lane | undefined = this.lanesById.get(
                    routePaths[index + 1]?.step.id ?? '',
                );
                if (next === undefined) continue;

                const approaches: Set<string> =
                    nodes.get(next.startNodeId) ?? new Set();
                const source: string | undefined =
                    routePaths[index - 1]?.step.id;
                if (source !== undefined) approaches.add(source);
                nodes.set(next.startNodeId, approaches);
            }
        }

        return nodes;
    }

    private getEmergencies(): readonly VehicleRuntime[] {
        const emergencies: VehicleRuntime[] = [];
        for (const runtime of this.options.vehicles.values()) {
            if (
                runtime.emergency !== undefined &&
                runtime.currentVehicle.movementState === 'running'
            ) {
                emergencies.push(runtime);
            }
        }

        return emergencies;
    }

    private getLane({
        routePaths,
        routeStepIndex,
    }: VehicleRuntime): Lane | undefined {
        const path: VehicleRoutePath | undefined = routePaths[routeStepIndex];

        return path?.step.kind === 'lane'
            ? this.lanesById.get(path.step.id)
            : undefined;
    }

    setPriorityExits(exits: readonly PriorityExit[]): void {
        this.exits = exits;
    }

    setCrossingBodies(bodies: readonly CrossingBody[]): void {
        this.crossingBodies = bodies;
    }

    /** Stops a driver before an exit, unless the driver is too close to it. */
    private updateExitHold(runtime: VehicleRuntime): void {
        const wasHeld: boolean = runtime.isHeldForExit === true;
        runtime.isHeldForExit = false;
        if (
            this.exits.length === 0 ||
            isDrivingWithPriority(runtime.emergency) ||
            runtime.departureHoldSeconds > 0
        ) {
            return;
        }

        const { currentVehicle } = runtime;
        for (const { position, segmentId, startNodeId } of this.exits) {
            const way = this.locateOnWay(runtime, segmentId, position);
            if (
                way === null ||
                (startNodeId !== null && way.lane.startNodeId !== startNodeId)
            ) {
                continue;
            }
            const room: number = getRoomBeforeArea(
                currentVehicle,
                EXIT_HALF_LENGTH,
                way.distance,
            );
            const isStaying: boolean = wasHeld && room > -STOP_RESERVE;
            if (!isStaying && !canStopWithin(currentVehicle, room)) continue;

            runtime.isHeldForExit = true;
            runtime.emergencySpeedLimit = Math.min(
                runtime.emergencySpeedLimit ?? Infinity,
                getStoppingSpeed(currentVehicle, room),
            );
        }
    }

    /** Lets one driver make room, or return to the centre of the lane. */
    private updateYielding(
        runtime: VehicleRuntime,
        emergencies: readonly VehicleRuntime[],
    ): void {
        if (isDrivingWithPriority(runtime.emergency)) return;
        if (runtime.currentVehicle.movementState !== 'running') return;

        const isYielding: boolean =
            runtime.laneChange === null &&
            runtime.departureHoldSeconds <= 0 &&
            (runtime.emergency === undefined ||
                runtime.emergency.phase === 'patrolling') &&
            emergencies.some((emergency) => this.mustYield(runtime, emergency));
        runtime.isMakingRoom = isYielding;
        runtime.emergencySpeedLimit = undefined;
        const lane: Lane | undefined = this.getLane(runtime);
        const edgeOffset: number =
            lane === undefined
                ? 0
                : Math.max(0, (lane.width - runtime.currentVehicle.width) / 2);
        const targetOffset: number = isYielding ? edgeOffset : 0;
        const wasPassing: boolean = runtime.passedEmergencyId !== undefined;
        runtime.passedEmergencyId = undefined;
        const scene: SceneOnWay | null = this.findScene(runtime, emergencies);
        if (scene !== null && (wasPassing || !isYielding)) {
            this.driveAtScene(runtime, scene, edgeOffset);
            if (runtime.passedEmergencyId !== undefined) {
                runtime.isMakingRoom = false;
            }
            return;
        }

        if (runtime.laneChange === null) {
            moveSideways(
                runtime,
                targetOffset,
                this.options.fixedStepSeconds,
                ORDINARY_STEERING,
            );
        }
        if (
            isYielding &&
            targetOffset > (runtime.dynamics.lateral?.offset ?? 0) &&
            runtime.currentVehicle.speed <= STANDSTILL_SPEED &&
            emergencies.some(
                ({ emergency }) => (emergency?.squeezeSeconds ?? 0) > 0,
            )
        ) {
            squeezeAside(
                runtime,
                targetOffset,
                SQUEEZE_SPEED * this.options.fixedStepSeconds,
            );
        }
        if (isYielding) {
            const offset: number = runtime.dynamics.lateral?.offset ?? 0;
            runtime.emergencySpeedLimit =
                targetOffset - offset > PULL_OVER_TOLERANCE
                    ? PULL_OVER_SPEED
                    : 0;
        }
    }

    /** Finds the closest vehicle at a scene that the driver has not passed. */
    private findScene(
        runtime: VehicleRuntime,
        emergencies: readonly VehicleRuntime[],
    ): SceneOnWay | null {
        if (runtime.laneChange !== null || runtime.departureHoldSeconds > 0) {
            return null;
        }
        const ownPhase: EmergencyPhase | undefined = runtime.emergency?.phase;
        if (ownPhase === 'at-scene' || ownPhase === 'turning') return null;

        let closest: SceneOnWay | null = null;
        for (const emergency of emergencies) {
            const phase: EmergencyPhase | undefined =
                emergency.emergency?.phase;
            if (phase !== 'at-scene' && phase !== 'turning') continue;

            const scene: SceneOnWay | null = this.locateScene(
                runtime,
                emergency,
            );
            if (
                scene !== null &&
                scene.distance < SCENE_AWARENESS_DISTANCE &&
                scene.distance > -getPassedDistance(runtime, emergency) &&
                (closest === null || scene.distance < closest.distance)
            ) {
                closest = scene;
            }
        }

        return closest;
    }

    /** Returns the distance along the route to a vehicle at a scene. */
    private locateScene(
        runtime: VehicleRuntime,
        emergency: VehicleRuntime,
    ): SceneOnWay | null {
        const target: Lane | undefined = this.getLane(emergency);
        const position: RoadPoint | null =
            emergency.emergency?.turn?.center ??
            emergency.currentVehicle.position;
        if (target === undefined || position === null) return null;

        const way = this.locateOnWay(runtime, target.segmentId, position);
        return way === null
            ? null
            : {
                  distance: way.distance,
                  emergency,
                  isSameDirection: way.lane.startNodeId === target.startNodeId,
              };
    }

    /** Returns the distance along the route to a point on a road ahead. */
    private locateOnWay(
        runtime: VehicleRuntime,
        segmentId: string,
        position: RoadPoint,
    ): { readonly distance: number; readonly lane: Lane } | null {
        const own: RoadPoint | null = runtime.currentVehicle.position;
        if (
            own === null ||
            Math.hypot(own.x - position.x, own.z - position.z) >
                SCENE_AWARENESS_DISTANCE
        ) {
            return null;
        }

        const { currentVehicle, routePaths, routeStepIndex } = runtime;
        let distance: number = -currentVehicle.progress;
        for (
            let index: number = routeStepIndex;
            index < routePaths.length && distance < SCENE_AWARENESS_DISTANCE;
            index += 1
        ) {
            const { metrics, step } = routePaths[index];
            const lane: Lane | undefined =
                step.kind === 'lane' ? this.lanesById.get(step.id) : undefined;
            if (lane?.segmentId === segmentId) {
                const projection: LaneProjection | null = projectOntoLane(
                    lane,
                    position,
                );
                return projection === null
                    ? null
                    : {
                          distance:
                              projection.distance +
                              (index === routeStepIndex
                                  ? -getAbsoluteLaneProgress(runtime)
                                  : distance),
                          lane,
                      };
            }
            distance += metrics.length;
        }

        return null;
    }

    /**
     * Leads a driver past a vehicle at a scene, or stops the driver before it
     * when the vehicle has to leave.
     */
    private driveAtScene(
        runtime: VehicleRuntime,
        scene: SceneOnWay,
        edgeOffset: number,
    ): void {
        const { fixedStepSeconds } = this.options;
        const { distance, emergency, isSameDirection } = scene;
        const { currentVehicle } = runtime;
        const drive: EmergencyDrive | undefined = emergency.emergency;
        const isTurning: boolean = drive?.phase === 'turning';
        const isLeaving: boolean =
            drive !== undefined && (drive.turn ?? drive.wayBack) !== null;
        const canWait: boolean = canStopBeforeTurn(
            currentVehicle,
            emergency,
            distance,
        );
        const isWaiting: boolean = isLeaving && canWait;
        if (isWaiting && drive?.turn !== null) {
            runtime.emergencySpeedLimit = getStoppingSpeed(
                currentVehicle,
                getRoomBeforeTurn(currentVehicle, emergency, distance),
            );
        }

        if (!isSameDirection) {
            // Both directions fit beside the scene when everyone keeps right.
            const target: number =
                this.getLane(runtime)?.index === 0 && !isTurning
                    ? edgeOffset
                    : 0;
            moveSideways(
                runtime,
                target,
                fixedStepSeconds,
                currentVehicle.speed < TIGHT_STEERING_SPEED
                    ? TIGHT_STEERING
                    : ORDINARY_STEERING,
            );
            if (currentVehicle.speed <= STANDSTILL_SPEED && target > 0) {
                squeezeAside(runtime, target, SQUEEZE_SPEED * fixedStepSeconds);
            }
            if (isTurning && !canWait) {
                // A car that is too close leaves the way back free.
                if (distance > 0) runtime.emergencySpeedLimit = 0;
                else this.limitToFreeWay(runtime, 0);
            }
            return;
        }

        const isPassing: boolean =
            !isTurning &&
            !isWaiting &&
            getRemainingDistance(runtime) >
                distance + getPassedDistance(runtime, emergency);
        if (!isPassing) {
            moveSideways(runtime, 0, fixedStepSeconds, ORDINARY_STEERING);
            return;
        }

        runtime.passedEmergencyId = emergency.currentVehicle.id;
        const target: number = Math.min(
            0,
            (emergency.dynamics.lateral?.offset ?? 0) -
                (emergency.currentVehicle.width + currentVehicle.width) / 2 -
                SCENE_SIDE_GAP,
        );
        const speed: number = this.limitToFreeWay(runtime, target);
        if (distance > SCENE_STEERING_DISTANCE) return;

        moveSideways(
            runtime,
            target,
            fixedStepSeconds,
            currentVehicle.speed < TIGHT_STEERING_SPEED
                ? TIGHT_STEERING
                : FAST_STEERING,
        );
        if (
            (speed <= STANDSTILL_SPEED ||
                runtime.standstillSeconds > SQUEEZE_DELAY_SECONDS) &&
            currentVehicle.speed <= STANDSTILL_SPEED &&
            distance < SCENE_STEERING_DISTANCE / 2
        ) {
            this.squeezeOut(runtime, target);
        }
    }

    /** Limits the speed to the free way at an offset and returns the limit. */
    private limitToFreeWay(
        runtime: VehicleRuntime,
        targetOffset: number,
    ): number {
        const { currentVehicle } = runtime;
        const speed: number = Math.min(
            SCENE_PASSING_SPEED,
            getClearSpeed(
                currentVehicle,
                this.measureClearance(
                    runtime,
                    targetOffset,
                    this.findObstacles(runtime),
                    currentVehicle.speed < TIGHT_STEERING_SPEED
                        ? TIGHT_STEERING
                        : FAST_STEERING,
                ),
            ),
        );
        runtime.emergencySpeedLimit = Math.min(
            runtime.emergencySpeedLimit ?? Infinity,
            speed,
        );

        return speed;
    }

    /** Moves a standing vehicle slowly sideways, if the room is free. */
    private squeezeOut(runtime: VehicleRuntime, targetOffset: number): void {
        const { currentVehicle, dynamics } = runtime;
        const { headingRadians, length, position, width } = currentVehicle;
        if (position === null) return;

        const step: number = SQUEEZE_SPEED * this.options.fixedStepSeconds;
        const shift: number =
            Math.sign(targetOffset - (dynamics.lateral?.offset ?? 0)) *
            (step + SIDE_MARGIN);
        const laneHeading: number =
            headingRadians - Math.atan(dynamics.lateral?.slope ?? 0);
        const body: FootprintPolygon = createFootprintPolygon({
            headingRadians,
            length,
            position: {
                x: position.x - Math.sin(laneHeading) * shift,
                z: position.z + Math.cos(laneHeading) * shift,
            },
            width,
        });
        if (!this.isAreaFree(runtime, [body])) return;

        squeezeAside(runtime, targetOffset, step);
    }

    /**
     * Returns whether an oncoming vehicle is too close in front of this one to
     * steer around it. Such a driver has made room and does not move either.
     */
    private facesOncomingVehicle(runtime: VehicleRuntime): boolean {
        const { headingRadians, length, width } = runtime.currentVehicle;

        return [...this.options.vehicles.values()].some((other) => {
            const { x, z } = getOffset(runtime, other);
            const ahead: number =
                x * Math.cos(headingRadians) + z * Math.sin(headingRadians);
            const side: number =
                z * Math.cos(headingRadians) - x * Math.sin(headingRadians);
            const vehicle: Vehicle = other.currentVehicle;

            return (
                ahead > 0 &&
                ahead < (length + vehicle.length) / 2 + PASSING_GAP &&
                Math.abs(side) < (width + vehicle.width) / 2 &&
                Math.cos(vehicle.headingRadians - headingRadians) <
                    -CROSSING_COSINE
            );
        });
    }

    /** Returns whether no other vehicle stands in one of the areas. */
    private isAreaFree(
        runtime: VehicleRuntime,
        areas: readonly FootprintPolygon[],
    ): boolean {
        for (const other of this.options.vehicles.values()) {
            const { headingRadians, length, position, width } =
                other.currentVehicle;
            const { x, z } = getOffset(runtime, other);
            if (
                other === runtime ||
                position === null ||
                Math.hypot(x, z) > SCENE_AWARENESS_DISTANCE
            ) {
                continue;
            }
            const body: FootprintPolygon = createFootprintPolygon({
                headingRadians,
                length,
                position,
                width,
            });
            if (areas.some((area) => isFootprintPolygonOverlapping(area, body)))
                return false;
        }

        return true;
    }

    /** Returns whether a vehicle at a scene has room to turn around. */
    private canStartTurn(
        runtime: VehicleRuntime,
        { path }: EmergencyTurn,
        waitingSeconds: number,
    ): boolean {
        if (waitingSeconds < TURN_NOTICE_SECONDS) return false;
        if (waitingSeconds < TURN_PATIENCE_SECONDS) {
            for (const other of this.options.vehicles.values()) {
                if (other === runtime) continue;
                const scene: SceneOnWay | null = this.locateScene(
                    other,
                    runtime,
                );
                if (
                    scene !== null &&
                    scene.distance > -getPassedDistance(other, runtime) &&
                    !canStopBeforeTurn(
                        other.currentVehicle,
                        runtime,
                        scene.distance,
                    )
                ) {
                    return false;
                }
            }
        }

        const { length, width } = runtime.currentVehicle;
        const count: number = Math.ceil(path.length / TURN_SAMPLE_DISTANCE);
        return this.isAreaFree(
            runtime,
            Array.from({ length: count + 1 }, (_, index) =>
                createFootprintPolygon(
                    enlarge({
                        ...sampleParkingPath(path, index / count),
                        length,
                        width,
                    }),
                ),
            ),
        );
    }

    /** Returns whether an emergency vehicle comes closer on the same road. */
    private mustYield(
        runtime: VehicleRuntime,
        emergency: VehicleRuntime,
    ): boolean {
        const lane: Lane | undefined = this.getLane(runtime);
        if (
            lane === undefined ||
            lane.index !== 0 ||
            !hasPriority(emergency) ||
            // On a single lane nobody can pass, so the driver goes on.
            (this.lanesBySegmentId.get(lane.segmentId)?.length ?? 0) < 2
        ) {
            return false;
        }

        const { x, z } = getOffset(emergency, runtime);
        if (Math.hypot(x, z) > YIELD_DISTANCE) return false;

        const { currentVehicle, routePaths, routeStepIndex } = emergency;
        let distance: number = -currentVehicle.progress;
        for (
            let index: number = routeStepIndex;
            index < routePaths.length && distance < YIELD_DISTANCE;
            index += 1
        ) {
            const { metrics, step } = routePaths[index];
            distance += metrics.length;
            if (
                step.kind !== 'lane' ||
                this.lanesById.get(step.id)?.segmentId !== lane.segmentId
            ) {
                continue;
            }

            const { headingRadians } = currentVehicle;
            const ahead: number =
                x * Math.cos(headingRadians) + z * Math.sin(headingRadians);
            return (
                index !== routeStepIndex ||
                ahead >
                    -(currentVehicle.length + runtime.currentVehicle.length) / 2
            );
        }

        return false;
    }

    /** Plans the step of a vehicle that drives to an emergency. */
    private planResponse(
        runtime: VehicleRuntime,
        emergency: EmergencyDrive,
    ): VehicleStepPlan {
        const { fixedStepSeconds } = this.options;
        const { currentVehicle } = runtime;
        const remaining: number = Math.max(
            getRemainingDistance(runtime) - DISTANCE_EPSILON * 10,
            0,
        );
        const steering: LateralSteering =
            currentVehicle.speed < TIGHT_STEERING_SPEED
                ? TIGHT_STEERING
                : FAST_STEERING;
        const clearance: Clearance = this.choosePosition(
            runtime,
            emergency,
            remaining,
            steering,
        );
        const braking: number = currentVehicle.comfortableBrakingDeceleration;
        const targetSpeed: number = Math.min(
            getClearSpeed(currentVehicle, clearance),
            isPassingBesideLane(runtime) ? PASSING_SPEED : Infinity,
            this.getJunctionSpeed(runtime),
            calculateLimitTargetSpeed(runtime),
            Math.sqrt(braking * remaining),
        );
        const nextSpeed: number = calculateNextSpeed(
            currentVehicle,
            targetSpeed,
            fixedStepSeconds,
        );
        const requested: number = calculateTravelDistance(
            currentVehicle.speed,
            nextSpeed,
            fixedStepSeconds,
        );
        moveSideways(
            runtime,
            emergency.targetOffset,
            fixedStepSeconds,
            steering,
        );

        return limitVehicleStepToDistance(
            currentVehicle,
            requested,
            nextSpeed,
            Math.min(remaining, clearance.distance),
            fixedStepSeconds,
        );
    }

    /** Selects the lateral position that allows the highest speed. */
    private choosePosition(
        runtime: VehicleRuntime,
        emergency: EmergencyDrive,
        remaining: number,
        steering: LateralSteering,
    ): Clearance {
        const obstacles: readonly Obstacle[] = this.findObstacles(runtime);
        const { currentVehicle } = runtime;
        const measure = (offset: number): Clearance =>
            this.measureClearance(runtime, offset, obstacles, steering);
        const own: number = remaining < SCENE_DISTANCE ? SCENE_OFFSET : 0;
        const ownClearance: Clearance = measure(own);
        const ownSpeed: number = getClearSpeed(currentVehicle, ownClearance);
        const isBesideVehicle: boolean =
            isPassingBesideLane(runtime) &&
            obstacles.some((obstacle) => obstacle.isOnRightSide);
        if (
            !isBesideVehicle &&
            ownSpeed >= currentVehicle.desiredSpeed * 0.95
        ) {
            emergency.targetOffset = own;
            return ownClearance;
        }

        const width: number = this.getLane(runtime)?.width ?? 0;
        const isKeptPosition: boolean = emergency.targetOffset < 0;
        let best: Clearance = isKeptPosition
            ? measure(emergency.targetOffset)
            : ownClearance;
        let bestOffset: number = isKeptPosition ? emergency.targetOffset : own;
        let bestSpeed: number = getClearSpeed(currentVehicle, best);
        for (const share of PASSING_OFFSETS) {
            const offset: number = share * width;
            if (offset === 0 || offset === bestOffset) continue;

            const clearance: Clearance = measure(offset);
            const speed: number = getClearSpeed(currentVehicle, clearance);
            if (speed > bestSpeed + POSITION_ADVANTAGE) {
                best = clearance;
                bestOffset = offset;
                bestSpeed = speed;
            }
        }
        if (!isBesideVehicle && ownSpeed >= bestSpeed) {
            best = ownClearance;
            bestOffset = own;
        }
        emergency.targetOffset = bestOffset;

        return best;
    }

    /** Returns the free distance on the way to a lateral position. */
    private measureClearance(
        runtime: VehicleRuntime,
        targetOffset: number,
        obstacles: readonly Obstacle[],
        steering: LateralSteering,
    ): Clearance {
        const { currentVehicle, dynamics, routePaths } = runtime;
        let lateral: LateralPosition | null = dynamics.lateral ?? null;
        let index: number = runtime.routeStepIndex;
        let progress: number = currentVehicle.progress;

        for (
            let distance: number = LOOKAHEAD_STEP;
            distance <= LOOKAHEAD_DISTANCE;
            distance += LOOKAHEAD_STEP
        ) {
            progress += LOOKAHEAD_STEP;
            while (
                index < routePaths.length &&
                progress > routePaths[index].metrics.length
            ) {
                progress -= routePaths[index].metrics.length;
                index += 1;
            }
            const path: VehicleRoutePath | undefined = routePaths[index];
            if (path === undefined) break;

            lateral = advanceLateralPosition(
                lateral ?? undefined,
                targetOffset,
                LOOKAHEAD_STEP,
                steering,
            );
            if (
                lateral !== null &&
                lateral.offset < -BESIDE_LANE_OFFSET &&
                !this.hasLaneOnLeft(path)
            ) {
                return {
                    distance: distance - LOOKAHEAD_STEP,
                    obstacleSpeed: 0,
                };
            }

            const sample = sampleVehiclePath(path.metrics, progress);
            const obstacle: Obstacle | undefined = findBlockingObstacle(
                {
                    ...(lateral === null
                        ? sample
                        : applyLateralPosition(sample, lateral)),
                    length: currentVehicle.length,
                    width: currentVehicle.width,
                },
                obstacles,
            );
            if (obstacle !== undefined) {
                return {
                    distance: distance - LOOKAHEAD_STEP,
                    obstacleSpeed: obstacle.alongSpeed,
                };
            }
        }

        return { distance: LOOKAHEAD_DISTANCE, obstacleSpeed: null };
    }

    /** The paved area of a junction leaves room on both sides. */
    private hasLaneOnLeft({ step }: VehicleRoutePath): boolean {
        const lane: Lane | undefined = this.lanesById.get(step.id);
        if (step.kind !== 'lane' || lane === undefined) return true;

        return (this.lanesBySegmentId.get(lane.segmentId) ?? []).some(
            ({ index, startNodeId }) =>
                startNodeId !== lane.startNodeId || index > lane.index,
        );
    }

    private findObstacles(runtime: VehicleRuntime): readonly Obstacle[] {
        const { currentVehicle } = runtime;
        const { headingRadians, position } = currentVehicle;
        if (position === null) return [];

        const body: FootprintPolygon = createFootprintPolygon(
            enlarge({
                headingRadians,
                length: currentVehicle.length,
                position,
                width: currentVehicle.width,
            }),
        );
        const obstacles: Obstacle[] = [];
        for (const { currentVehicle: other } of [
            ...this.options.vehicles.values(),
        ]) {
            if (
                other.position === null ||
                other.id === currentVehicle.id ||
                Math.hypot(
                    other.position.x - position.x,
                    other.position.z - position.z,
                ) >
                    LOOKAHEAD_DISTANCE + 2
            ) {
                continue;
            }

            const alignment: number = Math.cos(
                other.headingRadians - headingRadians,
            );
            const isCrossing: boolean =
                other.path?.kind === 'connection' &&
                Math.abs(alignment) < CROSSING_COSINE &&
                other.speed > STANDSTILL_SPEED;
            const times: readonly number[] = isCrossing
                ? [0, ...CROSSING_SECONDS]
                : [0];
            const { length, position: start, width } = other;
            const x: number = start.x - position.x;
            const z: number = start.z - position.z;
            const ahead: number =
                x * Math.cos(headingRadians) + z * Math.sin(headingRadians);
            const right: number =
                z * Math.cos(headingRadians) - x * Math.sin(headingRadians);
            const bodies: readonly FootprintPolygon[] = times.map((time) =>
                createFootprintPolygon({
                    headingRadians: other.headingRadians,
                    length,
                    position: {
                        x:
                            start.x +
                            Math.cos(other.headingRadians) * other.speed * time,
                        z:
                            start.z +
                            Math.sin(other.headingRadians) * other.speed * time,
                    },
                    width,
                }),
            );
            obstacles.push({
                alongSpeed: isCrossing ? 0 : other.speed * alignment,
                bodies,
                // Beside a vehicle at arm's length, no margin is left.
                hasMargin: !isFootprintPolygonOverlapping(body, bodies[0]),
                isOnRightSide:
                    right > 0 &&
                    right < 1 &&
                    Math.abs(ahead) <
                        (length + currentVehicle.length) / 2 + FRONT_MARGIN,
                position: start,
                reach:
                    (Math.hypot(length, width) +
                        Math.hypot(
                            currentVehicle.length,
                            currentVehicle.width,
                        )) /
                        2 +
                    FRONT_MARGIN +
                    (isCrossing ? other.speed * CROSSING_SECONDS[2] : 0),
            });
        }

        return [
            ...obstacles,
            ...this.findCrossingObstacles(currentVehicle, position, body),
        ];
    }

    /** Finds the vehicles that turn off the road or onto it. */
    private findCrossingObstacles(
        { id, length, width }: Vehicle,
        position: RoadPoint,
        body: FootprintPolygon,
    ): readonly Obstacle[] {
        return this.crossingBodies.flatMap(({ footprints, vehicleId }) => {
            const [current] = footprints;
            const distance: number = calculateDistance(
                current.position,
                position,
            );
            if (vehicleId === id || distance > LOOKAHEAD_DISTANCE + 2) {
                return [];
            }

            const bodies: readonly FootprintPolygon[] = footprints.map(
                createFootprintPolygon,
            );

            return [
                {
                    alongSpeed: 0,
                    bodies,
                    hasMargin: !isFootprintPolygonOverlapping(body, bodies[0]),
                    isOnRightSide: false,
                    position: current.position,
                    reach:
                        (Math.hypot(current.length, current.width) +
                            Math.hypot(length, width)) /
                            2 +
                        FRONT_MARGIN +
                        Math.max(
                            ...footprints.map((footprint) =>
                                calculateDistance(
                                    footprint.position,
                                    current.position,
                                ),
                            ),
                        ),
                },
            ];
        });
    }

    /** Slows down before a junction, above all at a red light or a sign. */
    private getJunctionSpeed(runtime: VehicleRuntime): number {
        const approach: JunctionApproach =
            this.options.getJunctionApproach(runtime);
        if (approach === 'none') return Infinity;

        const { currentVehicle, routePaths, routeStepIndex } = runtime;
        const distance: number = Math.max(
            routePaths[routeStepIndex].metrics.length - currentVehicle.progress,
            0,
        );
        const speed: number =
            approach === 'controlled'
                ? CONTROLLED_JUNCTION_SPEED
                : CLEAR_JUNCTION_SPEED;

        return Math.sqrt(
            speed ** 2 +
                currentVehicle.comfortableBrakingDeceleration * distance,
        );
    }

    private finishResponse(
        runtime: VehicleRuntime,
        emergency: EmergencyDrive,
    ): void {
        const { fixedStepSeconds } = this.options;
        if (runtime.departureHoldSeconds > 0) return;
        if (emergency.phase === 'transporting') {
            // It turns off the road like every other vehicle.
            if (
                runtime.laneChange === null &&
                getRemainingDistance(runtime) < TURN_OFF_PREPARATION_DISTANCE
            ) {
                emergency.phase = 'returning';
                return;
            }
        } else if (
            getRemainingDistance(runtime) < 0.02 &&
            runtime.laneChange === null
        ) {
            emergency.phase = 'at-scene';
            runtime.currentVehicle = Object.freeze({
                ...runtime.currentVehicle,
                speed: 0,
            });
            if (emergency.sceneAhead !== null) {
                this.planTurnToScene(runtime, emergency, emergency.sceneAhead);
                emergency.sceneAhead = null;
            }
            return;
        }

        emergency.yieldPauseSeconds = Math.max(
            0,
            emergency.yieldPauseSeconds - fixedStepSeconds,
        );
        emergency.blockedSeconds =
            runtime.currentVehicle.speed > STANDSTILL_SPEED
                ? 0
                : emergency.blockedSeconds + fixedStepSeconds;
        emergency.squeezeSeconds =
            emergency.blockedSeconds > SQUEEZE_DELAY_SECONDS
                ? SQUEEZE_SECONDS
                : Math.max(0, emergency.squeezeSeconds - fixedStepSeconds);
        if (
            emergency.blockedSeconds > SQUEEZE_DELAY_SECONDS &&
            (runtime.dynamics.lateral?.offset ?? 0) < -BESIDE_LANE_OFFSET &&
            this.facesOncomingVehicle(runtime)
        ) {
            this.squeezeOut(runtime, 0);
        }
        // Cars that wait for this vehicle can be the ones that block it.
        if (emergency.blockedSeconds >= JAM_SECONDS) {
            emergency.blockedSeconds = 0;
            emergency.yieldPauseSeconds = YIELD_PAUSE_SECONDS;
        }
    }

    /**
     * Turns a patrol car around at the end of its way and sends it to the next
     * point. Returns false when no road leads to another one.
     */
    private continuePatrol(
        runtime: VehicleRuntime,
        emergency: EmergencyDrive,
    ): boolean {
        const { patrol } = emergency.call;
        if (
            patrol === undefined ||
            runtime.laneChange !== null ||
            runtime.currentVehicle.speed > STANDSTILL_SPEED ||
            getRemainingDistance(runtime) > PATROL_END_DISTANCE
        ) {
            return true;
        }

        const segmentId: string | undefined = this.getLane(runtime)?.segmentId;
        const points = patrol.points.filter(
            ({ laneId }) => this.lanesById.get(laneId)?.segmentId !== segmentId,
        );
        for (let tried: number = 0; tried < points.length; tried += 1) {
            const point = points[emergency.patrolLeg % points.length];
            emergency.patrolLeg += 1;
            const turn = this.createTurn(runtime, [point]);
            if (turn === null) continue;

            // The car waits for room to turn, as it does after a call.
            emergency.turn = turn;
            emergency.phase = 'at-scene';
            emergency.blockedSeconds = 0;
            return true;
        }

        return false;
    }

    /** Returns false when no road leads back. */
    private continueScene(
        runtime: VehicleRuntime,
        emergency: EmergencyDrive,
    ): boolean {
        const { fixedStepSeconds } = this.options;
        if (emergency.wayBack !== null) {
            const isBeingPassed: boolean = [
                ...this.options.vehicles.values(),
            ].some(
                ({ passedEmergencyId }) =>
                    passedEmergencyId === runtime.currentVehicle.id,
            );
            if (isBeingPassed) return true;

            startReturn(emergency);
            this.startRoute(runtime, emergency.wayBack);
            emergency.wayBack = null;
            return true;
        }
        if (emergency.turn !== null) {
            emergency.blockedSeconds += fixedStepSeconds;
            if (
                this.canStartTurn(
                    runtime,
                    emergency.turn,
                    emergency.blockedSeconds,
                )
            ) {
                emergency.phase = 'turning';
                emergency.blockedSeconds = 0;
            }
            return true;
        }

        emergency.remainingSceneSeconds -= fixedStepSeconds;
        if (emergency.remainingSceneSeconds > 0) return true;

        emergency.blockedSeconds = 0;
        const lane: Lane | undefined = this.getLane(runtime);
        const { position } = runtime.currentVehicle;
        if (lane === undefined || position === null) return false;

        const direct: CalculatedRoute | null = this.findWayBack(emergency, {
            distance: getAbsoluteLaneProgress(runtime),
            laneId: lane.id,
        });
        if (direct !== null) {
            emergency.wayBack = direct;
            return true;
        }

        emergency.turn = this.createTurn(runtime, emergency.call.returnTo);

        return emergency.turn !== null;
    }

    /** Lets a vehicle turn around to stop across the street. */
    private planTurnToScene(
        runtime: VehicleRuntime,
        emergency: EmergencyDrive,
        scene: RoutingLanePosition,
    ): void {
        const turn = this.createTurn(runtime, [scene]);
        // Without a way there, the vehicle stays where it is.
        emergency.turn = turn && { ...turn, leadsToScene: true };
        emergency.blockedSeconds = 0;
    }

    /** Creates a U-turn on the spot and the way on from its end. */
    private createTurn(
        runtime: VehicleRuntime,
        destinations: readonly RoutingLanePosition[],
    ): EmergencyTurn | null {
        const lane: Lane | undefined = this.getLane(runtime);
        const { headingRadians, position } = runtime.currentVehicle;
        if (lane === undefined || position === null) return null;

        const target: LaneProjection | null = this.findOppositeLane(lane, {
            x: position.x - Math.cos(headingRadians) * TURN_SHIFT,
            z: position.z - Math.sin(headingRadians) * TURN_SHIFT,
        });
        const route: CalculatedRoute | null =
            target === null
                ? null
                : findCheapestRoute(
                      this.options.graph,
                      { distance: target.distance, laneId: target.laneId },
                      destinations,
                  );
        if (target === null || route === null) return null;

        const path: ParkingPath = createTurnAroundPath(
            { headingRadians, position },
            sampleVehiclePath(target.metrics, target.distance),
        );

        return {
            ...measureTurn(path, runtime.currentVehicle),
            distance: 0,
            isReversing: false,
            leadsToScene: false,
            path,
            route,
            speed: 0,
        };
    }

    private continueTurn(
        runtime: VehicleRuntime,
        emergency: EmergencyDrive,
    ): void {
        const { turn } = emergency;
        if (turn === null) return;

        const { fixedStepSeconds } = this.options;
        const { currentVehicle } = runtime;
        const speed: number = Math.min(
            TURN_SPEED,
            turn.speed + TURN_ACCELERATION * fixedStepSeconds,
        );
        const step: number = speed * fixedStepSeconds;
        const distance: number = turn.isReversing
            ? Math.max(0, turn.distance - step)
            : Math.min(turn.path.length, turn.distance + step);
        const pose = sampleParkingPath(turn.path, distance / turn.path.length);
        const body: FootprintPolygon = createFootprintPolygon({
            ...pose,
            length: currentVehicle.length,
            width: currentVehicle.width,
        });
        const currentBody: FootprintPolygon | null =
            currentVehicle.position === null
                ? null
                : createFootprintPolygon({
                      headingRadians: currentVehicle.headingRadians,
                      length: currentVehicle.length,
                      position: currentVehicle.position,
                      width: currentVehicle.width,
                  });
        for (const {
            currentVehicle: other,
        } of this.options.vehicles.values()) {
            if (other.id === currentVehicle.id || other.position === null) {
                continue;
            }
            const otherBody: FootprintPolygon = createFootprintPolygon({
                headingRadians: other.headingRadians,
                length: other.length,
                position: other.position,
                width: other.width,
            });
            if (
                isFootprintPolygonOverlapping(body, otherBody) &&
                (currentBody === null ||
                    !isFootprintPolygonOverlapping(currentBody, otherBody))
            ) {
                turn.speed = 0;
                emergency.blockedSeconds += fixedStepSeconds;
                if (emergency.blockedSeconds > TURN_BLOCKED_SECONDS) {
                    emergency.blockedSeconds = 0;
                    turn.isReversing = !turn.isReversing;
                }
                return;
            }
        }

        emergency.blockedSeconds = 0;
        turn.distance = distance;
        turn.speed = speed;
        runtime.currentVehicle = Object.freeze({
            ...currentVehicle,
            headingRadians: pose.headingRadians,
            position: pose.position,
            speed,
        });
        if (turn.isReversing && distance === 0) {
            turn.isReversing = false;
            turn.speed = 0;
            emergency.phase = 'at-scene';
            return;
        }
        if (distance < turn.path.length) return;

        if (turn.leadsToScene) emergency.phase = 'responding';
        else startReturn(emergency);
        emergency.turn = null;
        runtime.dynamics = { ...runtime.dynamics, lateral: undefined };
        this.startRoute(runtime, turn.route);
    }

    private findOppositeLane(
        lane: Lane,
        point: RoadPoint,
    ): LaneProjection | null {
        return (this.lanesBySegmentId.get(lane.segmentId) ?? [])
            .filter(({ startNodeId }) => startNodeId !== lane.startNodeId)
            .map((opposite) => projectOntoLane(opposite, point))
            .reduce<LaneProjection | null>(
                (closest, candidate) =>
                    candidate !== null &&
                    (closest === null || candidate.offset < closest.offset)
                        ? candidate
                        : closest,
                null,
            );
    }

    private findWayBack(
        { call }: EmergencyDrive,
        start: RoutingLanePosition,
    ): CalculatedRoute | null {
        return findCheapestRoute(this.options.graph, start, call.returnTo);
    }

    private startRoute(
        runtime: VehicleRuntime,
        route: NonNullable<VehicleRuntime['route']>,
    ): void {
        const routePaths: readonly VehicleRoutePath[] =
            resolveVehicleRoutePaths(this.options.graph, route);
        if (routePaths.length === 0) return;

        const { id, speed, vehicleTypeId } = runtime.currentVehicle;
        runtime.route = route;
        runtime.routePaths = routePaths;
        runtime.routeStepIndex = 0;
        runtime.completedStopConnectionId = null;
        runtime.avoidedConnectionIds.clear();
        runtime.mandatoryTurnIntent = null;
        runtime.isAutomaticMandatoryTurnIntent = false;
        runtime.autonomousIntentRouteStepIndex = -1;
        runtime.standstillSeconds = 0;
        runtime.currentVehicle = createVehicleOnPath(
            id,
            routePaths[0],
            0,
            'running',
            speed,
            runtime.dynamics,
            vehicleTypeId,
        );
        this.options.onRouteChanged(runtime);
    }

    /** A vehicle that could not move did not move sideways either. */
    private keepPositionOfStandingVehicle(runtime: VehicleRuntime): void {
        const { currentVehicle, dynamics, lateralBeforeStep, previousVehicle } =
            runtime;
        if (
            dynamics.lateral !== lateralBeforeStep &&
            runtime.emergency?.phase !== 'turning' &&
            currentVehicle.position === previousVehicle.position
        ) {
            runtime.dynamics = { ...dynamics, lateral: lateralBeforeStep };
        }
        runtime.lateralBeforeStep = runtime.dynamics.lateral;
    }
}

/** Returns the fastest route to one of several lane positions. */
export function findCheapestRoute(
    graph: LaneGraph,
    start: RoutingLanePosition,
    destinations: readonly RoutingLanePosition[],
): CalculatedRoute | null {
    let best: CalculatedRoute | null = null;
    for (const destination of destinations) {
        const result = findShortestRoute(graph, start, destination);
        if (
            result.success &&
            (best === null || result.route.costSeconds < best.costSeconds)
        ) {
            best = result.route;
        }
    }

    return best;
}

function startReturn(emergency: EmergencyDrive): void {
    if (emergency.call.patrol !== undefined) emergency.phase = 'patrolling';
    else {
        emergency.phase =
            emergency.call.bringsPatient === true
                ? 'transporting'
                : 'returning';
    }
    emergency.targetOffset = 0;
    emergency.blockedSeconds = 0;
}

function hasPriority({
    departureHoldSeconds,
    emergency,
}: VehicleRuntime): boolean {
    return (
        isDrivingWithPriority(emergency) &&
        emergency !== undefined &&
        emergency.yieldPauseSeconds <= 0 &&
        departureHoldSeconds <= 0
    );
}

function moveSideways(
    runtime: VehicleRuntime,
    targetOffset: number,
    fixedStepSeconds: number,
    steering: LateralSteering,
): void {
    const { currentVehicle, dynamics } = runtime;
    if (dynamics.lateral === undefined && targetOffset === 0) return;

    runtime.dynamics = {
        ...dynamics,
        lateral:
            advanceLateralPosition(
                dynamics.lateral,
                targetOffset,
                currentVehicle.speed * fixedStepSeconds,
                steering,
            ) ?? undefined,
    };
}

/** Moves a standing vehicle a little to the side. */
function squeezeAside(
    runtime: VehicleRuntime,
    targetOffset: number,
    distance: number,
): void {
    const { currentVehicle, dynamics } = runtime;
    const offset: number = dynamics.lateral?.offset ?? 0;
    const missing: number = targetOffset - offset;
    const step: number =
        Math.sign(missing) * Math.min(distance, Math.abs(missing));
    if (step === 0 || currentVehicle.position === null) return;

    const { headingRadians, position } = currentVehicle;
    const slope: number = dynamics.lateral?.slope ?? 0;
    const laneHeading: number = headingRadians - Math.atan(slope);
    runtime.dynamics = {
        ...dynamics,
        lateral: { offset: offset + step, slope },
    };
    runtime.lateralBeforeStep = runtime.dynamics.lateral;
    runtime.currentVehicle = Object.freeze({
        ...currentVehicle,
        position: Object.freeze({
            x: position.x - Math.sin(laneHeading) * step,
            z: position.z + Math.cos(laneHeading) * step,
        }),
    });
}

/** Behind this distance, a driver has passed a vehicle at a scene. */
function getPassedDistance(
    { currentVehicle }: VehicleRuntime,
    emergency: VehicleRuntime,
): number {
    const { emergency: drive, currentVehicle: standing } = emergency;

    return (
        currentVehicle.length / 2 +
        (drive?.turn?.halfLength ?? standing.length / 2) +
        FRONT_MARGIN * 2
    );
}

/** Finds the part of the road that a turning vehicle covers. */
function measureTurn(
    path: ParkingPath,
    { headingRadians, length, width }: Vehicle,
): Pick<
    EmergencyTurn,
    'center' | 'halfLength' | 'halfWidth' | 'headingRadians'
> {
    const start: RoadPoint = sampleParkingPath(path, 0).position;
    const cosine: number = Math.cos(headingRadians);
    const sine: number = Math.sin(headingRadians);
    const count: number = Math.ceil(path.length / TURN_SAMPLE_DISTANCE);
    const corners = Array.from({ length: count + 1 }, (_, index) =>
        createFootprintPolygon({
            ...sampleParkingPath(path, index / count),
            length,
            width,
        }),
    ).flatMap((body) =>
        body.corners.map(({ x, z }) => ({
            along: (x - start.x) * cosine + (z - start.z) * sine,
            right: (z - start.z) * cosine - (x - start.x) * sine,
        })),
    );
    const along: readonly number[] = corners.map((corner) => corner.along);
    const right: readonly number[] = corners.map((corner) => corner.right);
    const first: number = Math.min(...along);
    const last: number = Math.max(...along);
    const left: number = Math.min(...right);
    const farRight: number = Math.max(...right);
    const middle: number = (first + last) / 2;
    const side: number = (left + farRight) / 2;

    return {
        center: {
            x: start.x + cosine * middle - sine * side,
            z: start.z + sine * middle + cosine * side,
        },
        halfLength: (last - first) / 2,
        halfWidth: (farRight - left) / 2,
        headingRadians,
    };
}

/** Returns the way that a driver has left before the area of a turn. */
function getRoomBeforeTurn(
    vehicle: Vehicle,
    { currentVehicle, emergency }: VehicleRuntime,
    distance: number,
): number {
    return getRoomBeforeArea(
        vehicle,
        emergency?.turn?.halfLength ?? currentVehicle.length / 2,
        distance,
    );
}

/** Returns the way before a part of the road that has to stay free. */
function getRoomBeforeArea(
    { length }: Vehicle,
    halfLength: number,
    distance: number,
): number {
    return distance - halfLength - TURN_CLEARANCE - length / 2;
}

function canStopBeforeTurn(
    vehicle: Vehicle,
    emergency: VehicleRuntime,
    distance: number,
): boolean {
    return canStopWithin(
        vehicle,
        getRoomBeforeTurn(vehicle, emergency, distance),
    );
}

/** Returns the speed that leads to a gentle stop with some way to spare. */
function getStoppingSpeed(
    { comfortableBrakingDeceleration }: Vehicle,
    room: number,
): number {
    return Math.sqrt(
        comfortableBrakingDeceleration * Math.max(0, room - STOP_RESERVE),
    );
}

function canStopWithin(vehicle: Vehicle, room: number): boolean {
    return (
        room > -DISTANCE_EPSILON &&
        vehicle.speed ** 2 <= 2 * vehicle.comfortableBrakingDeceleration * room
    );
}

function getOffset(from: VehicleRuntime, to: VehicleRuntime): RoadPoint {
    const start: RoadPoint | null = from.currentVehicle.position;
    const end: RoadPoint | null = to.currentVehicle.position;

    return start === null || end === null
        ? { x: Infinity, z: Infinity }
        : { x: end.x - start.x, z: end.z - start.z };
}

function getRemainingDistance({
    currentVehicle,
    routePaths,
    routeStepIndex,
}: VehicleRuntime): number {
    let distance: number = -currentVehicle.progress;
    for (
        let index: number = routeStepIndex;
        index < routePaths.length;
        index += 1
    ) {
        distance += routePaths[index].metrics.length;
    }

    return distance;
}

/** Returns the speed that keeps a gap to the vehicle on the way. */
function getClearSpeed(
    { comfortableBrakingDeceleration, desiredSpeed }: Vehicle,
    { distance, obstacleSpeed }: Clearance,
): number {
    if (obstacleSpeed === null) return desiredSpeed;

    // An oncoming vehicle uses a part of the distance itself.
    const available: number =
        obstacleSpeed < -STANDSTILL_SPEED ? distance / 2 : distance;

    return Math.min(
        desiredSpeed,
        Math.sqrt(
            Math.max(obstacleSpeed, 0) ** 2 +
                comfortableBrakingDeceleration *
                    Math.max(available - PASSING_GAP, 0),
        ),
    );
}

function findBlockingObstacle(
    footprint: VehicleFootprint,
    obstacles: readonly Obstacle[],
): Obstacle | undefined {
    const { x, z } = footprint.position;
    let body: FootprintPolygon | null = null;
    let enlargedBody: FootprintPolygon | null = null;

    return obstacles.find(({ bodies, hasMargin, position, reach }) => {
        if (Math.hypot(position.x - x, position.z - z) > reach) return false;

        let ownBody: FootprintPolygon;
        if (hasMargin) {
            enlargedBody ??= createFootprintPolygon(enlarge(footprint));
            ownBody = enlargedBody;
        } else {
            body ??= createFootprintPolygon(footprint);
            ownBody = body;
        }
        return bodies.some((other) =>
            isFootprintPolygonOverlapping(ownBody, other),
        );
    });
}

function enlarge(footprint: VehicleFootprint): VehicleFootprint {
    return {
        ...footprint,
        length: footprint.length + FRONT_MARGIN,
        width: footprint.width + SIDE_MARGIN,
    };
}
