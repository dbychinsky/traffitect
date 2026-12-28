import { addAfterEffect, addEffect, useFrame } from '@react-three/fiber';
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
import { useGameModeStore, type GameMode } from '#/gameplay/gameModeStore';
import type { ScenarioDefinition } from '#/gameplay/scenarioDefinition';
import type { ScenarioTrafficDemandWeights } from '#/gameplay/scenarioTraffic';
import {
    TRAFFIC_INTENSITY_INTERVAL_SECONDS,
    useVehicleDemoStore,
    type VehicleDemoCommand,
    type TrafficIntensity,
    type VehicleDemoState,
    type VehicleDemoCommandRequest,
    type VehicleDemoStatus,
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
import {
    AutomaticTrafficGenerator,
    type AutomaticTrafficGenerationResult,
} from '#/traffic/vehicles/automaticTrafficGenerator';
import {
    registerDevTrafficInspection,
    type DevTrafficSessionSnapshot,
} from '#/state/devTrafficInspection';
import {
    VehicleSimulation,
    type ExperimentalLaneChangeGeometry,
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
    type VehicleModelPool,
    type VehicleModelSlot,
} from '#/scene/vehicles/models/vehicleModelFactory';
import {
    updateServiceCarMesh,
    updateVehicleMeshes,
} from '#/scene/vehicles/vehicleMeshUpdates';
import { TrafficStatisticsPublisher } from '#/scene/vehicles/trafficStatisticsPublisher';
import type { RoadNetwork } from '#/roads/network';
import { getTrafficSigns } from '#/roads/trafficSigns';
import { resolveRegionPreset } from '#/config/regions/regionConfig';
import {
    getRoadMarkingStandard,
    type RoadMarkingStandard,
} from '#/roads/markings/roadMarkingStandards';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { getTrafficControlMarkingOverrides } from '#/roads/markings/roadMarkingConfiguration';
import {
    buildMapCrosswalks,
    createCrossingStops,
} from '#/scene/roads/mapCrosswalks';
import { createLaneChangeMarkingSnapshot } from '#/traffic/lanes/laneChangeMarkingSnapshot';
import {
    classifyNetworkSimulationChange,
    type NetworkSimulationChange,
} from '#/scene/vehicles/networkSimulationChanges';
import { getEffectiveTrafficSignalControllers } from '#/traffic/signals/trafficSignalProgram';
import { buildIntersectionConflicts } from '#/traffic/intersections/intersectionConflicts';
import {
    clearTrafficSignalPresentation,
    publishTrafficSignalPresentation,
} from '#/traffic/signals/trafficSignalPresentation';
import type { CalculatedRoute, RoutingResult } from '#/traffic/routing/model';
import type { Vehicle } from '#/traffic/vehicles/vehicleModel';
import {
    ScenarioTrafficDemandSession,
    type ScenarioTrafficDemandSnapshot,
} from '#/traffic/vehicles/scenarioTrafficDemandSession';
import type { RoadServiceDepot } from '#/roadService/depot';
import { resolveDepotDriveways } from '#/roadService/depotPlacement';
import {
    ServiceDispatch,
    type ServiceDispatchMap,
} from '#/roadService/serviceDispatch';
import { getDepotGroundElevation } from '#/scene/roadService/depotGeometry';
import { ROAD_ELEVATION } from '#/scene/roads/roadRenderGeometry';
import {
    createServiceCarModel,
    type ServiceCarModel,
} from '#/scene/vehicles/models/serviceCarModel';
import {
    useServiceDispatchStore,
    type ServiceDispatchCommand,
} from '#/state/serviceDispatchStore';

const MAX_RENDER_FRAME_DELTA_SECONDS: number = 0.05;
/** Distance between the centre and each axle of the service car. */
const SERVICE_CAR_AXLE_OFFSET: number = 0.24;
const EMPTY_TRAFFIC_SIGNAL_NODE_IDS: readonly string[] = Object.freeze([]);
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
    const gameMode = useGameModeStore((state) => state.mode);
    const scenario = useGameModeStore((state) => state.scenario);
    const trafficDemandWeights = useGameModeStore(
        (state) => state.trafficDemandWeights,
    );
    const isAutonomousLaneChangingEnabled = useGameModeStore(
        (state) => state.isAutonomousLaneChangingEnabled,
    );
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
    const scenarioDemandSessionRef: RefObject<ScenarioTrafficDemandSession | null> =
        useRef<ScenarioTrafficDemandSession | null>(null);
    const sessionScenarioRef: RefObject<ScenarioDefinition | null> =
        useRef<ScenarioDefinition | null>(null);
    const spawnedVehicleIdsRef: RefObject<Set<string>> = useRef(new Set());
    const observedConnectionIdsRef: RefObject<Set<string>> = useRef(new Set());
    const spawnAttemptCountRef: RefObject<number> = useRef(0);
    const lastSpawnAttemptReasonRef: RefObject<string | null> = useRef(null);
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
    const depots = useRoadEditorStore((state) => state.depots);
    const dispatchCommand: ServiceDispatchCommand = useServiceDispatchStore(
        (state) => state.command,
    );
    const serviceDispatch: ServiceDispatch = useMemo(
        () => new ServiceDispatch(),
        [],
    );
    const serviceCarModel: ServiceCarModel = useMemo(
        () => createServiceCarModel(),
        [],
    );
    const dispatchMap: ServiceDispatchMap = useMemo(
        () => ({ depots, graph: laneGraph, network }),
        [depots, laneGraph, network],
    );
    const dispatchMapRef: RefObject<ServiceDispatchMap> = useRef(dispatchMap);
    const statisticsPublisher: TrafficStatisticsPublisher = useMemo(
        () => new TrafficStatisticsPublisher(),
        [],
    );

    useEffect(() => {
        laneGraphRef.current = laneGraph;
    }, [laneGraph]);

    useEffect(() => {
        if (gameMode !== 'scenario') {
            scenarioDemandSessionRef.current = null;
            return;
        }

        const existingSession: ScenarioTrafficDemandSession | null =
            scenarioDemandSessionRef.current;
        if (
            existingSession === null ||
            sessionScenarioRef.current !== scenario
        ) {
            sessionScenarioRef.current = scenario;
            scenarioDemandSessionRef.current = createScenarioDemandSession(
                network,
                laneGraph,
                scenario,
                trafficDemandWeights,
            );
            automaticTrafficGeneratorRef.current =
                createAutomaticTrafficGenerator(
                    laneGraph,
                    scenario.trafficDemand.seed,
                );
            return;
        }

        existingSession.updateNetwork(network, laneGraph);
    }, [gameMode, laneGraph, network, scenario, trafficDemandWeights]);

    useEffect(() => {
        scenarioDemandSessionRef.current?.updateWeights(trafficDemandWeights);
    }, [trafficDemandWeights]);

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
        const change: NetworkSimulationChange = classifyNetworkSimulationChange(
            previousNetworkRef.current,
            network,
        );
        previousNetworkRef.current = network;

        switch (change) {
            case 'none':
                return;
            case 'crossing-stops':
                // A marking edit only moves stop positions. Running vehicles
                // keep going on the unchanged lane graph.
                simulationRef.current?.updateCrossingStops(
                    createSimulationOptions(network, laneGraph).crossingStops ??
                        [],
                    createExperimentalLaneChangeGeometry(network, laneGraph),
                );
                return;
            case 'controls':
            case 'lane-movements':
                if (simulationRef.current !== null) {
                    simulationRef.current =
                        simulationRef.current.reconcileLaneGraph(
                            laneGraph,
                            createSimulationOptions(network, laneGraph),
                            createExperimentalLaneChangeGeometry(
                                network,
                                laneGraph,
                            ),
                        );
                }
                if (change === 'lane-movements' && gameMode !== 'scenario') {
                    automaticTrafficGeneratorRef.current =
                        createAutomaticTrafficGenerator(laneGraph);
                }
                return;
            case 'road-geometry':
                if (simulationRef.current !== null) {
                    simulationRef.current =
                        simulationRef.current.reconcileLaneGraph(
                            laneGraph,
                            createSimulationOptions(network, laneGraph),
                            createExperimentalLaneChangeGeometry(
                                network,
                                laneGraph,
                            ),
                        );
                }
                if (gameMode !== 'scenario') {
                    automaticTrafficGeneratorRef.current =
                        createAutomaticTrafficGenerator(laneGraph);
                }
                return;
        }
    }, [gameMode, laneGraph, network]);

    // The simulation above already uses the new lane graph.
    useEffect(() => {
        dispatchMapRef.current = dispatchMap;
        if (simulationRef.current !== null) {
            serviceDispatch.updateMap(simulationRef.current, dispatchMap);
        }
    }, [dispatchMap, serviceDispatch]);

    useEffect(() => {
        if (dispatchCommand.type === 'none') return;

        const map: ServiceDispatchMap = dispatchMapRef.current;
        simulationRef.current ??= new VehicleSimulation(
            map.graph,
            null,
            createSimulationOptions(map.network, map.graph),
        );
        applyServiceDispatchCommand(
            dispatchCommand,
            serviceDispatch,
            simulationRef.current,
            map,
        );
    }, [dispatchCommand, serviceDispatch]);

    useEffect(() => {
        const simulation: VehicleSimulation | null = simulationRef.current;
        if (simulation === null) return;

        const geometry: ExperimentalLaneChangeGeometry | undefined =
            isAutonomousLaneChangingEnabled
                ? createExperimentalLaneChangeGeometry(network, laneGraph)
                : undefined;
        const wasApplied: boolean = simulation.setAutonomousLaneChangesEnabled(
            isAutonomousLaneChangingEnabled,
            geometry,
        );
        if (!wasApplied) {
            useGameModeStore.getState().setAutonomousLaneChangingEnabled(false);
        }
    }, [isAutonomousLaneChangingEnabled, laneGraph, network]);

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
        if (!import.meta.env.DEV) {
            return;
        }

        return registerDevTrafficInspection(() =>
            createDevTrafficSessionSnapshot(
                simulationRef.current,
                laneGraphRef.current,
                spawnedVehicleIdsRef.current,
                observedConnectionIdsRef.current,
                spawnAttemptCountRef.current,
                lastSpawnAttemptReasonRef.current,
                useVehicleDemoStore.getState().status,
                scenarioDemandSessionRef.current?.getSnapshot() ?? null,
            ),
        );
    }, []);

    useEffect(() => {
        if (command.type === 'none') {
            return;
        }

        if (command.type === 'reset') {
            clearDevTrafficHistory(
                spawnedVehicleIdsRef.current,
                observedConnectionIdsRef.current,
            );
            spawnAttemptCountRef.current = 0;
            lastSpawnAttemptReasonRef.current = null;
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
            scenarioDemandSessionRef,
        );
        statisticsPublisher.requestUpdate();
    }, [command, statisticsPublisher]);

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
            statisticsPublisher.update(null, delta);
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
        scenarioDemandSessionRef.current?.updateCompletedTrips(simulation);
        recordTraversedConnections(
            simulation.getVehicles(),
            observedConnectionIdsRef.current,
        );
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
        const generationResult: AutomaticTrafficGenerationResult | null =
            advanceAutomaticTraffic(
                Math.min(delta, MAX_RENDER_FRAME_DELTA_SECONDS),
                simulation,
                automaticTrafficGeneratorRef,
                laneGraphRef.current,
                gameMode,
                scenarioDemandSessionRef,
            );
        if (generationResult?.isAttempted === true) {
            spawnAttemptCountRef.current += 1;
            lastSpawnAttemptReasonRef.current = generationResult.reason;
            if (generationResult.vehicle !== null) {
                spawnedVehicleIdsRef.current.add(generationResult.vehicle.id);
            }
        }
        generatorMilliseconds = isMeasuring
            ? performance.now() - generatorStartMilliseconds
            : 0;
        statisticsPublisher.update(
            simulation,
            delta,
            scenarioDemandSessionRef.current,
        );
        const meshStartMilliseconds: number = isMeasuring
            ? performance.now()
            : 0;
        const vehicles: readonly Vehicle[] =
            simulation.getInterpolatedVehicles();
        const vehicleSignals = simulation.getVehicleSignals();
        updateVehicleMeshes(
            vehicleModelPool.slots,
            vehicles,
            vehicleSignals,
            state.clock.elapsedTime,
        );
        syncServiceTrip(simulation, serviceDispatch);
        updateServiceCarMesh(
            serviceCarModel,
            vehicles.find(
                ({ vehicleTypeId }) => vehicleTypeId === 'service-car',
            ) ?? null,
            vehicleSignals,
            (vehicle) =>
                getServiceCarElevation(
                    vehicle,
                    serviceDispatch.getDepot(),
                    dispatchMapRef.current.network,
                ),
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
            <primitive object={serviceCarModel.group} dispose={null} />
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
    const regionPreset = resolveRegionPreset(
        useRoadEditorStore.getState().mapSettings.regionId,
    );
    const standard: RoadMarkingStandard = getRoadMarkingStandard(
        regionPreset.roadMarkingStandardId,
    );
    const activeSignalControllers = getEffectiveTrafficSignalControllers(
        laneGraph,
        network.trafficSignalControllers,
    );
    const signalizedNodeIds: ReadonlySet<string> = new Set(
        activeSignalControllers.map((controller) => controller.nodeId),
    );

    const baseOptions: VehicleSimulationOptions = {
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
        rightOnRedPolicy: regionPreset.rightOnRedPolicy,
        trafficSignalControllers: network.trafficSignalControllers,
    };
    const isAutonomousLaneChangingEnabled: boolean =
        useGameModeStore.getState().isAutonomousLaneChangingEnabled;
    if (!isAutonomousLaneChangingEnabled) {
        return {
            ...baseOptions,
            autonomousLaneChangesEnabled: false,
            experimentalMultiVehicleLaneChanges: false,
            experimentalOvertaking: false,
            experimentalTrafficDistribution: false,
        };
    }

    const geometry: ExperimentalLaneChangeGeometry =
        createExperimentalLaneChangeGeometry(network, laneGraph);
    return {
        ...baseOptions,
        autonomousLaneChangesEnabled: true,
        experimentalLaneChangeLayout: geometry.layout,
        experimentalLaneChangeMarkings: geometry.markings,
        experimentalMultiVehicleLaneChanges: true,
        experimentalOvertaking: true,
        experimentalTrafficDistribution: true,
    };
}

