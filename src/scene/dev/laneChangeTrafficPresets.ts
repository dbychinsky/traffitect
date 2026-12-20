import type { LaneMovementType } from '#/traffic/lanes/laneGraph';

/** Identifies one traffic situation of the lane-change visual fixture. */
export type LaneChangeTrafficPresetId =
    | 'single'
    | 'safe-gap'
    | 'occupied-target'
    | 'fast-follower'
    | 'slow-leader'
    | 'gap-closes'
    | 'competing'
    | 'simultaneous'
    | 'marking-dashed'
    | 'marking-solid'
    | 'marking-revalidate'
    | 'mandatory-left'
    | 'mandatory-right'
    | 'mandatory-left-occupied'
    | 'overtake-slow-leader'
    | 'overtake-blocked'
    | 'overtake-solid-divider'
    | 'overtake-stopped-leader'
    | 'overtake-mandatory-priority'
    | 'traffic-queue-avoidance'
    | 'traffic-stopped-subject-queue-avoidance'
    | 'traffic-no-benefit'
    | 'traffic-turn-only-lane';

/** Places one vehicle on a lane of the fixture road. */
export interface LaneChangePresetVehicle {
    readonly id: string;
    /** Lane index across the one-way road; index 0 is the rightmost lane. */
    readonly laneIndex: number;
    /** Distance along the lane from its start, in world units. */
    readonly distance: number;
    readonly speed: number;
    /** Desired speed when the vehicle starts from a different speed. */
    readonly desiredSpeed?: number;
}

/** Describes a deterministic traffic situation and what it demonstrates. */
export interface LaneChangeTrafficPreset {
    readonly id: LaneChangeTrafficPresetId;
    readonly label: string;
    readonly description: string;
    /** Vehicle selected as controlled when the preset loads. */
    readonly controlledVehicleId: string;
    /** Vehicles spawned before any maneuver; empty for the single vehicle. */
    readonly vehicles: readonly LaneChangePresetVehicle[];
    readonly mandatoryTurnMovement?: 'left' | 'right';
    readonly enablesOvertaking?: boolean;
    /** Enables the opt-in delay-based lane selection for this fixture. */
    readonly enablesTrafficDistribution?: boolean;
    /** Restricts one lane's junction exit to a single movement. */
    readonly turnOnlyLane?: {
        readonly laneIndex: number;
        readonly movement: LaneMovementType;
    };
    /** Optional override on a same-direction divider. */
    readonly marking?: {
        readonly boundary?: 'divider:0' | 'divider:1' | 'divider:2';
        readonly pattern: 'dashed' | 'solid';
        readonly startDistance: number;
        readonly endDistance: number;
    };
}

/** Matches the single-vehicle fixture, which keeps its own spawn route. */
export const SINGLE_VEHICLE_PRESET_ID: LaneChangeTrafficPresetId = 'single';

/** Speed shared by the traffic presets, matching the simulation tests. */
export const PRESET_FREE_SPEED: number = 2;

/**
 * Lists the selectable traffic presets.
 *
 * The positions and speeds mirror the deterministic scenarios in
 * `laneChangeMultiVehicle.test.ts`. Whether a request is safe is decided by
 * `VehicleSimulation`, never by the fixture.
 */
