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
import { createDemoVehicleRoute } from '#/traffic/vehicles/demoRoute';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    useVehicleDemoStore,
    type VehicleDemoCommand,
} from '#/state/vehicleDemoStore';

const DEMO_VEHICLE_ID: string = 'demo-vehicle';
const VEHICLE_ELEVATION: number = 0.16;

/** Runs and renders the single development vehicle without React frame state. */
export function VehicleSystem(): ReactElement {
    const network = useRoadEditorStore((state) => state.network);
    const command = useVehicleDemoStore((state) => state.command);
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
        if (previousNetworkRef.current !== network) {
            simulationRef.current?.reset();
            previousNetworkRef.current = network;
            useVehicleDemoStore.getState().setStatus('idle');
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

        simulation.advance(delta);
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
            return;
        case 'reset':
            simulationRef.current?.reset();
            useVehicleDemoStore.getState().setStatus('idle');
            return;
        case 'none':
            return;
    }
}

function spawnVehicle(
    graph: LaneGraph,
    simulationRef: MutableRefObject<VehicleSimulation | null>,
): void {
    const route = createDemoVehicleRoute(graph);

    if (route === null) {
        simulationRef.current = null;
        useVehicleDemoStore.getState().setStatus('unavailable');
        return;
    }

    const simulation = new VehicleSimulation(graph, route);
    const vehicle = simulation.spawn(DEMO_VEHICLE_ID);
    simulationRef.current = simulation;
    useVehicleDemoStore
        .getState()
        .setStatus(vehicle === null ? 'unavailable' : 'running');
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
    }
}

function ignoreRaycast(): void {}
