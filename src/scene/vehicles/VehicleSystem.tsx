import { addAfterEffect, addEffect, useFrame } from '@react-three/fiber';
import {
    SIGNALS_OFF,
    type VehicleSignalState,
} from '#/traffic/vehicles/signals/vehicleSignals';
import {
    useEffect,
    useMemo,
    useRef,
    type MutableRefObject,
    type ReactElement,
    type RefObject,
} from 'react';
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
    type VehicleDemoState,
    type VehicleDemoCommandRequest,
} from '#/state/vehicleDemoStore';
import {
    useVehicleRoutingStore,
    type RouteSlotId,
    type VehicleRouteSlot,
    type VehicleRoutingStatus,
    type VehicleRoutingState,
} from '#/state/vehicleRoutingStore';
import { buildLaneGraph, type LaneGraph } from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import {
    VehicleSimulation,
    type VehicleSimulationOptions,
} from '#/traffic/vehicles/vehicleSimulation';
import {
    hasValidVehicleRoutes,
    createVehicleRouteSnapshot,
    MAX_ROUTE_VEHICLE_COUNT,
    spawnVehicleRoutes,
    type VehicleRouteSpawnRequest,
    type VehicleBatchSpawnResult,
} from '#/traffic/vehicles/vehicleSpawning';
import {
    createVehicleModelPool,
    hideVehicleModel,
    setVehicleModelSignals,
    setVehicleModelType,
    type VehicleModelPool,
    type VehicleModelSlot,
} from '#/scene/vehicles/models/vehicleModelFactory';
import type { RoadNetwork } from '#/roads/network';
import { getTrafficSigns } from '#/roads/trafficSigns';
import { resolveRegionPreset } from '#/config/regions/regionConfig';
import {
    getRoadMarkingStandard,
    type RoadMarkingStandard,
} from '#/roads/markings/roadMarkingStandards';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import {
    getTrafficControlMarkingOverrides,
    hasLaneMovementConfigurationChanged,
} from '#/roads/markings/roadMarkingConfiguration';
import {
    buildMapCrosswalks,
    createCrossingStops,
} from '#/scene/roads/mapCrosswalks';
import {
    hasTrafficSignalControllersChangedWithoutGeometry,
    hasTrafficSignsChangedWithoutGeometry,
    hasOnlyNonSignalMarkingChanges,
} from '#/scene/vehicles/networkSimulationChanges';
import { getEffectiveTrafficSignalControllers } from '#/traffic/signals/trafficSignalProgram';
import {
    clearTrafficSignalPresentation,
    publishTrafficSignalPresentation,
} from '#/traffic/signals/trafficSignalPresentation';
import type { CalculatedRoute, RoutingResult } from '#/traffic/routing/model';

const MAX_RENDER_FRAME_DELTA_SECONDS: number = 0.05;
const EMPTY_TRAFFIC_SIGNAL_NODE_IDS: readonly string[] = Object.freeze([]);
const VEHICLE_ELEVATION: number = 0.16;
const ROUTE_SLOT_IDS: readonly RouteSlotId[] = ['a', 'b'];
const VEHICLE_SLOT_INDICES: readonly number[] = Array.from(
    { length: MAX_ROUTE_VEHICLE_COUNT * ROUTE_SLOT_IDS.length },
    (_, index) => index,
);

/**
 * Runs and renders the routed vehicle fleet without React frame state.
 */
