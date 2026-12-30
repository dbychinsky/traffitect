import type { RoadPoint } from '#/roads/model';
import type { EmergencyCall } from '#/traffic/emergency/emergencyDrive';
import type { VehicleDriver } from '#/traffic/vehicles/vehicleDrivers';
import type { VehicleTypeId } from '#/traffic/vehicles/vehicleTypes';
import type { TrafficSign } from '#/roads/trafficSigns';
import type { ApproachControl } from '#/roads/markings/roadMarkingConfiguration';
import type { VehicleBlockingDependency } from '#/traffic/vehicles/vehicleGridlock';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import type { LaneChangeMarkingSnapshot } from '#/traffic/lanes/laneChangeMarkingSnapshot';
import type { VehicleId } from '#/traffic/vehicles/vehicleModel';
import type {
    CourtesyConfiguration,
    CourtesyDiagnostics,
} from '#/traffic/vehicles/junctionCourtesy';
import type {
    JunctionTrafficSignalController,
    TrafficSignalRightOnRedPolicy,
} from '#/traffic/signals/trafficSignalProgram';

/**
 * Describes a trip that starts or ends at a parking space beside the road.
 */
export interface VehicleTripOptions {
    /** Speed at the end of the route, where the vehicle turns off the road. */
    readonly arrivalSpeed?: number;
    /** Time in which the vehicle still moves from its parking space. */
    readonly departureHoldSeconds?: number;
    /** Speed at which the vehicle reaches the lane after that time. */
    readonly departureSpeed?: number;
    /** Without a driver, the vehicle keeps the speed of the simulation. */
    readonly driver?: VehicleDriver;
    /**
     * The vehicle stops at the end of its route until the hold is released, see
     * `VehicleSimulation.releaseArrival`.
     */
    readonly waitsForArrival?: boolean;
    /** Gives the vehicle priority until it has served the call. */
    readonly emergency?: EmergencyCall;
}

/** Describes a vehicle that is about to turn off the road. */
export interface HeldArrival {
    /** Distance to the end of the route. */
    readonly distance: number;
    /** Position at the end of the route. */
    readonly pose: {
        readonly headingRadians: number;
        readonly position: RoadPoint;
    };
    readonly speed: number;
}

/**
 * Reports junction admission and clearance events collected by the simulation.
 */
export interface JunctionSimulationMetrics {
    readonly blockedExitAdmissionDenials: number;
    readonly courtesyAcceptedOffers: number;
    readonly courtesyCompletedAgreements: number;
    readonly courtesyExpiredOrCancelledAgreements: number;
    readonly courtesyOpportunities: number;
    readonly courtesyRejectedOffers: number;
    readonly deadlockBreakResolutions: number;
    readonly deadlockRecoveryAttempts: number;
    readonly priorityCycleResolutions: number;
    readonly resolvedDeadlocks: number;
    readonly successfulJunctionExits: number;
    readonly totalJunctionAdmissions: number;
    readonly activeCourtesyAgreements: number;
    readonly eligibleCourtesyJunctionCount: number;
}

/**
 * Describes a cyclic group that has remained blocked across diagnostics checks.
 */
export interface TrafficDeadlockGroup {
    readonly dependencies: readonly VehicleBlockingDependency[];
    readonly durationSeconds: number;
    readonly vehicleIds: readonly VehicleId[];
}

/**
 * Lists the known vehicle dependencies for one stopped vehicle.
 */
export interface VehicleBlockingState {
    readonly dependencies: readonly VehicleBlockingDependency[];
    readonly vehicleId: VehicleId;
}

/**
 * Reports the latest traffic state without mutating simulation behavior.
 */
export interface TrafficSimulationDiagnostics {
    readonly blockedVehicleIds: readonly VehicleId[];
    readonly blockingDependencies: readonly VehicleBlockingState[];
    readonly deadlockedVehicleIds: readonly VehicleId[];
    readonly deadlockGroups: readonly TrafficDeadlockGroup[];
    readonly courtesy: CourtesyDiagnostics;
    readonly deadlockRecoveryAttempts: number;
    readonly movingVehicleIds: readonly VehicleId[];
    readonly resolvedDeadlocks: number;
    readonly waitingVehicleIds: readonly VehicleId[];
}

/**
 * Places the junction stop position of one road approach in front of a
 * pedestrian crossing or a painted STOP or YIELD line.
 */
