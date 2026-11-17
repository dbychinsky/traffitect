import { addAfterEffect, addEffect, useFrame } from '@react-three/fiber';
import {
    useEffect,
    useMemo,
    useRef,
    type MutableRefObject,
    type ReactElement,
} from 'react';
import type { Group } from 'three';
import { sceneColors } from '#/shared/theme/colors';
import {
    vehiclePerformanceMetrics,
    type VehiclePerformanceControls,
} from '#/performance/vehiclePerformanceMetrics';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import {
    TRAFFIC_INTENSITY_INTERVAL_SECONDS,
    useVehicleDemoStore,
    type VehicleDemoCommand,
    type TrafficIntensity,
} from '#/state/vehicleDemoStore';
import {
    useVehicleRoutingStore,
    type RouteSlotId,
    type VehicleRouteSlot,
    type VehicleRoutingStatus,
} from '#/state/vehicleRoutingStore';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import {
    DEFAULT_VEHICLE_LENGTH,
    DEFAULT_VEHICLE_WIDTH,
    type Vehicle,
} from '#/traffic/vehicles/vehicleModel';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import {
    areVehicleRoutesValid,
    createVehicleRouteSnapshot,
    MAX_ROUTE_VEHICLE_COUNT,
    spawnVehicleRoutes,
    type VehicleRouteSpawnRequest,
} from '#/traffic/vehicles/vehicleSpawning';

const MAX_RENDER_FRAME_DELTA_SECONDS: number = 0.05;
const VEHICLE_ELEVATION: number = 0.16;
const ROUTE_SLOT_IDS: readonly RouteSlotId[] = ['a', 'b'];
const VEHICLE_SLOT_INDICES: readonly number[] = Array.from(
    { length: MAX_ROUTE_VEHICLE_COUNT * ROUTE_SLOT_IDS.length },
    (_, index) => index,
);