export function VehicleSystem(): ReactElement {
    const network: RoadNetwork = useRoadEditorStore((state) => state.network);
    const command: VehicleDemoCommandRequest = useVehicleDemoStore(
        (state) => state.command,
    );
    const trafficIntensity: TrafficIntensity = useVehicleDemoStore(
        (state) => state.trafficIntensity,
    );
    const routeSlots: Readonly<Record<RouteSlotId, VehicleRouteSlot>> =
        useVehicleRoutingStore((state) => state.slots);
    const simulationRef: RefObject<VehicleSimulation | null> =
        useRef<VehicleSimulation | null>(null);
    const vehicleModelPool: VehicleModelPool = useMemo(
        () => createVehicleModelPool(VEHICLE_SLOT_INDICES.length),
        [],
    );
    const rendererInfoRef: RefObject<{
        readonly calls: number;
        readonly triangles: number;
    } | null> = useRef<
        VehiclePerformanceRendererState['gl']['info']['render'] | null
    >(null);
    const previousNetworkRef: RefObject<RoadNetwork> = useRef(network);
    const spawnBatchIdRef: RefObject<number> = useRef(0);
    const automaticTrafficGeneratorRef: RefObject<AutomaticTrafficGenerator | null> =
        useRef<AutomaticTrafficGenerator | null>(null);
    const presentedSignalNodeIdsRef: RefObject<Set<string>> = useRef<
        Set<string>
    >(new Set());
    const previousSignalNodeIdsRef: RefObject<readonly string[]> = useRef<
        readonly string[]
    >(EMPTY_TRAFFIC_SIGNAL_NODE_IDS);
    const laneGraph: LaneGraph = useMemo(
        () => buildLaneGraph(network),
        [network],
    );
    const laneGraphRef: RefObject<LaneGraph> = useRef(laneGraph);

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
        if (
            simulationRef.current !== null &&
            hasOnlyNonSignalMarkingChanges(
                previousNetworkRef.current,
                network,
            ) &&
            !hasLaneMovementConfigurationChanged(
                previousNetworkRef.current,
                network,
            )
        ) {
            // A marking edit only moves stop positions. Running vehicles keep
            // going on the unchanged lane graph.
            simulationRef.current.updateCrossingStops(
                createSimulationOptions(network, laneGraph).crossingStops ?? [],
            );
            previousNetworkRef.current = network;
            return;
        }

        if (
            simulationRef.current !== null &&
            (hasLaneMovementConfigurationChanged(
                previousNetworkRef.current,
                network,
            ) ||
                hasTrafficSignsChangedWithoutGeometry(
                    previousNetworkRef.current,
                    network,
                ) ||
                hasTrafficSignalControllersChangedWithoutGeometry(
                    previousNetworkRef.current,
                    network,
                ))
        ) {
            simulationRef.current = simulationRef.current.reconcileLaneGraph(
                laneGraph,
                createSimulationOptions(network, laneGraph),
            );
            if (
                hasLaneMovementConfigurationChanged(
                    previousNetworkRef.current,
                    network,
                )
            ) {
                automaticTrafficGeneratorRef.current =
                    createAutomaticTrafficGenerator(laneGraph);
            }
            previousNetworkRef.current = network;
            return;
        }

        if (previousNetworkRef.current !== network) {
            simulationRef.current = null;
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
        const removeRenderLoopStart: () => void = addEffect(() => {
            vehiclePerformanceMetrics.beginRenderLoop(performance.now());
        });
        const removeRenderLoopEnd: () => void = addAfterEffect(() => {
            const rendererInfo: {
                readonly calls: number;
                readonly triangles: number;
            } | null = rendererInfoRef.current;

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
            createSimulationOptions(
                previousNetworkRef.current,
                laneGraphRef.current,
            ),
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
            clearTrafficSignalPresentation();
            presentedSignalNodeIdsRef.current.clear();
            previousSignalNodeIdsRef.current = EMPTY_TRAFFIC_SIGNAL_NODE_IDS;
            const meshStartMilliseconds: number = isMeasuring
                ? performance.now()
                : 0;
            updateVehicleMeshes(vehicleModelPool.slots, [], new Map(), 0);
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
        const signalNodeIds: readonly string[] =
            simulation.getTrafficSignalNodeIds();
        if (previousSignalNodeIdsRef.current !== signalNodeIds) {
            for (const previousNodeId of presentedSignalNodeIdsRef.current) {
                if (!signalNodeIds.includes(previousNodeId)) {
                    publishTrafficSignalPresentation(previousNodeId, null);
                }
            }
            presentedSignalNodeIdsRef.current = new Set(signalNodeIds);
            previousSignalNodeIdsRef.current = signalNodeIds;
        }
        for (const nodeId of signalNodeIds) {
            publishTrafficSignalPresentation(
                nodeId,
                simulation.getTrafficSignalSnapshot(nodeId),
            );
        }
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
            vehicleModelPool.slots,
            simulation.getInterpolatedVehicles(),
            simulation.getVehicleSignals(),
            state.clock.elapsedTime,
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
            {vehicleModelPool.slots.map((slot: VehicleModelSlot) => (
                <primitive
                    key={slot.group.uuid}
                    object={slot.group}
                    dispose={null}
                />
            ))}
        </group>
    );
}

/**
 * Configures a simulation with the signs and painted crosswalks of the map.
 */
function createSimulationOptions(
    network: RoadNetwork,
    laneGraph: LaneGraph,
): VehicleSimulationOptions {
    const standard: RoadMarkingStandard = getRoadMarkingStandard(
        resolveRegionPreset(useRoadEditorStore.getState().mapSettings.regionId)
            .roadMarkingStandardId,
    );
    const activeSignalControllers = getEffectiveTrafficSignalControllers(
        laneGraph,
        network.trafficSignalControllers,
    );
    const signalizedNodeIds: ReadonlySet<string> = new Set(
        activeSignalControllers.map((controller) => controller.nodeId),
    );

    return {
        crossingStops: createCrossingStops(
            buildMapCrosswalks(
                network,
                createRoadRenderLayout(network),
                laneGraph,
                standard,
            ),
            laneGraph,
            getTrafficSigns(network),
            standard,
            getTrafficControlMarkingOverrides(network),
        ),
        trafficSigns: getTrafficSigns(network).filter(
            (sign) => !signalizedNodeIds.has(sign.nodeId),
        ),
        approachControls:
            network.markingConfiguration?.approachControls?.filter(
                (control) => !signalizedNodeIds.has(control.nodeId),
            ),
        trafficSignalControllers: network.trafficSignalControllers,
    };
}

function applyVehicleCommand(
    command: VehicleDemoCommand,
    routeSlots: readonly RouteSlotId[],
    graph: LaneGraph,
    simulationOptions: VehicleSimulationOptions,
    simulationRef: MutableRefObject<VehicleSimulation | null>,
    spawnBatchIdRef: MutableRefObject<number>,
    automaticTrafficGeneratorRef: MutableRefObject<AutomaticTrafficGenerator | null>,
): void {
    switch (command) {
        case 'spawn':
            spawnVehicleRoutesForSlots(
                routeSlots,
                graph,
                simulationOptions,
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
            simulationRef.current ??= new VehicleSimulation(
                graph,
                null,
                simulationOptions,
            );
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
    const demoState: VehicleDemoState = useVehicleDemoStore.getState();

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
    const demoState: VehicleDemoState = useVehicleDemoStore.getState();

    if (demoState.activeVehicleCount !== activeVehicleCount) {
        demoState.setActiveVehicleCount(activeVehicleCount);
    }

    return activeVehicleCount;
}

function spawnVehicleRoutesForSlots(
    routeSlots: readonly RouteSlotId[],
    graph: LaneGraph,
    simulationOptions: VehicleSimulationOptions,
    simulationRef: MutableRefObject<VehicleSimulation | null>,
    spawnBatchIdRef: MutableRefObject<number>,
): void {
    const routingState: VehicleRoutingState = useVehicleRoutingStore.getState();
    const demoState: VehicleDemoState = useVehicleDemoStore.getState();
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
        const route: CalculatedRoute | null = slot.route;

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

    if (!hasValidVehicleRoutes(graph, requests)) {
        setRouteSlotStatuses(routeSlots, 'unavailable');
        demoState.setStatus('unavailable');
        return;
    }

    const simulation: VehicleSimulation =
        simulationRef.current ??
        new VehicleSimulation(graph, null, simulationOptions);
    const spawnResult: VehicleBatchSpawnResult = spawnVehicleRoutes(
        simulation,
        requests,
        spawnBatchIdRef.current,
        VEHICLE_SLOT_INDICES.length,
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
    const routing: VehicleRoutingState = useVehicleRoutingStore.getState();
    const slot: VehicleRouteSlot = routing.slots[slotId];

    if (slot.start === null || slot.destination === null) {
        routing.setRouteForSlot(slotId, null);
        routing.setStatusForSlot(slotId, 'idle');
        return;
    }

    const result: RoutingResult = findShortestRoute(
        graph,
        slot.start,
        slot.destination,
    );

    routing.setRouteForSlot(slotId, result.success ? result.route : null);
}

function setRouteSlotStatuses(
    routeSlots: readonly RouteSlotId[],
    status: VehicleRoutingStatus,
): void {
    const routing: VehicleRoutingState = useVehicleRoutingStore.getState();

    for (const slotId of routeSlots) {
        routing.setStatusForSlot(slotId, status);
    }
}

function setConfiguredRouteStatuses(status: VehicleRoutingStatus): void {
    const routing: VehicleRoutingState = useVehicleRoutingStore.getState();

    for (const slotId of ROUTE_SLOT_IDS) {
        if (routing.slots[slotId].route !== null) {
            routing.setStatusForSlot(slotId, status);
        }
    }
}

function updateVehicleMeshes(
    slots: readonly VehicleModelSlot[],
    vehicles: readonly Vehicle[],
    signals: ReadonlyMap<string, VehicleSignalState>,
    timeSeconds: number,
): void {
    for (let index: number = 0; index < slots.length; index += 1) {
        updateVehicleMesh(
            slots[index],
            vehicles[index] ?? null,
            signals,
            timeSeconds,
        );
    }
}

function updateVehicleMesh(
    slot: VehicleModelSlot,
    vehicle: Vehicle | null,
    signals: ReadonlyMap<string, VehicleSignalState>,
    timeSeconds: number,
): void {
    if (
        vehicle === null ||
        vehicle.position === null ||
        vehicle.movementState === 'unavailable'
    ) {
        hideVehicleModel(slot);
        return;
    }

    setVehicleModelType(slot, vehicle.vehicleTypeId);
    slot.group.position.set(
        vehicle.position.x,
        VEHICLE_ELEVATION,
        vehicle.position.z,
    );
    slot.group.rotation.y = -vehicle.headingRadians;
    setVehicleModelSignals(
        slot,
        vehicle.vehicleTypeId,
        signals.get(vehicle.id) ?? SIGNALS_OFF,
        timeSeconds,
    );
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