function createExperimentalLaneChangeGeometry(
    network: RoadNetwork,
    laneGraph: LaneGraph,
): ExperimentalLaneChangeGeometry {
    const regionPreset = resolveRegionPreset(
        useRoadEditorStore.getState().mapSettings.regionId,
    );
    const standard: RoadMarkingStandard = getRoadMarkingStandard(
        regionPreset.roadMarkingStandardId,
    );
    const layout = createRoadRenderLayout(network);
    const crosswalks = buildMapCrosswalks(network, layout, laneGraph, standard);

    return {
        layout,
        markings: createLaneChangeMarkingSnapshot(
            network,
            laneGraph,
            layout,
            crosswalks,
            regionPreset.roadMarkingStandardId,
        ),
    };
}

function applyServiceDispatchCommand(
    command: ServiceDispatchCommand,
    dispatch: ServiceDispatch,
    simulation: VehicleSimulation,
    map: ServiceDispatchMap,
): void {
    const { setStatus, status } = useVehicleDemoStore.getState();
    if (command.type === 'none') return;

    useServiceDispatchStore
        .getState()
        .setResult(
            command.type === 'send'
                ? dispatch.send(simulation, map, command.point)
                : dispatch.recall(simulation, map),
        );
    if (status === 'paused') {
        // The simulation may be new, for example after a pause without cars.
        simulation.pause();
    } else if (simulation.getVehicles().length > 0) {
        setStatus('running');
    }
}