export interface JunctionCrossingStop {
    /**
     * Distance from the lane ends of the approach to the road-side edge of the
     * crossing, or to the upstream edge of the STOP or YIELD paint.
     */
    readonly distance: number;
    /**
     * Marks a stop at an effective STOP or YIELD line.
     * A vehicle at a STOP sign then stops at the line, even when the line lies
     * closer to the junction than the sign.
     * Without a line it stops at the farther of the sign and the crossing.
     */
    readonly isControlLine?: boolean;
    readonly nodeId: string;
    readonly segmentId: string;
}

/**
 * Supplies fresh road and marking snapshots without enabling lane changes.
 */
export interface ExperimentalLaneChangeGeometry {
    readonly layout: RoadRenderLayout;
    readonly markings: LaneChangeMarkingSnapshot;
}

/**
 * Configures deterministic movement for a vehicle simulation instance.
 */
export interface VehicleSimulationOptions {
    /**
     * Enables autonomous mandatory-turn, traffic-distribution, and overtaking
     * maneuvers for gameplay vehicles.
     */
    readonly autonomousLaneChangesEnabled?: boolean;
    /**
     * Lets drivers choose their roads by the current traffic.
     *
     * A driver looks at the traffic again on every new road. This needs
     * autonomous lane changes; without them only new trips avoid queues.
     */
    readonly avoidsCongestion?: boolean;
    /**
     * Enables isolated single-vehicle lane-change experiments on a snapshot.
     */
    readonly experimentalLaneChangeLayout?: RoadRenderLayout;
    /**
     * Supplies a detached effective-marking snapshot for experimental admission.
     * Requests fail closed when it is absent.
     */
    readonly experimentalLaneChangeMarkings?: LaneChangeMarkingSnapshot;
    /**
     * Allows explicit lane-change requests with other vehicles present.
     *
     * Requires `experimentalLaneChangeLayout`. Competing maneuvers reserve both
     * involved lanes. Without this option only a single vehicle may change lanes.
     */
    readonly experimentalMultiVehicleLaneChanges?: boolean;
    /**
     * Enables conservative passing behavior for isolated development scenarios.
     *
     * Requires experimental multi-vehicle lane changes and a lane-change layout.
     */
    readonly experimentalOvertaking?: boolean;
    /**
     * Enables experimental delay-based lane selection in development scenarios.
     *
     * Requires multi-vehicle lane changes and a lane-change layout.
     */
    readonly experimentalTrafficDistribution?: boolean;
    /**
     * Overrides the deterministic voluntary-yielding parameters for a simulation
     * scenario without exposing gameplay HUD controls.
     */
    readonly courtesy?: Partial<CourtesyConfiguration>;
    /**
     * Semantic signs that control junction admission for this simulation.
     */
    readonly trafficSigns?: readonly TrafficSign[];
    readonly approachControls?: readonly ApproachControl[];
    readonly trafficSignalControllers?: readonly JunctionTrafficSignalController[];
    /**
     * Regional default inherited by controllers and movements without overrides.
     * Defaults to prohibited when a simulation has no region context.
     */
    readonly rightOnRedPolicy?: TrafficSignalRightOnRedPolicy;
    /**
     * Pedestrian crossings and painted STOP or YIELD lines in front of which
     * waiting vehicles stop.
     * Other approaches use the default junction stop distance.
     */
    readonly crossingStops?: readonly JunctionCrossingStop[];
    readonly comfortableBrakingDeceleration?: number;
    readonly maximumAcceleration?: number;
    readonly minimumFollowingGap?: number;
    readonly minimumReactionDelaySeconds?: number;
    readonly maximumReactionDelaySeconds?: number;
    readonly fixedStepSeconds?: number;
    readonly speed?: number;
    /**
     * Sets how long a standing vehicle waits at a junction before it searches
     * for a detour.
     * Defaults to 60 simulated seconds.
     */
    readonly rerouteWaitSeconds?: number;
    /**
     * Selects the type used by legacy spawns without an explicit type.
     */
    readonly defaultVehicleTypeId?: VehicleTypeId;
    /**
     * Compatibility length used only by legacy spawns without an explicit type.
     */
    readonly vehicleLength?: number;
    /**
     * Compatibility width used only by legacy spawns without an explicit type.
     */
    readonly vehicleWidth?: number;
}
