import { connectRoad } from '#/roads/asymmetricNetwork.fixture';
import { createRoadNetwork, type RoadNetwork } from '#/roads/network';
import {
    createRoadRenderLayout,
    type RoadRenderLayout,
} from '#/roads/roadGeometry';
import { distanceToPathPoint } from '#/roads/markings/roadMarkingResolution';
import {
    applyLongitudinalMarkingEdit,
    setCustomLaneMovementConfiguration,
} from '#/roads/markings/roadMarkingConfiguration';
import { resolveSectionLongitudinalOverrides } from '#/roads/markings/longitudinalMarkingResolution';
import {
    buildRoadMarkings,
    type RoadMarkingLayout,
} from '#/roads/markings/roadMarkings';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { buildMapCrosswalks } from '#/scene/roads/mapCrosswalks';
import {
    createLaneChangeMarkingSnapshot,
    type LaneChangeMarkingSnapshot,
} from '#/traffic/lanes/laneChangeMarkingSnapshot';
import {
    buildLaneGraph,
    type Lane,
    type LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import {
    findAdjacentLane,
    type LaneChangeDirection,
} from '#/traffic/lanes/laneAdjacency';
import {
    calculateLaneChangeDistance,
    LANE_CHANGE_SIGNAL_LEAD_SECONDS,
    type LaneChangeDistanceResult,
} from '#/traffic/lanes/laneChangeDistance';
import { createVehiclePathMetrics } from '#/traffic/vehicles/vehiclePath';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import type { Vehicle, VehicleRoute } from '#/traffic/vehicles/vehicleModel';
import {
    getLaneChangeTrafficPreset,
    PRESET_FREE_SPEED,
    SINGLE_VEHICLE_PRESET_ID,
    type LaneChangeTrafficPreset,
    type LaneChangeTrafficPresetId,
} from '#/scene/dev/laneChangeTrafficPresets';

export const FIXTURE_VEHICLE_ID: string = 'lane-change-vehicle';

export type LaneChangeFixtureScenario =
    'straight' | 'curved' | 'one-way-four-lane';

type FixtureLaneChangeDistanceResult =
    | LaneChangeDistanceResult
    | { readonly success: false; readonly reason: 'no-adjacent-lane' };

/** Describes the area the camera frames, in world units. */
export interface LaneChangeFixtureFraming {
    readonly centerX: number;
    readonly centerZ: number;
    /** Longest extent of the spawned vehicles. */
    readonly span: number;
}

/** Places the camera and the framed area for a fixture view. */
export interface LaneChangeFixtureView {
    readonly cameraPosition: readonly [number, number, number];
    /** World translation that centers the framed vehicles beside the panel. */
    readonly offset: readonly [number, number, number];
}

const DEFAULT_CAMERA_POSITION: readonly [number, number, number] = [0, 10, 7];

/** Road ahead of the spawned vehicles that stays in view while a maneuver runs. */
const FRAMING_TRAVEL_DISTANCE: number = 10;

/**
 * Frames the spawned vehicles for the shared map camera, which looks at the
 * origin. The scene is translated instead, so the camera controls stay as is.
 * The vehicles are shifted toward the right, away from the control panel, and
 * the view keeps the road ahead of them in sight. The camera does not follow
 * the vehicles afterwards; use the camera controls or reset the scenario.
 */
export function getLaneChangeFixtureView(
    framing: LaneChangeFixtureFraming | null,
): LaneChangeFixtureView {
    if (framing === null) {
        return { cameraPosition: DEFAULT_CAMERA_POSITION, offset: [0, 0, 0] };
    }

    const height: number = Math.max(
        8,
        4 + framing.span + FRAMING_TRAVEL_DISTANCE,
    );
    const centerX: number = framing.centerX + FRAMING_TRAVEL_DISTANCE / 2;
    return {
        cameraPosition: [0, height, height * 0.7],
        offset: [0.25 * height - centerX, 0, -framing.centerZ],
    };
}

/** Provides the isolated production simulation and road layout for visual inspection. */
export interface LaneChangeFixture {
    readonly network: RoadNetwork;
    readonly graph: LaneGraph;
    readonly layout: RoadRenderLayout;
    readonly markings: RoadMarkingLayout;
    readonly markingSnapshot: LaneChangeMarkingSnapshot;
    readonly route: VehicleRoute;
    readonly simulation: VehicleSimulation;
    readonly preset: LaneChangeTrafficPreset;
    /** Every vehicle spawned by the preset, in spawn order. */
    readonly vehicleIds: readonly string[];
    /** Whether the fixture starts, and restarts, with the simulation paused. */
    readonly startsPaused: boolean;
    /** Frames the spawned vehicles, or null for the default single-vehicle view. */
    readonly framing: LaneChangeFixtureFraming | null;
}

/**
 * Creates a fixture with a reachable destination.
 *
 * Traffic presets other than the single vehicle run on the one-way four-lane
 * road with multi-vehicle lane changes enabled, regardless of the scenario.
 */
export function createLaneChangeFixture(
    requestedScenario: LaneChangeFixtureScenario,
    presetId: LaneChangeTrafficPresetId = SINGLE_VEHICLE_PRESET_ID,
): LaneChangeFixture {
    const preset: LaneChangeTrafficPreset =
        getLaneChangeTrafficPreset(presetId);
    const isTraffic: boolean = preset.id !== SINGLE_VEHICLE_PRESET_ID;
    const scenario: LaneChangeFixtureScenario = isTraffic
        ? 'one-way-four-lane'
        : requestedScenario;
    const curved: boolean = scenario === 'curved';
    const profile: 'four-lane' | 'one-way-four-lane' =
        scenario === 'one-way-four-lane' ? 'one-way-four-lane' : 'four-lane';
    let network: RoadNetwork = connectRoad(
        createRoadNetwork(),
        { x: -10, z: 0 },
        { x: 70, z: 0 },
        profile,
        curved ? { x: 30, z: 5 } : undefined,
    );
    for (const z of [-40, 0, 40]) {
        for (const x of [-10, 70]) {
            if (z === 0 && x === -10) continue;
            network = connectRoad(
                network,
                { x, z },
                { x: x + 80, z },
                'two-lane',
            );
        }
    }
    for (const x of [-10, 70, 150]) {
        for (const z of [-40, 0]) {
            network = connectRoad(
                network,
                { x, z },
                { x, z: z + 40 },
                'two-lane',
            );
        }
    }
    if (preset.marking !== undefined) {
        const updated = applyLongitudinalMarkingEdit(network, {
            segmentId: network.segments[0].id,
            boundary: preset.marking.boundary ?? 'divider:2',
            role: 'lane-divider',
            configuration: { pattern: preset.marking.pattern },
            startDistance: preset.marking.startDistance,
            endDistance: preset.marking.endDistance,
        });
        if (updated === null) throw new Error('Invalid fixture marking.');
        network = updated;
    }
    if (preset.turnOnlyLane !== undefined) {
        const segment = network.segments[0];
        if (segment === undefined) {
            throw new Error('The turn-only fixture requires a road segment.');
        }
        const updated = setCustomLaneMovementConfiguration(network, {
            owner: {
                direction: 'forward',
                laneIndex: preset.turnOnlyLane.laneIndex,
                nodeId: segment.endNodeId,
                segmentId: segment.id,
            },
            allowedMovements: [preset.turnOnlyLane.movement],
        });
        if (updated === null) {
            throw new Error('The turn-only fixture movement is invalid.');
        }
        network = updated;
    }
    const graph: LaneGraph = buildLaneGraph(network);
    const firstSegment: string = network.segments[0].id;
    const lanes: readonly Lane[] = graph.lanes.filter(
        (lane) =>
            lane.segmentId === firstSegment && lane.direction === 'forward',
    );
    const source: Lane | undefined = lanes.find((lane) => lane.index === 0);
    if (source === undefined)
        throw new Error('The fixture requires a source lane.');
    for (const candidate of graph.lanes) {
        if (candidate.segmentId === firstSegment) continue;
        const metrics = createVehiclePathMetrics(candidate.centerline);
        if (metrics === null) continue;
        const destination = {
            laneId: candidate.id,
            distance: metrics.length / 2,
        };
        const origin = findShortestRoute(
            graph,
            { laneId: source.id, distance: 10 },
            destination,
        );
        const continuations: boolean = lanes.every(
            (lane) =>
                findShortestRoute(
                    graph,
                    { laneId: lane.id, distance: 15 },
                    destination,
                ).success,
        );
        if (!origin.success || !continuations) continue;
        const layout = createRoadRenderLayout(network);
        const crosswalks = buildMapCrosswalks(
            network,
            layout,
            graph,
            DEFAULT_ROAD_MARKING_STANDARD,
        );
        const markingSnapshot = createLaneChangeMarkingSnapshot(
            network,
            graph,
            layout,
            crosswalks,
            'US',
        );
        const markings = buildRoadMarkings(layout, {
            crosswalks,
            laneGraph: graph,
            longitudinalOverrides: resolveSectionLongitudinalOverrides(
                network,
                layout,
                DEFAULT_ROAD_MARKING_STANDARD,
            ),
        });
        const simulation = new VehicleSimulation(graph, null, {
            experimentalLaneChangeLayout: layout,
            experimentalLaneChangeMarkings: markingSnapshot,
            ...(isTraffic ? { experimentalMultiVehicleLaneChanges: true } : {}),
            ...(preset.enablesOvertaking
                ? { experimentalOvertaking: true }
                : {}),
            ...(preset.enablesTrafficDistribution
                ? { experimentalTrafficDistribution: true }
                : {}),
            speed: isTraffic ? PRESET_FREE_SPEED : 1.2,
        });
        const fixture: LaneChangeFixture = {
            network,
            graph,
            layout,
            markings,
            markingSnapshot,
            route: origin.route,
            simulation,
            preset,
            vehicleIds: isTraffic
                ? preset.vehicles.map((vehicle) => vehicle.id)
                : [FIXTURE_VEHICLE_ID],
            startsPaused: isTraffic,
            framing: null,
        };
        resetLaneChangeFixture(fixture);
        return {
            ...fixture,
            framing: isTraffic ? frameVehicles(fixture) : null,
        };
    }
    throw new Error('The fixture has no common reachable destination.');
}

/**
 * Requests a geometrically constrained maneuver at the vehicle's current speed.
 *
 * While the fixture is paused the simulation is resumed and paused again within
 * the same synchronous call, so no simulated time passes and the request is
 * evaluated against the frozen traffic situation at the vehicles' real speeds.
 * Acceptance is always decided by `VehicleSimulation`.
 */
export function requestFixtureLaneChange(
    fixture: LaneChangeFixture,
    direction: LaneChangeDirection,
    vehicleId: string = FIXTURE_VEHICLE_ID,
    paused: boolean = false,
):
    | { readonly success: true; readonly durationSeconds: number }
    | { readonly success: false; readonly reason: string } {
    return withFrozenTraffic(fixture, paused, () => {
        const distance: FixtureLaneChangeDistanceResult =
            getFixtureLaneChangeDistance(fixture, direction, vehicleId);
        if (!distance.success) {
            return distance;
        }

        const result = fixture.simulation.requestLaneChange(
            vehicleId,
            direction,
            distance.longitudinalDistance,
        );
        return result.success
            ? { success: true, durationSeconds: distance.durationSeconds }
            : result;
    });
}

/** Reports whether the vehicle can begin a maneuver in this direction. */
export function canRequestFixtureLaneChange(
    fixture: LaneChangeFixture,
    direction: LaneChangeDirection,
    vehicleId: string = FIXTURE_VEHICLE_ID,
    paused: boolean = false,
): boolean {
    return withFrozenTraffic(
        fixture,
        paused,
        () =>
            getFixtureLaneChangeDistance(fixture, direction, vehicleId).success,
    );
}

function withFrozenTraffic<Result>(
    fixture: LaneChangeFixture,
    paused: boolean,
    action: () => Result,
): Result {
    if (!paused) return action();
    fixture.simulation.resume();
    try {
        return action();
    } finally {
        fixture.simulation.pause();
    }
}

function getFixtureLaneChangeDistance(
    fixture: LaneChangeFixture,
    direction: LaneChangeDirection,
    vehicleId: string,
): FixtureLaneChangeDistanceResult {
    const vehicle = fixture.simulation.getVehicle(vehicleId);
    const source = fixture.graph.lanes.find(
        (lane) => lane.id === vehicle?.path?.id,
    );
    const target =
        source === undefined
            ? null
            : findAdjacentLane(fixture.graph, source.id, direction);
    const sourceMetrics =
        source === undefined
            ? null
            : createVehiclePathMetrics(source.centerline);
    if (
        vehicle === null ||
        vehicle.position === null ||
        source === undefined ||
        target === null ||
        sourceMetrics === null
    ) {
        return { success: false, reason: 'no-adjacent-lane' };
    }

    const startDistance: number = distanceToPathPoint(
        source.centerline,
        vehicle.position,
    );
    return calculateLaneChangeDistance({
        availableDistance:
            sourceMetrics.length -
            startDistance -
            vehicle.length -
            vehicle.speed * LANE_CHANGE_SIGNAL_LEAD_SECONDS,
        source,
        startDistance,
        speed: vehicle.speed,
        target,
        vehicleLength: vehicle.length,
        vehicleWidth: vehicle.width,
    });
}

/**
 * Restarts the fixture without changing its road geometry or destination.
 *
 * Every vehicle of the preset is spawned before any maneuver can start.
 * Traffic presets restart paused so the situation can be inspected.
 */
export function resetLaneChangeFixture(fixture: LaneChangeFixture): void {
    fixture.simulation.reset();
    if (fixture.preset.id === SINGLE_VEHICLE_PRESET_ID) {
        if (
            fixture.simulation.spawn(
                FIXTURE_VEHICLE_ID,
                fixture.route,
                0,
                1.2,
                1.2,
            ) === null
        ) {
            throw new Error('The fixture vehicle could not be spawned.');
        }
    } else {
        const destination = fixture.route.destination;
        const lanes: readonly Lane[] = getFixtureLanes(fixture.graph);
        if (destination === undefined) {
            throw new Error('The fixture requires a destination.');
        }
        for (const vehicle of fixture.preset.vehicles) {
            const lane: Lane | undefined = lanes[vehicle.laneIndex];
            const found =
                lane === undefined
                    ? null
                    : findShortestRoute(
                          fixture.graph,
                          { laneId: lane.id, distance: vehicle.distance },
                          destination,
                      );
            if (
                found === null ||
                !found.success ||
                fixture.simulation.spawn(
                    vehicle.id,
                    found.route,
                    0,
                    vehicle.speed,
                    vehicle.desiredSpeed ?? vehicle.speed,
                ) === null
            ) {
                throw new Error(
                    `The preset vehicle ${vehicle.id} could not be spawned.`,
                );
            }
            if (
                vehicle.id === fixture.preset.controlledVehicleId &&
                fixture.preset.mandatoryTurnMovement !== undefined
            ) {
                const intendedRoute: VehicleRoute = createMandatoryTurnRoute(
                    fixture.graph,
                    lanes,
                    fixture.preset.mandatoryTurnMovement,
                );
                if (
                    !fixture.simulation.setExperimentalMandatoryTurnRoute(
                        vehicle.id,
                        intendedRoute,
                    )
                ) {
                    throw new Error(
                        'The mandatory turn route could not be assigned.',
                    );
                }
            }
        }
    }
    if (fixture.startsPaused) fixture.simulation.pause();
}

function createMandatoryTurnRoute(
    graph: LaneGraph,
    lanes: readonly Lane[],
    movement: 'left' | 'right',
): VehicleRoute {
    const intendedLane: Lane | undefined =
        movement === 'left' ? lanes[3] : lanes[0];
    const connection = graph.connections.find(
        (candidate) =>
            candidate.sourceLaneId === intendedLane?.id &&
            candidate.movement === movement &&
            graph.trajectories.some(
                (trajectory) => trajectory.connectionId === candidate.id,
            ),
    );
    const targetLane: Lane | undefined = graph.lanes.find(
        (lane) => lane.id === connection?.targetLaneId,
    );
    const targetMetrics =
        targetLane === undefined
            ? null
            : createVehiclePathMetrics(targetLane.centerline);
    if (
        intendedLane === undefined ||
        connection === undefined ||
        targetLane === undefined ||
        targetMetrics === null
    ) {
        throw new Error(`The fixture has no legal ${movement} turn.`);
    }
    return {
        start: { laneId: intendedLane.id, distance: 18 },
        destination: {
            laneId: targetLane.id,
            distance: targetMetrics.length / 2,
        },
        steps: [
            { kind: 'lane', id: intendedLane.id },
            { kind: 'connection', id: connection.id },
            { kind: 'lane', id: targetLane.id },
        ],
    };
}

/** Lists the forward lanes of the fixture road ordered by lane index. */
function getFixtureLanes(graph: LaneGraph): readonly Lane[] {
    const segmentId: string = graph.lanes[0].segmentId;
    return graph.lanes
        .filter(
            (lane) =>
                lane.segmentId === segmentId && lane.direction === 'forward',
        )
        .sort((first, second) => first.index - second.index);
}

function frameVehicles(fixture: LaneChangeFixture): LaneChangeFixtureFraming {
    const vehicles: readonly Vehicle[] = fixture.simulation.getVehicles();
    const positions = vehicles.flatMap((vehicle) =>
        vehicle.position === null ? [] : [vehicle.position],
    );
    const xs: readonly number[] = positions.map((position) => position.x);
    const zs: readonly number[] = positions.map((position) => position.z);
    return {
        centerX: (Math.min(...xs) + Math.max(...xs)) / 2,
        centerZ: (Math.min(...zs) + Math.max(...zs)) / 2,
        span: Math.max(
            Math.max(...xs) - Math.min(...xs),
            Math.max(...zs) - Math.min(...zs),
        ),
    };
}
