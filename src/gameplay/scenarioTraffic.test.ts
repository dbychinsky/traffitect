import { describe, expect, it } from 'vitest';
import { insertRoadSegment, type RoadNetwork } from '#/roads/network';
import { NORTH_VILLAGE } from '#/test/fixtures/northVillage';
import {
    resolveScenarioTrafficRoute,
    resolveTrafficLocationArrivalLanes,
    resolveTrafficLocationDepartureLanes,
    type ScenarioTrafficLocation,
    type ScenarioTrafficRouteResolution,
    type TrafficLocationLaneResolution,
} from '#/gameplay/scenarioTraffic';
import type {
    Lane,
    LaneConnection,
    LaneGraph,
} from '#/traffic/lanes/laneGraph';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import type { LaneMovementConfiguration } from '#/traffic/lanes/laneMovementConfiguration';
import type { RoadProfile } from '#/roads/model';
import type { RoutingStep } from '#/traffic/routing/model';

describe('scenario traffic locations', () => {
    it('uses stable semantic location IDs and road-boundary access references', () => {
        expect(
            NORTH_VILLAGE.trafficLocations.map((location) => location.id),
        ).toEqual([
            'residential',
            'employment',
            'west-connection',
            'east-connection',
        ]);
        for (const location of NORTH_VILLAGE.trafficLocations) {
            for (const accessPoint of location.accessPoints) {
                expect(accessPoint).not.toHaveProperty('laneId');
            }
        }
        expect(
            new Set(
                NORTH_VILLAGE.trafficLocations.map((location) => location.id),
            ).size,
        ).toBe(NORTH_VILLAGE.trafficLocations.length);
    });

    it('keeps location IDs stable when access lanes are rebuilt after a road edit', () => {
        const network: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const editedNetwork: RoadNetwork = {
            ...network,
            nodes: network.nodes.map((node) =>
                node.id === 'residential-north'
                    ? {
                          ...node,
                          point: { x: node.point.x, z: node.point.z - 0.5 },
                      }
                    : node,
            ),
        };
        const editedGraph: LaneGraph = buildLaneGraph(editedNetwork);
        const residentialLocation: ScenarioTrafficLocation =
            getTrafficLocation('residential');

        expect(residentialLocation.id).toBe('residential');
        expect(
            resolveTrafficLocationDepartureLanes(
                editedNetwork,
                editedGraph,
                residentialLocation,
            ).status,
        ).toBe('available');
    });

    it('resolves residential departures from both current access roads', () => {
        const network: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const graph: LaneGraph = buildLaneGraph(network);
        const location: ScenarioTrafficLocation =
            getTrafficLocation('residential');
        const resolution: TrafficLocationLaneResolution =
            resolveTrafficLocationDepartureLanes(network, graph, location);

        expect(resolution.status).toBe('available');
        if (resolution.status !== 'available') {
            throw new Error('Expected residential departure lane access.');
        }

        expect(
            new Set(
                resolution.laneEndpoints.map(
                    (endpoint) =>
                        graph.lanes.find((lane) => lane.id === endpoint.laneId)
                            ?.segmentId,
                ),
            ),
        ).toEqual(
            new Set(['residential-north-road', 'residential-south-road']),
        );
    });

    it('resolves employment arrivals from both current access roads', () => {
        const network: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const graph: LaneGraph = buildLaneGraph(network);
        const location: ScenarioTrafficLocation =
            getTrafficLocation('employment');
        const resolution: TrafficLocationLaneResolution =
            resolveTrafficLocationArrivalLanes(network, graph, location);

        expect(resolution.status).toBe('available');
        if (resolution.status !== 'available') {
            throw new Error('Expected employment arrival lane access.');
        }

        expect(
            new Set(
                resolution.laneEndpoints.map(
                    (endpoint) =>
                        graph.lanes.find((lane) => lane.id === endpoint.laneId)
                            ?.segmentId,
                ),
            ),
        ).toEqual(new Set(['employment-north-road', 'segment-1']));
    });

    it('resolves arrival and departure access at both external connections', () => {
        const network: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const graph: LaneGraph = buildLaneGraph(network);

        for (const locationId of ['west-connection', 'east-connection']) {
            const location: ScenarioTrafficLocation =
                getTrafficLocation(locationId);

            expect(
                resolveTrafficLocationDepartureLanes(network, graph, location)
                    .status,
            ).toBe('available');
            expect(
                resolveTrafficLocationArrivalLanes(network, graph, location)
                    .status,
            ).toBe('available');
        }
    });

    it('resolves every configured North Village origin-destination relationship', () => {
        const network: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const graph: LaneGraph = buildLaneGraph(network);

        for (const relationship of NORTH_VILLAGE.trafficRelationships) {
            const resolution: ScenarioTrafficRouteResolution =
                resolveScenarioTrafficRoute(
                    network,
                    graph,
                    NORTH_VILLAGE.trafficLocations,
                    relationship.originLocationId,
                    relationship.destinationLocationId,
                );

            expect(resolution.status, relationship.id).toBe('available');
        }

        const primaryRoute: ScenarioTrafficRouteResolution =
            resolveScenarioTrafficRoute(
                network,
                graph,
                NORTH_VILLAGE.trafficLocations,
                'west-connection',
                'employment',
            );
        expect(primaryRoute.status).toBe('available');
        if (primaryRoute.status === 'available') {
            expect(getRouteSegmentIds(primaryRoute.route.steps)).toContain(
                'western-main',
            );
            expect(getRouteSegmentIds(primaryRoute.route.steps)).toContain(
                'segment-8',
            );
        }
    });

    it('respects one-way road direction for scenario access and routes', () => {
        const network: RoadNetwork = createRoadNetwork(
            [
                { id: 'west', point: { x: 0, z: 0 } },
                { id: 'east', point: { x: 10, z: 0 } },
            ],
            [
                {
                    id: 'one-way',
                    startNodeId: 'west',
                    endNodeId: 'east',
                    profile: 'one-way-one-lane',
                },
            ],
        );
        const graph: LaneGraph = buildLaneGraph(network);
        const west: ScenarioTrafficLocation = createTrafficLocation(
            'west',
            'one-way',
            'west',
        );
        const east: ScenarioTrafficLocation = createTrafficLocation(
            'east',
            'one-way',
            'east',
        );

        expect(
            resolveScenarioTrafficRoute(
                network,
                graph,
                [west, east],
                'west',
                'east',
            ).status,
        ).toBe('available');
        expect(
            resolveTrafficLocationDepartureLanes(network, graph, east),
        ).toMatchObject({
            reason: 'road-access-unavailable',
            status: 'unavailable',
        });
        expect(
            resolveScenarioTrafficRoute(
                network,
                graph,
                [west, east],
                'east',
                'west',
            ),
        ).toMatchObject({
            reason: 'origin-access-unavailable',
            status: 'unavailable',
        });
    });

    it('returns unreachable when both locations have access but no legal path connects them', () => {
        const network: RoadNetwork = createRoadNetwork(
            [
                { id: 'west', point: { x: 0, z: 0 } },
                { id: 'west-end', point: { x: 5, z: 0 } },
                { id: 'east-start', point: { x: 15, z: 0 } },
                { id: 'east', point: { x: 20, z: 0 } },
            ],
            [
                {
                    id: 'origin-road',
                    startNodeId: 'west',
                    endNodeId: 'west-end',
                    profile: 'two-lane',
                },
                {
                    id: 'destination-road',
                    startNodeId: 'east-start',
                    endNodeId: 'east',
                    profile: 'two-lane',
                },
            ],
        );
        const graph: LaneGraph = buildLaneGraph(network);

        expect(
            resolveScenarioTrafficRoute(
                network,
                graph,
                [
                    createTrafficLocation('origin', 'origin-road', 'west'),
                    createTrafficLocation(
                        'destination',
                        'destination-road',
                        'east',
                    ),
                ],
                'origin',
                'destination',
            ),
        ).toMatchObject({
            reason: 'unreachable',
            status: 'unavailable',
        });
    });

    it('keeps the access when a new side road splits its road', () => {
        const network: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const location: ScenarioTrafficLocation =
            getTrafficLocation('east-connection');
        const [{ nodeId, segmentId }] = location.accessPoints;
        const road = network.segments.find(({ id }) => id === segmentId);
        const [start, end] = [road?.startNodeId, nodeId].map(
            (id) => network.nodes.find((node) => node.id === id)?.point,
        );
        if (start === undefined || end === undefined) {
            throw new Error('Expected the access road.');
        }
        const middle = { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 };
        const result = insertRoadSegment(
            network,
            null,
            middle,
            null,
            { x: middle.x, z: middle.z + 6 },
            'two-lane',
        );
        if (!result.success) throw new Error(result.error);
        const graph: LaneGraph = buildLaneGraph(result.network);

        for (const resolution of [
            resolveTrafficLocationArrivalLanes(result.network, graph, location),
            resolveTrafficLocationDepartureLanes(
                result.network,
                graph,
                location,
            ),
        ]) {
            expect(resolution.status).toBe('available');
        }
    });

    it('returns unavailable after a referenced road access is removed', () => {
        const location: ScenarioTrafficLocation =
            getTrafficLocation('west-connection');
        const network: RoadNetwork = {
            ...NORTH_VILLAGE.initialNetwork,
            segments: NORTH_VILLAGE.initialNetwork.segments.filter(
                (segment) => segment.id !== 'western-connection',
            ),
        };
        const graph: LaneGraph = buildLaneGraph(network);

        expect(location.id).toBe('west-connection');
        expect(
            resolveTrafficLocationDepartureLanes(network, graph, location),
        ).toMatchObject({
            reason: 'road-access-unavailable',
            status: 'unavailable',
        });
        expect(
            resolveScenarioTrafficRoute(
                network,
                graph,
                NORTH_VILLAGE.trafficLocations,
                location.id,
                'employment',
            ),
        ).toMatchObject({
            accessReason: 'road-access-unavailable',
            reason: 'origin-access-unavailable',
            status: 'unavailable',
        });
    });

    it('reports unsupported arrival and departure capabilities explicitly', () => {
        const network: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const graph: LaneGraph = buildLaneGraph(network);
        const arrivalOnlyLocation: ScenarioTrafficLocation = {
            ...getTrafficLocation('west-connection'),
            capabilities: { canArrive: true, canDepart: false },
        };
        const departureOnlyLocation: ScenarioTrafficLocation = {
            ...getTrafficLocation('east-connection'),
            capabilities: { canArrive: false, canDepart: true },
        };

        expect(
            resolveTrafficLocationDepartureLanes(
                network,
                graph,
                arrivalOnlyLocation,
            ),
        ).toMatchObject({
            reason: 'departure-not-supported',
            status: 'unavailable',
        });
        expect(
            resolveTrafficLocationArrivalLanes(
                network,
                graph,
                departureOnlyLocation,
            ),
        ).toMatchObject({
            reason: 'arrival-not-supported',
            status: 'unavailable',
        });
    });

    it('uses effective Lane Connector restrictions when resolving routes', () => {
        const network: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const graph: LaneGraph = buildLaneGraph(network);
        const initialRoute: ScenarioTrafficRouteResolution =
            resolveScenarioTrafficRoute(
                network,
                graph,
                NORTH_VILLAGE.trafficLocations,
                'west-connection',
                'employment',
            );

        expect(initialRoute.status).toBe('available');
        if (initialRoute.status !== 'available') {
            throw new Error('Expected the western commute route.');
        }

        const connector = findRestrictableRouteConnection(
            graph,
            initialRoute.route.steps,
        );
        const sourceLane: Lane | undefined = graph.lanes.find(
            (lane) => lane.id === connector.sourceLaneId,
        );
        const alternative: LaneConnection | undefined = graph.connections.find(
            (candidate) =>
                candidate.sourceLaneId === connector.sourceLaneId &&
                candidate.id !== connector.id,
        );
        const alternativeLane: Lane | undefined =
            alternative === undefined
                ? undefined
                : graph.lanes.find(
                      (lane) => lane.id === alternative.targetLaneId,
                  );
        if (
            sourceLane === undefined ||
            alternative === undefined ||
            alternativeLane === undefined
        ) {
            throw new Error(
                'Expected an alternative Lane Connector destination.',
            );
        }

        const laneMovement: LaneMovementConfiguration = {
            arrowVisibility: 'visible',
            destinations: [
                {
                    direction: alternativeLane.direction,
                    laneIndex: alternativeLane.index,
                    segmentId: alternativeLane.segmentId,
                },
            ],
            direction: sourceLane.direction,
            laneIndex: sourceLane.index,
            mode: 'explicit',
            nodeId: connector.nodeId,
            segmentId: sourceLane.segmentId,
        };
        const restrictedNetwork: RoadNetwork = {
            ...network,
            markingConfiguration: {
                ...network.markingConfiguration,
                crosswalks: network.markingConfiguration?.crosswalks ?? [],
                laneMovements: [
                    ...(network.markingConfiguration?.laneMovements ?? []),
                    laneMovement,
                ],
            },
        };
        const restrictedGraph: LaneGraph = buildLaneGraph(restrictedNetwork);
        const restrictedRoute: ScenarioTrafficRouteResolution =
            resolveScenarioTrafficRoute(
                restrictedNetwork,
                restrictedGraph,
                NORTH_VILLAGE.trafficLocations,
                'west-connection',
                'employment',
            );

        expect(
            restrictedGraph.connections.some(
                (candidate) => candidate.id === connector.id,
            ),
        ).toBe(false);
        if (restrictedRoute.status === 'available') {
            expect(
                restrictedRoute.route.steps.map((step) => step.id),
            ).not.toContain(connector.id);
        } else {
            expect(restrictedRoute.reason).toBe('unreachable');
        }
    });

    it('resolves the same route deterministically from the current graph', () => {
        const network: RoadNetwork = NORTH_VILLAGE.initialNetwork;
        const graph: LaneGraph = buildLaneGraph(network);
        const firstResolution: ScenarioTrafficRouteResolution =
            resolveScenarioTrafficRoute(
                network,
                graph,
                NORTH_VILLAGE.trafficLocations,
                'residential',
                'employment',
            );
        const secondResolution: ScenarioTrafficRouteResolution =
            resolveScenarioTrafficRoute(
                network,
                graph,
                NORTH_VILLAGE.trafficLocations,
                'residential',
                'employment',
            );

        expect(secondResolution).toEqual(firstResolution);
    });
});

