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
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    useVehicleDemoStore,
    type VehicleDemoCommand,
} from '#/state/vehicleDemoStore';
import {
    useVehicleRoutingStore,
    type RouteSlotId,
    type VehicleRouteSlot,
    type VehicleRoutingStatus,
} from '#/state/vehicleRoutingStore';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import {
    areVehicleRoutesValid,
    createVehicleRouteSnapshot,
    MAX_DEMO_VEHICLE_COUNT,
    spawnVehicleRoutes,
    type VehicleRouteSpawnRequest,
} from '#/traffic/vehicles/vehicleSpawning';

const MAX_RENDER_FRAME_DELTA_SECONDS: number = 0.05;
const VEHICLE_ELEVATION: number = 0.16;
const ROUTE_SLOT_IDS: readonly RouteSlotId[] = ['a', 'b'];
const VEHICLE_SLOT_INDICES: readonly number[] = Array.from(
    { length: MAX_DEMO_VEHICLE_COUNT },
    (_, index) => index,
);

/** Runs and renders the routed vehicle fleet without React frame state. */
export function VehicleSystem(): ReactElement {
    const network = useRoadEditorStore((state) => state.network);
    const command = useVehicleDemoStore((state) => state.command);
    const routeSlots = useVehicleRoutingStore((state) => state.slots);
    const simulationRef = useRef<VehicleSimulation | null>(null);
    const vehicleGroupsRef = useRef<Array<Group | null>>([]);
    const previousNetworkRef = useRef(network);
    const spawnBatchIdRef = useRef(0);
    const laneGraph: LaneGraph = useMemo(
        () => buildLaneGraph(network),
        [network],
    );
    const laneGraphRef = useRef(laneGraph);

    useEffect(() => {
        laneGraphRef.current = laneGraph;
    }, [laneGraph]);

    useEffect(() => {
        for (const slotId of ROUTE_SLOT_IDS) {
            calculateRouteForSlot(slotId, laneGraphRef.current);
        }
    }, [
        laneGraph,
        routeSlots.a.destination,
        routeSlots.a.start,
        routeSlots.b.destination,
        routeSlots.b.start,
    ]);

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

        applyVehicleCommand(
            command.type,
            command.routeSlots,
            laneGraphRef.current,
            simulationRef,
            spawnBatchIdRef,
        );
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
    routeSlots: readonly RouteSlotId[],
    graph: LaneGraph,
    simulationRef: MutableRefObject<VehicleSimulation | null>,
    spawnBatchIdRef: MutableRefObject<number>,
): void {
    switch (command) {
        case 'spawn':
            spawnVehicleRoutesForSlots(
                routeSlots,
                graph,
                simulationRef,
                spawnBatchIdRef,
            );
            return;
        case 'pause':
            simulationRef.current?.pause();
            useVehicleDemoStore.getState().setStatus('paused');
            return;
        case 'resume':
            simulationRef.current?.resume();
            useVehicleDemoStore.getState().setStatus('running');
            setConfiguredRouteStatuses('running');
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
            setConfiguredRouteStatuses('ready');
            return;
        case 'none':
            return;
    }
}

function spawnVehicleRoutesForSlots(
    routeSlots: readonly RouteSlotId[],
    graph: LaneGraph,
    simulationRef: MutableRefObject<VehicleSimulation | null>,
    spawnBatchIdRef: MutableRefObject<number>,
): void {
    const routingState = useVehicleRoutingStore.getState();
    const demoState = useVehicleDemoStore.getState();
    if (
        routeSlots.length === 0 ||
        routeSlots.some((slotId) => routingState.slots[slotId].route === null)
    ) {
        setRouteSlotStatuses(routeSlots, 'unavailable');
        demoState.setStatus('unavailable');
        return;
    }

    const requests: VehicleRouteSpawnRequest[] = [];

    for (const slotId of routeSlots) {
        const slot: VehicleRouteSlot = routingState.slots[slotId];
        const route = slot.route;

        if (route === null) {
            setRouteSlotStatuses(routeSlots, 'unavailable');
            demoState.setStatus('unavailable');
            return;
        }

        requests.push({
            count: demoState.routeCounts[slotId],
            route: createVehicleRouteSnapshot(route),
            slot: slotId,
        });
    }

    if (!areVehicleRoutesValid(graph, requests)) {
        setRouteSlotStatuses(routeSlots, 'unavailable');
        demoState.setStatus('unavailable');
        return;
    }

    const simulation: VehicleSimulation =
        simulationRef.current ?? new VehicleSimulation(graph);
    const spawnResult = spawnVehicleRoutes(
        simulation,
        requests,
        spawnBatchIdRef.current,
        MAX_DEMO_VEHICLE_COUNT,
    );
    spawnBatchIdRef.current += 1;
    simulationRef.current = simulation;
    demoState.setLeaderStopped(false);
    demoState.setStatus(
        spawnResult.vehicles.length === 0
            ? 'spawn-blocked'
            : spawnResult.blockedCount > 0
              ? 'spawn-blocked'
              : 'running',
    );
    setRouteSlotStatuses(
        routeSlots,
        spawnResult.vehicles.length === 0 ? 'ready' : 'running',
    );
}

function calculateRouteForSlot(slotId: RouteSlotId, graph: LaneGraph): void {
    const routing = useVehicleRoutingStore.getState();
    const slot: VehicleRouteSlot = routing.slots[slotId];

    if (slot.start === null || slot.destination === null) {
        routing.setRouteForSlot(slotId, null);
        routing.setStatusForSlot(slotId, 'idle');
        return;
    }

    const result = findShortestRoute(graph, slot.start, slot.destination);

    routing.setRouteForSlot(slotId, result.success ? result.route : null);
}

function setRouteSlotStatuses(
    routeSlots: readonly RouteSlotId[],
    status: VehicleRoutingStatus,
): void {
    const routing = useVehicleRoutingStore.getState();

    for (const slotId of routeSlots) {
        routing.setStatusForSlot(slotId, status);
    }
}

function setConfiguredRouteStatuses(status: VehicleRoutingStatus): void {
    const routing = useVehicleRoutingStore.getState();

    for (const slotId of ROUTE_SLOT_IDS) {
        if (routing.slots[slotId].route !== null) {
            routing.setStatusForSlot(slotId, status);
        }
    }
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
        setConfiguredRouteStatuses('ready');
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