/** Runs and renders the routed vehicle fleet without React frame state. */
export function VehicleSystem(): ReactElement {
    const network = useRoadEditorStore((state) => state.network);
    const command = useVehicleDemoStore((state) => state.command);
    const trafficIntensity = useVehicleDemoStore(
        (state) => state.trafficIntensity,
    );
    const routeSlots = useVehicleRoutingStore((state) => state.slots);
    const simulationRef = useRef<VehicleSimulation | null>(null);
    const vehicleGroupsRef = useRef<Array<Group | null>>([]);
    const rendererInfoRef = useRef<
        VehiclePerformanceRendererState['gl']['info']['render'] | null
    >(null);
    const previousNetworkRef = useRef(network);
    const spawnBatchIdRef = useRef(0);
    const automaticTrafficGeneratorRef =
        useRef<AutomaticTrafficGenerator | null>(null);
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
            automaticTrafficGeneratorRef.current =
                createAutomaticTrafficGenerator(laneGraph);
            previousNetworkRef.current = network;
            useVehicleDemoStore.getState().setLeaderStopped(false);
            useVehicleDemoStore.getState().setActiveVehicleCount(0);
            useVehicleDemoStore
                .getState()
                .setStatus(
                    useVehicleDemoStore.getState().automaticTrafficEnabled
                        ? 'running'
                        : 'idle',
                );
            useVehicleRoutingStore.getState().invalidateRoute();
        }
    }, [laneGraph, network]);

    useEffect(() => {
        automaticTrafficGeneratorRef.current?.setSpawnIntervalSeconds(
            getAutomaticTrafficIntervalSeconds(trafficIntensity),
        );
    }, [trafficIntensity]);

    useEffect(() => {
        if (!import.meta.env.DEV) {
            return;
        }

        const controls: VehiclePerformanceControls = {
            reset: () => vehiclePerformanceMetrics.reset(),
            snapshot: () => vehiclePerformanceMetrics.snapshot(),
            start: () => vehiclePerformanceMetrics.start(),
            stop: () => vehiclePerformanceMetrics.stop(),
        };
        const removeRenderLoopStart = addEffect(() => {
            vehiclePerformanceMetrics.beginRenderLoop(performance.now());
        });
        const removeRenderLoopEnd = addAfterEffect(() => {
            const rendererInfo = rendererInfoRef.current;

            if (rendererInfo === null) {
                return;
            }

            vehiclePerformanceMetrics.completeRenderLoop(
                performance.now(),
                rendererInfo.calls,
                rendererInfo.triangles,
            );
        });
        window.__traffitectPerformance = controls;

        return () => {
            removeRenderLoopStart();
            removeRenderLoopEnd();
            if (window.__traffitectPerformance === controls) {
                delete window.__traffitectPerformance;
            }
            vehiclePerformanceMetrics.reset();
        };
    }, []);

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
            automaticTrafficGeneratorRef,
        );
    }, [command]);

    useFrame((state, delta) => {
        rendererInfoRef.current = state.gl.info.render;
        const isMeasuring: boolean = vehiclePerformanceMetrics.isEnabled();
        const vehicleSystemStartMilliseconds: number = isMeasuring
            ? performance.now()
            : 0;
        const simulation: VehicleSimulation | null = simulationRef.current;
        let simulationMilliseconds: number = 0;
        let generatorMilliseconds: number = 0;
        let activeVehicleCount: number = 0;
        let completedVehicleCount: number = 0;

        if (simulation === null) {
            const meshStartMilliseconds: number = isMeasuring
                ? performance.now()
                : 0;
            updateVehicleMeshes(vehicleGroupsRef.current, []);
            const emptyMeshMilliseconds: number = isMeasuring
                ? performance.now() - meshStartMilliseconds
                : 0;
            recordVehicleSystemPerformanceFrame(
                isMeasuring,
                vehicleSystemStartMilliseconds,
                simulationMilliseconds,
                generatorMilliseconds,
                emptyMeshMilliseconds,
                activeVehicleCount,
                completedVehicleCount,
            );
            return;
        }

        const simulationStartMilliseconds: number = isMeasuring
            ? performance.now()
            : 0;
        simulation.advance(Math.min(delta, MAX_RENDER_FRAME_DELTA_SECONDS));
        simulationMilliseconds = isMeasuring
            ? performance.now() - simulationStartMilliseconds
            : 0;
        const generatorStartMilliseconds: number = isMeasuring
            ? performance.now()
            : 0;
        advanceAutomaticTraffic(
            Math.min(delta, MAX_RENDER_FRAME_DELTA_SECONDS),
            simulation,
            automaticTrafficGeneratorRef,
            laneGraphRef.current,
        );
        generatorMilliseconds = isMeasuring
            ? performance.now() - generatorStartMilliseconds
            : 0;
        const meshStartMilliseconds: number = isMeasuring
            ? performance.now()
            : 0;
        updateVehicleMeshes(
            vehicleGroupsRef.current,
            simulation.getInterpolatedVehicles(),
        );
        const meshMilliseconds: number = isMeasuring
            ? performance.now() - meshStartMilliseconds
            : 0;
        updateCompletedStatus(simulation);
        activeVehicleCount = syncActiveVehicleCount(simulation);
        completedVehicleCount = simulation.getCompletedVehicleCount();
        recordVehicleSystemPerformanceFrame(
            isMeasuring,
            vehicleSystemStartMilliseconds,
            simulationMilliseconds,
            generatorMilliseconds,
            meshMilliseconds,
            activeVehicleCount,
            completedVehicleCount,
        );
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
                        <boxGeometry
                            args={[
                                DEFAULT_VEHICLE_LENGTH,
                                0.18,
                                DEFAULT_VEHICLE_WIDTH,
                            ]}
                        />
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
    automaticTrafficGeneratorRef: MutableRefObject<AutomaticTrafficGenerator | null>,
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
            automaticTrafficGeneratorRef.current?.reset();
            useVehicleDemoStore.getState().setLeaderStopped(false);
            useVehicleDemoStore.getState().setActiveVehicleCount(0);
            useVehicleDemoStore
                .getState()
                .setStatus(
                    useVehicleDemoStore.getState().automaticTrafficEnabled
                        ? 'running'
                        : 'idle',
                );
            setConfiguredRouteStatuses('ready');
            return;
        case 'start-automatic':
            simulationRef.current ??= new VehicleSimulation(graph);
            automaticTrafficGeneratorRef.current ??=
                createAutomaticTrafficGenerator(graph);
            automaticTrafficGeneratorRef.current.setSpawnIntervalSeconds(
                getAutomaticTrafficIntervalSeconds(
                    useVehicleDemoStore.getState().trafficIntensity,
                ),
            );
            useVehicleDemoStore.getState().setAutomaticTrafficEnabled(true);
            useVehicleDemoStore.getState().setStatus('running');
            return;
        case 'stop-automatic':
            useVehicleDemoStore.getState().setAutomaticTrafficEnabled(false);
            if (useVehicleDemoStore.getState().status !== 'paused') {
                useVehicleDemoStore
                    .getState()
                    .setStatus(
                        simulationRef.current?.getVehicles().length === 0
                            ? 'idle'
                            : 'running',
                    );
            }
            return;
        case 'none':
            return;
    }
}