export const LANE_CHANGE_TRAFFIC_PRESETS: readonly LaneChangeTrafficPreset[] = [
    {
        id: 'single',
        label: 'Single vehicle',
        description: 'One vehicle on an empty road.',
        controlledVehicleId: 'lane-change-vehicle',
        vehicles: [],
    },
    {
        id: 'safe-gap',
        label: 'Safe gap',
        description:
            'Vehicle A has ample room in both lanes. A left lane change is accepted and completes.',
        controlledVehicleId: 'A',
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 20, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 0, distance: 30, speed: PRESET_FREE_SPEED },
            { id: 'C', laneIndex: 0, distance: 10, speed: PRESET_FREE_SPEED },
            { id: 'D', laneIndex: 1, distance: 30, speed: PRESET_FREE_SPEED },
            { id: 'E', laneIndex: 1, distance: 10, speed: PRESET_FREE_SPEED },
        ],
    },
    {
        id: 'occupied-target',
        label: 'Occupied target lane',
        description:
            'Vehicle B is beside vehicle A in the target lane. A left lane change is rejected.',
        controlledVehicleId: 'A',
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 20, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 1, distance: 20, speed: PRESET_FREE_SPEED },
        ],
    },
    {
        id: 'fast-follower',
        label: 'Fast approaching follower',
        description:
            'Vehicle B approaches quickly from behind in the target lane. A left lane change is rejected.',
        controlledVehicleId: 'A',
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 20, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 1, distance: 10, speed: 4 },
        ],
    },
    {
        id: 'slow-leader',
        label: 'Slow vehicle ahead',
        description:
            'Vehicle B is slow and ahead of A in the same lane. A left lane change is accepted; without one, A follows B.',
        controlledVehicleId: 'A',
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 20, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 0, distance: 30, speed: 0.5 },
        ],
    },
    {
        id: 'gap-closes',
        label: 'Gap closes during signaling',
        description:
            'Vehicle B is a fast follower in the target lane. A left lane change is accepted, then rejected when signaling ends.',
        controlledVehicleId: 'A',
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 20, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 1, distance: 12, speed: 3 },
        ],
    },
    {
        id: 'competing',
        label: 'Competing lane changes',
        description:
            'Vehicles A and B share lane 1. After one requests a lane change, the other request is rejected as lane-reserved.',
        controlledVehicleId: 'A',
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 20, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 1, distance: 40, speed: PRESET_FREE_SPEED },
        ],
    },
    {
        id: 'simultaneous',
        label: 'Simultaneous non-conflicting lane changes',
        description:
            'Vehicles A and B use disjoint lane pairs. Both left lane changes are accepted and run together.',
        controlledVehicleId: 'A',
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 20, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 2, distance: 22, speed: PRESET_FREE_SPEED },
        ],
    },
    {
        id: 'marking-dashed',
        label: 'Dashed marking',
        description: 'Vehicle A may cross the dashed lane divider.',
        controlledVehicleId: 'A',
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 20, speed: PRESET_FREE_SPEED },
        ],
        marking: { pattern: 'dashed', startDistance: 10, endDistance: 50 },
    },
    {
        id: 'marking-solid',
        label: 'Solid marking',
        description: 'Vehicle A cannot cross the solid lane divider.',
        controlledVehicleId: 'A',
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 20, speed: PRESET_FREE_SPEED },
        ],
        marking: { pattern: 'solid', startDistance: 10, endDistance: 50 },
    },
    {
        id: 'marking-revalidate',
        label: 'Solid after signaling',
        description:
            'The divider changes to solid ahead of A; signaling may move the crossing into the solid interval.',
        controlledVehicleId: 'A',
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 20, speed: PRESET_FREE_SPEED },
        ],
        marking: { pattern: 'solid', startDistance: 25.8, endDistance: 50 },
    },
    {
        id: 'mandatory-left',
        label: 'Prepare for left turn',
        description:
            'The controlled vehicle prepares for the configured left turn before reaching the junction.',
        controlledVehicleId: 'A',
        mandatoryTurnMovement: 'left',
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 18, speed: PRESET_FREE_SPEED },
        ],
    },
    {
        id: 'mandatory-right',
        label: 'Prepare for right turn',
        description:
            'The controlled vehicle prepares for the configured right turn before reaching the junction.',
        controlledVehicleId: 'A',
        mandatoryTurnMovement: 'right',
        vehicles: [
            { id: 'A', laneIndex: 3, distance: 18, speed: PRESET_FREE_SPEED },
        ],
    },
    {
        id: 'mandatory-left-occupied',
        label: 'Left turn with occupied lane',
        description:
            'The controlled vehicle waits before the junction while the required adjacent lane is occupied, then retries.',
        controlledVehicleId: 'A',
        mandatoryTurnMovement: 'left',
        marking: {
            boundary: 'divider:0',
            pattern: 'dashed',
            startDistance: 0,
            endDistance: 80,
        },
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 18, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 1, distance: 55, speed: 0 },
            { id: 'C', laneIndex: 2, distance: 55, speed: 0 },
            { id: 'D', laneIndex: 3, distance: 55, speed: 0 },
        ],
    },
    {
        id: 'overtake-slow-leader',
        label: 'Pass a slow vehicle',
        description:
            'Vehicle A passes a slower leader on the left and returns right when clear.',
        controlledVehicleId: 'A',
        enablesOvertaking: true,
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 18, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 0, distance: 38, speed: 0.5 },
        ],
    },
    {
        id: 'overtake-blocked',
        label: 'Passing lane occupied',
        description:
            'Vehicle A waits behind a slow leader because the left passing lane is occupied.',
        controlledVehicleId: 'A',
        enablesOvertaking: true,
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 18, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 0, distance: 38, speed: 0.5 },
            { id: 'C', laneIndex: 1, distance: 24, speed: 0 },
        ],
    },
    {
        id: 'overtake-solid-divider',
        label: 'Solid divider blocks passing',
        description:
            'Vehicle A stays behind the slower leader while the left divider is solid.',
        controlledVehicleId: 'A',
        enablesOvertaking: true,
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 18, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 0, distance: 38, speed: 0.5 },
        ],
        marking: { pattern: 'solid', startDistance: 10, endDistance: 50 },
    },
    {
        id: 'overtake-stopped-leader',
        label: 'Stopped vehicle is not a pass target',
        description:
            'Vehicle A stays behind a stopped vehicle; queue avoidance is not enabled.',
        controlledVehicleId: 'A',
        enablesOvertaking: true,
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 18, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 0, distance: 38, speed: 0 },
        ],
    },
    {
        id: 'overtake-mandatory-priority',
        label: 'Mandatory turn takes priority',
        description:
            'Vehicle A prepares for its mandatory left turn instead of passing the slower leader.',
        controlledVehicleId: 'A',
        mandatoryTurnMovement: 'left',
        enablesOvertaking: true,
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 18, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 0, distance: 38, speed: 0.5 },
        ],
    },
    {
        id: 'traffic-queue-avoidance',
        label: 'Move around a queue',
        description:
            'Vehicle A changes to a faster adjacent lane to avoid a stopped queue.',
        controlledVehicleId: 'A',
        enablesTrafficDistribution: true,
        vehicles: [
            { id: 'A', laneIndex: 2, distance: 18, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 2, distance: 33, speed: 0 },
            { id: 'C', laneIndex: 2, distance: 42, speed: 0 },
        ],
    },
    {
        id: 'traffic-stopped-subject-queue-avoidance',
        label: 'Move from a stop around a queue',
        description:
            'A stopped vehicle accelerates into an adjacent lane with enough source-lane clearance.',
        controlledVehicleId: 'A',
        enablesTrafficDistribution: true,
        vehicles: [
            {
                id: 'A',
                laneIndex: 2,
                distance: 18,
                speed: 0,
                desiredSpeed: PRESET_FREE_SPEED,
            },
            { id: 'B', laneIndex: 2, distance: 50, speed: 0 },
            { id: 'C', laneIndex: 2, distance: 62, speed: 0 },
        ],
    },
    {
        id: 'traffic-no-benefit',
        label: 'No meaningful delay benefit',
        description:
            'Vehicle A stays in its lane because the adjacent lane offers no meaningful time saving.',
        controlledVehicleId: 'A',
        enablesTrafficDistribution: true,
        vehicles: [
            { id: 'A', laneIndex: 2, distance: 18, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 2, distance: 38, speed: 1.9 },
        ],
    },
    {
        id: 'traffic-turn-only-lane',
        label: 'Turn-only lane is not an escape',
        description:
            'Vehicle A stays behind a queue rather than entering an adjacent lane reserved for another turn.',
        controlledVehicleId: 'A',
        enablesTrafficDistribution: true,
        turnOnlyLane: { laneIndex: 1, movement: 'left' },
        vehicles: [
            { id: 'A', laneIndex: 0, distance: 18, speed: PRESET_FREE_SPEED },
            { id: 'B', laneIndex: 0, distance: 33, speed: 0 },
            { id: 'C', laneIndex: 0, distance: 42, speed: 0 },
        ],
    },
];

/** Returns the preset with the given ID. */
export function getLaneChangeTrafficPreset(
    id: LaneChangeTrafficPresetId,
): LaneChangeTrafficPreset {
    const preset = LANE_CHANGE_TRAFFIC_PRESETS.find(
        (candidate) => candidate.id === id,
    );
    if (preset === undefined) {
        throw new Error(`Unknown lane change traffic preset: ${id}`);
    }
    return preset;
}

/** Parses a preset ID from untrusted input, defaulting to the single vehicle. */
export function parseLaneChangeTrafficPresetId(
    value: string,
): LaneChangeTrafficPresetId {
    return (
        LANE_CHANGE_TRAFFIC_PRESETS.find((preset) => preset.id === value)?.id ??
        SINGLE_VEHICLE_PRESET_ID
    );
}