/** Publishes changes of the trip state to the controls and the depot. */
function syncServiceTrip(
    simulation: VehicleSimulation,
    dispatch: ServiceDispatch,
): void {
    const { setTrip, vehicleId } = useServiceDispatchStore.getState();
    const trip = dispatch.update(simulation);
    if (trip !== null) {
        // The depot shows the car again once it stands on its space.
        setTrip(trip.status === 'parked' ? null : trip.vehicleId, trip.status);
        return;
    }

    const wasOnTrip: boolean =
        vehicleId !== null ||
        useServiceDispatchStore.getState().status !== null;
    if (!wasOnTrip) return;
    setTrip(null, null);
    const demoState: VehicleDemoState = useVehicleDemoStore.getState();
    if (
        demoState.status === 'running' &&
        !demoState.automaticTrafficEnabled &&
        simulation.getVehicles().length === 0
    ) {
        demoState.setStatus('idle');
    }
}

/** Follows the lot and the raised driveways beside the road. */
function getServiceCarElevation(
    { headingRadians, path, position }: Vehicle,
    depot: RoadServiceDepot | null,
    network: RoadNetwork,
): number {
    if (path?.kind !== 'access' || depot === null || position === null) {
        return ROAD_ELEVATION;
    }

    const driveways = resolveDepotDriveways(network, depot);
    const elevations: readonly number[] = [-1, 1].map((side) =>
        getDepotGroundElevation(depot, driveways, {
            x:
                position.x +
                Math.cos(headingRadians) * SERVICE_CAR_AXLE_OFFSET * side,
            z:
                position.z +
                Math.sin(headingRadians) * SERVICE_CAR_AXLE_OFFSET * side,
        }),
    );

    return (elevations[0] + elevations[1]) / 2;
}

