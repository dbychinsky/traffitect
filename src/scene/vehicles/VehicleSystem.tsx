import { useFrame } from '@react-three/fiber';
import {
    useEffect,
    useMemo,
    useRef,
    type MutableRefObject,
    type ReactElement,
} from 'react';
import type { Group } from 'three';
import { sceneColors } from '#/shared/theme/colors';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import type { CalculatedRoute } from '#/traffic/routing/model';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    useVehicleDemoStore,
    type VehicleDemoCommand,
    type VehicleFleetSize,
} from '#/state/vehicleDemoStore';
import { useVehicleRoutingStore } from '#/state/vehicleRoutingStore';

const MAX_DEMO_VEHICLE_COUNT: number = 10;
const MAX_RENDER_FRAME_DELTA_SECONDS: number = 0.05;
const DEMO_VEHICLE_SPAWN_SPACING: number = 1.45;
const DEMO_VEHICLE_SPAWN_VARIATION: number = 0.12;
const VEHICLE_ELEVATION: number = 0.16;
const VEHICLE_SLOT_INDICES: readonly number[] = Array.from(
    { length: MAX_DEMO_VEHICLE_COUNT },
    (_, index) => index,
);

/** Runs and renders the routed vehicle fleet without React frame state. */
export function VehicleSystem(): ReactElement {
    const network = useRoadEditorStore((state) => state.network);
    const command = useVehicleDemoStore((state) => state.command);
    const destination = useVehicleRoutingStore((state) => state.destination);
    const start = useVehicleRoutingStore((state) => state.start);
    const simulationRef = useRef<VehicleSimulation | null>(null);
    const vehicleGroupsRef = useRef<Array<Group | null>>([]);
    const previousNetworkRef = useRef(network);
    const laneGraph: LaneGraph = useMemo(
        () => buildLaneGraph(network),
        [network],
    );
    const laneGraphRef = useRef(laneGraph);

    useEffect(() => {
        laneGraphRef.current = laneGraph;
    }, [laneGraph]);

    useEffect(() => {
        if (start === null || destination === null) {
            return;
        }

        simulationRef.current?.reset();
        simulationRef.current = null;
        useVehicleDemoStore.getState().setLeaderStopped(false);
        useVehicleDemoStore.getState().setStatus('idle');
        calculateRoute(laneGraphRef.current);
    }, [destination, start]);

    useEffect(() => {
        if (previousNetworkRef.current !== network) {
            simulationRef.current?.reset();
            previousNetworkRef.current = network;
            useVehicleDemoStore.getState().setLeaderStopped(false);
            useVehicleDemoStore.getState().setStatus('idle');
            useVehicleRoutingStore.getState().invalidateRoute();
        }
    }, [network]);

    useEffect(() => {
        if (command.type === 'none') {
            return;
        }

        applyVehicleCommand(command.type, laneGraphRef.current, simulationRef);
    }, [command]);

    useFrame((_, delta) => {
        const simulation: VehicleSimulation | null = simulationRef.current;

        if (simulation === null) {
            updateVehicleMeshes(vehicleGroupsRef.current, []);
            return;
        }

        simulation.advance(Math.min(delta, MAX_RENDER_FRAME_DELTA_SECONDS));
        updateVehicleMeshes(
            vehicleGroupsRef.current,
            simulation.getInterpolatedVehicles(),
        );
        updateCompletedStatus(simulation);
    });

    return (
        <group>
            {VEHICLE_SLOT_INDICES.map((slotIndex) => (
                <group
                    key={slotIndex}
                    ref={(group) =>
                        assignVehicleGroup(vehicleGroupsRef, slotIndex, group)
                    }
                    visible={false}
                >
                    <mesh position={[0, 0, 0]} raycast={ignoreRaycast}>
                        <boxGeometry args={[0.48, 0.18, 0.28]} />
                        <meshStandardMaterial
                            color={sceneColors.vehicleBody}
                            roughness={0.65}
                        />
                    </mesh>
                    <mesh position={[0.16, 0.04, 0]} raycast={ignoreRaycast}>
                        <boxGeometry args={[0.12, 0.1, 0.2]} />
                        <meshStandardMaterial
                            color={sceneColors.vehicleFront}
                            roughness={0.5}
                        />
                    </mesh>
                </group>
            ))}
        </group>
    );
}

