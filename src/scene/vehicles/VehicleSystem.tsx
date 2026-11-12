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
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    useVehicleDemoStore,
    type VehicleDemoCommand,
} from '#/state/vehicleDemoStore';
import { useVehicleRoutingStore } from '#/state/vehicleRoutingStore';

const DEMO_VEHICLE_ID: string = 'demo-vehicle';
const MAX_RENDER_FRAME_DELTA_SECONDS: number = 0.05;
const VEHICLE_ELEVATION: number = 0.16;

/** Runs and renders the single routed vehicle without React frame state. */
export function VehicleSystem(): ReactElement {
    const network = useRoadEditorStore((state) => state.network);
    const command = useVehicleDemoStore((state) => state.command);
    const destination = useVehicleRoutingStore((state) => state.destination);
    const start = useVehicleRoutingStore((state) => state.start);
    const simulationRef = useRef<VehicleSimulation | null>(null);
    const vehicleGroupRef = useRef<Group>(null);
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
        useVehicleDemoStore.getState().setStatus('idle');
        calculateRoute(laneGraphRef.current);
    }, [destination, start]);

    useEffect(() => {
        if (previousNetworkRef.current !== network) {
            simulationRef.current?.reset();
            previousNetworkRef.current = network;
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
        const group: Group | null = vehicleGroupRef.current;

        if (simulation === null || group === null) {
            return;
        }

        simulation.advance(Math.min(delta, MAX_RENDER_FRAME_DELTA_SECONDS));
        updateVehicleMesh(group, simulation.getInterpolatedVehicle());
        updateCompletedStatus(simulation.getVehicle());
    });

    return (
        <group ref={vehicleGroupRef} visible={false}>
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
        case 'reset':
            simulationRef.current?.reset();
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
        useVehicleDemoStore.getState().setStatus('unavailable');
        useVehicleRoutingStore.getState().setStatus('unavailable');
        return;
    }

    const simulation = new VehicleSimulation(graph, route);
    const vehicle = simulation.spawn(DEMO_VEHICLE_ID);
    simulationRef.current = simulation;
    useVehicleDemoStore
        .getState()
        .setStatus(vehicle === null ? 'unavailable' : 'running');
    useVehicleRoutingStore
        .getState()
        .setStatus(vehicle === null ? 'unavailable' : 'running');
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

function updateCompletedStatus(vehicle: Vehicle | null): void {
    if (
        vehicle?.movementState === 'completed' &&
        useVehicleDemoStore.getState().status !== 'completed'
    ) {
        useVehicleDemoStore.getState().setStatus('completed');
        useVehicleRoutingStore.getState().setStatus('idle');
    }
}

function ignoreRaycast(): void {}