function applyVehicleCommand(
    command: VehicleDemoCommand,
    routeSlots: readonly RouteSlotId[],
    graph: LaneGraph,
    simulationOptions: VehicleSimulationOptions,
    simulationRef: MutableRefObject<VehicleSimulation | null>,
    spawnBatchIdRef: MutableRefObject<number>,
    automaticTrafficGeneratorRef: MutableRefObject<AutomaticTrafficGenerator | null>,
    scenarioDemandSessionRef: MutableRefObject<ScenarioTrafficDemandSession | null>,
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
            scenarioDemandSessionRef.current?.updateWeights(
                useGameModeStore.getState().trafficDemandWeights,
            );
            simulationRef.current?.reset();
            automaticTrafficGeneratorRef.current?.reset();
            scenarioDemandSessionRef.current?.reset();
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
    seed?: number,
): AutomaticTrafficGenerator {
    return new AutomaticTrafficGenerator(graph, {
        spawnIntervalSeconds: getAutomaticTrafficIntervalSeconds(
            useVehicleDemoStore.getState().trafficIntensity,
        ),
        ...(seed === undefined ? {} : { seed }),
    });
}

function createScenarioDemandSession(
    network: RoadNetwork,
    graph: LaneGraph,
    scenario: ScenarioDefinition,
    weights: ScenarioTrafficDemandWeights,
): ScenarioTrafficDemandSession {
    return new ScenarioTrafficDemandSession(network, graph, {
        locations: scenario.trafficLocations,
        maximumPendingTrips: scenario.trafficDemand.maximumPendingTrips,
        relationships: scenario.trafficRelationships,
        seed: scenario.trafficDemand.seed,
        weights,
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
    gameMode: GameMode,
    scenarioDemandSessionRef: MutableRefObject<ScenarioTrafficDemandSession | null>,
): AutomaticTrafficGenerationResult | null {
    const demoState: VehicleDemoState = useVehicleDemoStore.getState();

    if (!demoState.automaticTrafficEnabled || demoState.status === 'paused') {
        return null;
    }

    const { scenario, trafficDemandWeights } = useGameModeStore.getState();
    generatorRef.current ??=
        gameMode === 'scenario'
            ? createAutomaticTrafficGenerator(
                  graph,
                  scenario.trafficDemand.seed,
              )
            : createAutomaticTrafficGenerator(graph);
    if (gameMode === 'scenario') {
        scenarioDemandSessionRef.current ??= createScenarioDemandSession(
            useRoadEditorStore.getState().network,
            graph,
            scenario,
            trafficDemandWeights,
        );
        return scenarioDemandSessionRef.current.advance(
            elapsedSeconds,
            simulation,
            generatorRef.current,
        );
    }

    return generatorRef.current.advance(elapsedSeconds, simulation);
}

function recordTraversedConnections(
    vehicles: readonly Vehicle[],
    observedConnectionIds: Set<string>,
): void {
    for (const vehicle of vehicles) {
        if (vehicle.path?.kind === 'connection') {
            observedConnectionIds.add(vehicle.path.id);
        }
    }
}

function clearDevTrafficHistory(
    spawnedVehicleIds: Set<string>,
    observedConnectionIds: Set<string>,
): void {
    spawnedVehicleIds.clear();
    observedConnectionIds.clear();
}

function createDevTrafficSessionSnapshot(
    simulation: VehicleSimulation | null,
    laneGraph: LaneGraph,
    spawnedVehicleIds: Set<string>,
    observedConnectionIds: Set<string>,
    spawnAttemptCount: number,
    lastSpawnAttemptReason: string | null,
    status: VehicleDemoStatus,
    scenarioDemand: ScenarioTrafficDemandSnapshot | null,
): DevTrafficSessionSnapshot | null {
    if (simulation === null) {
        return null;
    }

    const diagnostics = simulation.getTrafficDiagnostics();
    const junctionMetrics = simulation.getJunctionMetrics();

    return {
        activeVehicles: simulation.getVehicles().map((vehicle) => {
            const route = simulation.getVehicleRoute(vehicle.id);
            const laneChange = simulation.getLaneChange(vehicle.id);

            return {
                id: vehicle.id,
                movementState: vehicle.movementState,
                destination: route?.destination ?? null,
                path:
                    vehicle.path === null
                        ? null
                        : { id: vehicle.path.id, kind: vehicle.path.kind },
                laneChange:
                    laneChange === null
                        ? null
                        : {
                              direction: laneChange.direction,
                              phase: laneChange.phase,
                              sourceLaneId: laneChange.sourceLaneId,
                              targetLaneId: laneChange.targetLaneId,
                          },
                laneChangeRejection: simulation.getLaneChangeRejection(
                    vehicle.id,
                ),
                trafficDistributionDecision:
                    simulation.getTrafficDistributionDecision(vehicle.id),
                mandatoryTurnIntent: simulation.getMandatoryTurnIntent(
                    vehicle.id,
                ),
                overtakingPhase: simulation.getOvertakingPhase(vehicle.id),
                position:
                    vehicle.position === null
                        ? null
                        : {
                              x: vehicle.position.x,
                              z: vehicle.position.z,
                          },
                progress: vehicle.progress,
                speed: vehicle.speed,
            };
        }),
        blockingDiagnostics: {
            blockedVehicleIds: diagnostics.blockedVehicleIds,
            blockingDependencies: diagnostics.blockingDependencies,
            deadlockedVehicleIds: diagnostics.deadlockedVehicleIds,
            deadlockGroups: diagnostics.deadlockGroups,
            movingVehicleIds: diagnostics.movingVehicleIds,
            waitingVehicleIds: diagnostics.waitingVehicleIds,
        },
        completedRouteCount: simulation.getCompletedVehicleCount(),
        completedVehicles: simulation.getCompletedVehicles().map((vehicle) => ({
            id: vehicle.id,
            pathId: vehicle.path?.id ?? null,
        })),
        laneChangeStatistics: simulation.getLaneChangeStatistics(),
        conflictingConnectionPairs: buildIntersectionConflicts(
            laneGraph,
        ).conflicts.map((conflict) => ({
            firstConnectionId: conflict.firstConnectionId,
            nodeId: conflict.nodeId,
            secondConnectionId: conflict.secondConnectionId,
        })),
        laneOccupancies: simulation.getLaneOccupancySnapshot(),
        junctionMetrics: {
            blockedExitAdmissionDenials:
                junctionMetrics.blockedExitAdmissionDenials,
            successfulJunctionExits: junctionMetrics.successfulJunctionExits,
            totalJunctionAdmissions: junctionMetrics.totalJunctionAdmissions,
        },
        lastSpawnAttemptReason,
        observedConnectionIds: [...observedConnectionIds],
        simulationTimeSeconds: simulation.getSimulationTimeSeconds(),
        spawnAttemptCount,
        spawnedVehicleIds: [...spawnedVehicleIds],
        status,
        scenarioDemand,
    };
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