function applyVehicleCommand(
    command: VehicleDemoCommand,
    graph: LaneGraph,
    simulationRef: MutableRefObject<VehicleSimulation | null>,
): void {
    switch (command) {
        case 'spawn':
            spawnVehicle(graph, simulationRef);
            return;
        case 'pause':
            simulationRef.current?.pause();
            useVehicleDemoStore.getState().setStatus('paused');
            return;
        case 'resume':
            simulationRef.current?.resume();
            useVehicleDemoStore.getState().setStatus('running');
            useVehicleRoutingStore.getState().setStatus('running');
            return;
        case 'stop-leader':
            if (
                simulationRef.current !== null &&
                simulationRef.current.stopLeadingVehicle() !== null
            ) {
                useVehicleDemoStore.getState().setLeaderStopped(true);
            }
            return;
        case 'resume-leader':
            if (
                simulationRef.current !== null &&
                simulationRef.current.resumeLeadingVehicle() !== null
            ) {
                useVehicleDemoStore.getState().setLeaderStopped(false);
            }
            return;
        case 'reset':
            simulationRef.current?.reset();
            useVehicleDemoStore.getState().setLeaderStopped(false);
            useVehicleDemoStore.getState().setStatus('idle');
            useVehicleRoutingStore
                .getState()
                .setStatus(
                    useVehicleRoutingStore.getState().route === null
                        ? 'idle'
                        : 'ready',
                );
            return;
        case 'none':
            return;
    }
}

function spawnVehicle(
    graph: LaneGraph,
    simulationRef: MutableRefObject<VehicleSimulation | null>,
): void {
    const route = useVehicleRoutingStore.getState().route;

    if (route === null) {
        simulationRef.current = null;
        useVehicleDemoStore.getState().setLeaderStopped(false);
        useVehicleDemoStore.getState().setStatus('unavailable');
        useVehicleRoutingStore.getState().setStatus('unavailable');
        return;
    }

    const simulation = new VehicleSimulation(graph, route);
    const fleetSize: VehicleFleetSize =
        useVehicleDemoStore.getState().fleetSize;
    const spawnResult: VehicleFleetSpawnResult = spawnVehicleFleet(
        simulation,
        route,
        fleetSize,
    );
    simulationRef.current = simulation;
    useVehicleDemoStore.getState().setLeaderStopped(false);
    useVehicleDemoStore
        .getState()
        .setStatus(
            spawnResult.vehicles.length === 0
                ? 'unavailable'
                : spawnResult.blockedCount > 0
                  ? 'spawn-blocked'
                  : 'running',
        );
    useVehicleRoutingStore
        .getState()
        .setStatus(
            spawnResult.vehicles.length === 0 ? 'unavailable' : 'running',
        );
}

interface VehicleFleetSpawnResult {
    readonly blockedCount: number;
    readonly vehicles: readonly Vehicle[];
}

function spawnVehicleFleet(
    simulation: VehicleSimulation,
    route: CalculatedRoute,
    fleetSize: VehicleFleetSize,
): VehicleFleetSpawnResult {
    const vehicles: Vehicle[] = [];
    let blockedCount: number = 0;

    for (let index: number = 0; index < fleetSize; index += 1) {
        const vehicle: Vehicle | null = simulation.spawn(
            `demo-vehicle-${index + 1}`,
            route,
            getDemoVehicleSpawnDistance(index),
        );

        if (vehicle !== null) {
            vehicles.push(vehicle);
        } else {
            blockedCount += 1;
        }
    }

    return { blockedCount, vehicles: Object.freeze(vehicles) };
}

function getDemoVehicleSpawnDistance(index: number): number {
    return (
        index * DEMO_VEHICLE_SPAWN_SPACING +
        (index % 3) * DEMO_VEHICLE_SPAWN_VARIATION
    );
}

function calculateRoute(graph: LaneGraph): void {
    const routing = useVehicleRoutingStore.getState();

    if (routing.start === null || routing.destination === null) {
        routing.setRoute(null);
        return;
    }

    const result = findShortestRoute(graph, routing.start, routing.destination);

    routing.setRoute(result.success ? result.route : null);
}

function updateVehicleMeshes(
    groups: readonly (Group | null)[],
    vehicles: readonly Vehicle[],
): void {
    for (let index: number = 0; index < groups.length; index += 1) {
        const group: Group | null = groups[index];

        if (group === null) {
            continue;
        }

        updateVehicleMesh(group, vehicles[index] ?? null);
    }
}

function updateVehicleMesh(group: Group, vehicle: Vehicle | null): void {
    if (
        vehicle === null ||
        vehicle.position === null ||
        vehicle.movementState === 'unavailable'
    ) {
        group.visible = false;
        return;
    }

    group.visible = true;
    group.position.set(
        vehicle.position.x,
        VEHICLE_ELEVATION,
        vehicle.position.z,
    );
    group.rotation.y = -vehicle.headingRadians;
}

function updateCompletedStatus(simulation: VehicleSimulation): void {
    if (
        simulation.getVehicles().length === 0 &&
        simulation.getCompletedVehicleCount() > 0 &&
        useVehicleDemoStore.getState().status !== 'completed'
    ) {
        useVehicleDemoStore.getState().setStatus('completed');
        useVehicleRoutingStore.getState().setStatus('idle');
    }
}

function assignVehicleGroup(
    groupsRef: MutableRefObject<Array<Group | null>>,
    index: number,
    group: Group | null,
): void {
    groupsRef.current[index] = group;
}

function ignoreRaycast(): void {}