function getTrafficLocation(locationId: string): ScenarioTrafficLocation {
    const location: ScenarioTrafficLocation | undefined =
        NORTH_VILLAGE.trafficLocations.find(
            (candidate) => candidate.id === locationId,
        );

    if (location === undefined) {
        throw new Error(`Expected traffic location ${locationId}.`);
    }

    return location;
}

function createTrafficLocation(
    id: string,
    segmentId: string,
    nodeId: string,
): ScenarioTrafficLocation {
    return {
        accessPoints: [{ nodeId, segmentId }],
        capabilities: { canArrive: true, canDepart: true },
        displayName: id,
        id,
        type: 'external-connection',
    };
}

function createRoadNetwork(
    nodes: RoadNetwork['nodes'],
    segments: readonly {
        readonly endNodeId: string;
        readonly id: string;
        readonly profile: RoadProfile;
        readonly startNodeId: string;
    }[],
): RoadNetwork {
    return { nodes, segments };
}

function getRouteSegmentIds(steps: readonly RoutingStep[]): readonly string[] {
    return steps
        .filter((step) => step.kind === 'lane')
        .map((step) => step.id.split(':')[0] ?? '');
}

function findRestrictableRouteConnection(
    graph: LaneGraph,
    routeSteps: readonly RoutingStep[],
): LaneConnection {
    for (const step of routeSteps) {
        if (step.kind !== 'connection') {
            continue;
        }

        const connection: LaneConnection | undefined = graph.connections.find(
            (candidate) => candidate.id === step.id,
        );
        if (
            connection !== undefined &&
            graph.connections.some(
                (candidate) =>
                    candidate.sourceLaneId === connection.sourceLaneId &&
                    candidate.id !== connection.id,
            )
        ) {
            return connection;
        }
    }

    throw new Error(
        'Expected a route connection with an alternative movement.',
    );
}