function createAutomaticTrafficGenerator(
    graph: LaneGraph,
): AutomaticTrafficGenerator {
    return new AutomaticTrafficGenerator(graph, {
        spawnIntervalSeconds: getAutomaticTrafficIntervalSeconds(
            useVehicleDemoStore.getState().trafficIntensity,
        ),
    });
}

function getAutomaticTrafficIntervalSeconds(
    intensity: TrafficIntensity,
): number {
    return TRAFFIC_INTENSITY_INTERVAL_SECONDS[intensity];
}

function advanceAutomaticTraffic(
    elapsedSeconds: number,
    simulation: VehicleSimulation,
    generatorRef: MutableRefObject<AutomaticTrafficGenerator | null>,
    graph: LaneGraph,
): void {
    const demoState = useVehicleDemoStore.getState();

    if (!demoState.automaticTrafficEnabled || demoState.status === 'paused') {
        return;
    }

    generatorRef.current ??= createAutomaticTrafficGenerator(graph);
    generatorRef.current.advance(elapsedSeconds, simulation);
}

interface VehiclePerformanceRendererState {
    readonly gl: {
        readonly info: {
            readonly render: {
                readonly calls: number;
                readonly triangles: number;
            };
        };
    };
}

function recordVehicleSystemPerformanceFrame(
    isMeasuring: boolean,
    vehicleSystemStartMilliseconds: number,
    simulationMilliseconds: number,
    generatorMilliseconds: number,
    meshMilliseconds: number,
    activeVehicleCount: number,
    completedVehicleCount: number,
): void {
    if (!isMeasuring) {
        return;
    }

    const vehicleSystemEndMilliseconds: number = performance.now();

    vehiclePerformanceMetrics.recordVehicleSystem(
        vehicleSystemEndMilliseconds,
        vehicleSystemEndMilliseconds - vehicleSystemStartMilliseconds,
        simulationMilliseconds,
        generatorMilliseconds,
        meshMilliseconds,
        activeVehicleCount,
        completedVehicleCount,
    );
}

function syncActiveVehicleCount(simulation: VehicleSimulation): number {
    const activeVehicleCount: number = simulation.getVehicles().length;
    const demoState = useVehicleDemoStore.getState();

    if (demoState.activeVehicleCount !== activeVehicleCount) {
        demoState.setActiveVehicleCount(activeVehicleCount);
    }

    return activeVehicleCount;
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
    if (useVehicleDemoStore.getState().automaticTrafficEnabled) {
        return;
    }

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
