import { describe, expect, it } from 'vitest';
import { PINE_CREEK } from '#/gameplay/pineCreek';
import { resolveTrafficVolume } from '#/gameplay/trafficVolume';
import {
    doConvexShapesOverlap,
    overlapsRoad,
} from '#/roadService/roadsidePlacement';
import type { RoadPoint } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { findTurningCircles } from '#/roads/turningCircles';
import { resolveParkingPlaces } from '#/scenery/parking';
import {
    getSceneryPolygon,
    isBuilding,
    isRoadAccess,
    SCENERY_KINDS,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { resolveParkingAccess } from '#/traffic/parking/parkingAccess';
import { getEffectiveTrafficSignalControllers } from '#/traffic/signals/trafficSignalProgram';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { ScenarioTrafficDemandSession } from '#/traffic/vehicles/scenarioTrafficDemandSession';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

/** Parts of Main Street and Central Avenue that need land for four lanes. */
const WIDENED_SEGMENT_IDS: ReadonlySet<string> = new Set([
    'main-2',
    'main-3',
    'main-4',
    'main-5',
    'central-4',
    'central-5',
]);

const network = PINE_CREEK.initialNetwork;
const graph = buildLaneGraph(network);
const circles = findTurningCircles(network);
const parkingPlaces = resolveParkingPlaces(PINE_CREEK.initialScenery);
const signalControllers = getEffectiveTrafficSignalControllers(
    graph,
    network.trafficSignalControllers ?? [],
);

describe('Pine Creek', () => {
    it('has traffic lights or one street with priority at every junction', () => {
        const signalized = new Set(
            signalControllers.map(({ nodeId }) => nodeId),
        );
        const circleNodeIds = new Set(
            circles.flatMap(({ nodeIds }) => [...nodeIds]),
        );
        const unregulated = network.nodes.filter(({ id }) => {
            const approaches = new Set(
                graph.lanes
                    .filter(({ endNodeId }) => endNodeId === id)
                    .map(({ segmentId }) => segmentId),
            );
            const roads = network.segments.filter(
                ({ endNodeId, startNodeId }) =>
                    endNodeId === id || startNodeId === id,
            );
            const stops = (network.trafficSigns ?? []).filter(
                ({ nodeId }) => nodeId === id,
            );
            const priorityCount: number = approaches.size - stops.length;

            return (
                roads.length > 2 &&
                !signalized.has(id) &&
                // Its entry and its exit do not cross.
                !circleNodeIds.has(id) &&
                (priorityCount < 1 || priorityCount > 2)
            );
        });

        expect([...signalized]).toEqual(['center']);
        expect(unregulated.map(({ id }) => id)).toEqual([]);
    });

    it('has the public buildings and the shops of the plan', () => {
        const countKind = (kind: SceneryKind): number =>
            PINE_CREEK.initialScenery.filter((object) => object.kind === kind)
                .length;

        for (const kind of [
            'medical-center',
            'city-hall',
            'department-store',
            'fire-station',
            'police-station',
            'school',
            'supermarket',
            'water-tower',
        ] as const) {
            expect(countKind(kind), kind).toBe(1);
        }
        expect(countKind('shop')).toBe(19);
    });

    it('keeps buildings clear of roads and each other', () => {
        const buildings = PINE_CREEK.initialScenery.filter(isBuilding);
        const shapes = buildings.map(getSceneryPolygon);

        buildings.forEach((building, index) => {
            expect(
                overlapsRoad(
                    network,
                    building,
                    SCENERY_KINDS[building.kind].footprint,
                ),
                building.id,
            ).toBe(false);
            expect(
                shapes
                    .slice(index + 1)
                    .some((shape) =>
                        doConvexShapesOverlap(shapes[index], shape),
                    ),
                building.id,
            ).toBe(false);
        });
    });

    it('reserves land for four lanes on the main streets', () => {
        const mainStreets = network.segments.filter(({ id }) =>
            WIDENED_SEGMENT_IDS.has(id),
        );
        const widenedNetwork: RoadNetwork = {
            ...network,
            segments: network.segments.map((segment) =>
                WIDENED_SEGMENT_IDS.has(segment.id)
                    ? { ...segment, profile: 'four-lane' }
                    : segment,
            ),
        };

        expect(mainStreets.map(({ profile }) => profile)).toEqual(
            Array(WIDENED_SEGMENT_IDS.size).fill('two-lane'),
        );
        expect(
            PINE_CREEK.initialScenery
                .filter((object) => !isRoadAccess(object))
                .filter((object) =>
                    overlapsRoad(
                        widenedNetwork,
                        object,
                        SCENERY_KINDS[object.kind].footprint,
                    ),
                )
                .map(({ id }) => id),
        ).toEqual([]);
    });

    it('connects every parking lot with a road', () => {
        const lots = PINE_CREEK.initialScenery.filter(
            // The shopping center has its own parking.
            ({ kind }) => kind === 'parking-lot' || kind === 'department-store',
        );
        const entrances = PINE_CREEK.initialScenery.filter(
            ({ kind }) => kind === 'parking-entrance' || kind === 'driveway',
        );

        expect(lots).toHaveLength(3);
        for (const lot of lots) {
            const entrance = entrances.find((candidate) =>
                doConvexShapesOverlap(
                    getSceneryPolygon(lot),
                    getSceneryPolygon(candidate),
                ),
            );

            expect(entrance, lot.id).toBeDefined();
            if (entrance === undefined) continue;
            expect(
                overlapsRoad(
                    network,
                    entrance,
                    SCENERY_KINDS[entrance.kind].footprint,
                ),
                lot.id,
            ).toBe(true);
        }
    });

    it('connects every building with a road', () => {
        const accesses = PINE_CREEK.initialScenery.filter(isRoadAccess);
        const touchesRoad = (object: SceneryObject): boolean =>
            // An access ends at the pavement edge, so it is widened a little.
            overlapsRoad(network, object, {
                depth: SCENERY_KINDS[object.kind].footprint.depth + 0.8,
                width: SCENERY_KINDS[object.kind].footprint.width,
            });
        const isConnected = (building: SceneryObject): boolean =>
            accesses.some(
                (access) =>
                    touchesRoad(access) &&
                    doConvexShapesOverlap(
                        getSceneryPolygon(access),
                        getEnlargedPolygon(building),
                    ),
            );

        expect(
            PINE_CREEK.initialScenery
                .filter(isBuilding)
                .filter((building) => !isConnected(building))
                .map(({ id }) => id),
        ).toEqual([]);
    });

    it('lets a car reach every parking place and gives some homes two', () => {
        const homes = [...parkingPlaces.values()].filter(({ id }) =>
            id.startsWith('home-driveway'),
        );
        const carCounts = new Set(homes.map(({ spaces }) => spaces.length));

        expect(homes).toHaveLength(150);
        expect([...carCounts].sort()).toEqual([1, 2]);
        expect(
            [...parkingPlaces.values()]
                .filter(
                    (place) =>
                        resolveParkingAccess(network, graph, place).arrivals
                            .length === 0,
                )
                .map(({ id }) => id),
        ).toEqual([]);
        expect(
            PINE_CREEK.trafficLocations
                .flatMap(({ parkingIds = [] }) => parkingIds)
                .sort(),
        ).toEqual([...parkingPlaces.keys()].sort());
    });

    it('ends residential streets with a turning circle', () => {
        const deadEndIds = network.nodes
            .filter(
                ({ id }) =>
                    network.segments.filter(
                        ({ endNodeId, startNodeId }) =>
                            endNodeId === id || startNodeId === id,
                    ).length === 1,
            )
            .map(({ id }) => id);

        expect(circles).toHaveLength(17);
        // Only the highway, two lot entrances, and Central Avenue end openly.
        expect(deadEndIds.sort()).toEqual([
            'central-north-end',
            'central-south-end',
            'highway-north-end',
            'highway-north-start',
            'highway-south-end',
            'highway-south-start',
            'parking-end',
            'store-end',
        ]);
    });

    it('lets cars enter the map only on the highway', () => {
        expect(
            PINE_CREEK.trafficLocations
                .flatMap(({ accessPoints }) =>
                    accessPoints.map(({ nodeId }) => nodeId),
                )
                .sort(),
        ).toEqual([
            'highway-north-end',
            'highway-north-start',
            'highway-south-end',
            'highway-south-start',
        ]);
    });

    it('keeps traffic moving at normal intensity', () => {
        const simulation = new VehicleSimulation(graph, null, {
            approachControls: network.markingConfiguration?.approachControls,
            trafficSignalControllers: signalControllers,
            trafficSigns: network.trafficSigns,
        });
        const { intervalSeconds, maximumVehicleCount } =
            resolveTrafficVolume(PINE_CREEK);
        const generator = new AutomaticTrafficGenerator(graph, {
            maximumActiveVehicleCount: maximumVehicleCount,
            spawnIntervalSeconds: intervalSeconds.normal,
        });
        const session = new ScenarioTrafficDemandSession(network, graph, {
            ...PINE_CREEK.trafficDemand,
            locations: PINE_CREEK.trafficLocations,
            parkingPlaces,
            relationships: PINE_CREEK.trafficRelationships,
        });

        for (let step: number = 0; step < 180 * 50; step += 1) {
            session.advance(0.02, simulation, generator);
            simulation.advance(0.02);
            session.updateCompletedTrips(simulation, 0.02);
        }

        expect(session.getSnapshot().completedTrips).toBeGreaterThan(30);
        expect(simulation.getTrafficDiagnostics().deadlockedVehicleIds).toEqual(
            [],
        );
    }, 120_000);
});

/** Returns the outline of a building with a small margin around it. */
function getEnlargedPolygon(building: SceneryObject): readonly RoadPoint[] {
    const { x, z } = building.position;

    return getSceneryPolygon(building).map((point) => ({
        x: x + (point.x - x) * 1.25,
        z: z + (point.z - z) * 1.25,
    }));
}
