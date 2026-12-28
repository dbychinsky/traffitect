import { describe, expect, it } from 'vitest';
import { PINE_CREEK } from '#/gameplay/pineCreek';
import { resolveScenarioTrafficRoute } from '#/gameplay/scenarioTraffic';
import type { RoadPoint } from '#/roads/model';
import {
    getDepotOccupiedShapes,
    resolveDepotDriveways,
} from '#/roadService/depotPlacement';
import {
    doConvexShapesOverlap,
    overlapsRoad,
} from '#/roadService/roadsidePlacement';
import { SERVICE_VEHICLE_KINDS } from '#/roadService/serviceVehicles';
import {
    getSceneryPolygon,
    isBuilding,
    SCENERY_KINDS,
    type SceneryObject,
} from '#/scenery/scenery';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { ScenarioTrafficDemandSession } from '#/traffic/vehicles/scenarioTrafficDemandSession';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

const MAIN_CROSSING: string = 'center';
/**
 * Land beside the main crossing that a turn lane and a moved sidewalk need.
 * A lane is 0.625 wide and a sidewalk 0.325.
 */
const RESERVE_LENGTH: number = 12;
const RESERVE_HALF_WIDTH: number = 3.2;
/** The queue needs this time to build up at normal intensity. */
const WARM_UP_SECONDS: number = 180;

const network = PINE_CREEK.initialNetwork;
const graph = buildLaneGraph(network);
const buildings: readonly SceneryObject[] =
    PINE_CREEK.initialScenery.filter(isBuilding);

describe('Pine Creek', () => {
    it('has homes, shops, and industry', () => {
        const kinds = new Set(buildings.map(({ kind }) => kind));

        for (const kind of [
            'cottage',
            'family-house',
            'bungalow',
            'shop-row',
            'supermarket',
            'warehouse',
            'factory',
        ] as const) {
            expect(kinds).toContain(kind);
        }
    });

    it('keeps buildings clear of roads, depots, and each other', () => {
        const shapes = buildings.map(getSceneryPolygon);
        const depotShapes = PINE_CREEK.initialDepots.flatMap((depot) =>
            getDepotOccupiedShapes(network, depot),
        );

        buildings.forEach((building, index) => {
            const { footprint } = SCENERY_KINDS[building.kind];
            const others = [...shapes.slice(index + 1), ...depotShapes];

            expect(
                overlapsRoad(network, building, footprint),
                building.id,
            ).toBe(false);
            expect(
                others.some((shape) =>
                    doConvexShapesOverlap(shapes[index], shape),
                ),
                building.id,
            ).toBe(false);
        });
    });

    it('reserves land for a turn lane on every approach of the crossing', () => {
        const reserve: readonly (readonly RoadPoint[])[] = [
            createRectangle(RESERVE_LENGTH, RESERVE_HALF_WIDTH),
            createRectangle(RESERVE_HALF_WIDTH, RESERVE_LENGTH),
        ];
        // A paved access can cross the reserve, but nothing may stand there.
        const obstacles = PINE_CREEK.initialScenery.filter(
            ({ kind }) => kind !== 'driveway',
        );

        expect(
            network.nodes.find(({ id }) => id === MAIN_CROSSING)?.point,
        ).toEqual({ x: 0, z: 0 });
        expect(
            obstacles
                .filter((object) =>
                    reserve.some((shape) =>
                        doConvexShapesOverlap(shape, getSceneryPolygon(object)),
                    ),
                )
                .map(({ id }) => id),
        ).toEqual([]);
    });

    it('starts with a connected depot and its complete fleet', () => {
        const [depot, ...others] = PINE_CREEK.initialDepots;

        expect(others).toEqual([]);
        expect(resolveDepotDriveways(network, depot)).toHaveLength(2);
        expect(depot.vehicles.map(({ kind }) => kind)).toEqual(
            SERVICE_VEHICLE_KINDS,
        );
    });

    it('has a route for every trip relationship', () => {
        for (const {
            destinationLocationId,
            id,
            originLocationId,
        } of PINE_CREEK.trafficRelationships) {
            expect(
                resolveScenarioTrafficRoute(
                    network,
                    graph,
                    PINE_CREEK.trafficLocations,
                    originLocationId,
                    destinationLocationId,
                ).status,
                id,
            ).toBe('available');
        }
    });

    it('has queues at a main crossing without signals that keep moving', () => {
        const simulation = createSimulation();
        const generator = new AutomaticTrafficGenerator(graph, {
            spawnIntervalSeconds: 2,
        });
        const session = new ScenarioTrafficDemandSession(network, graph, {
            ...PINE_CREEK.trafficDemand,
            locations: PINE_CREEK.trafficLocations,
            relationships: PINE_CREEK.trafficRelationships,
        });
        const approachLaneIds = new Set(
            graph.lanes
                .filter(({ endNodeId }) => endNodeId === MAIN_CROSSING)
                .map(({ id }) => id),
        );
        const waiting: number[] = [];

        for (
            let second: number = 1;
            second <= WARM_UP_SECONDS + 60;
            second += 1
        ) {
            for (let step: number = 0; step < 50; step += 1) {
                session.advance(0.02, simulation, generator);
                simulation.advance(0.02);
            }
            if (second > WARM_UP_SECONDS) {
                waiting.push(
                    simulation
                        .getVehicles()
                        .filter(
                            ({ path, speed }) =>
                                path !== null &&
                                approachLaneIds.has(path.id) &&
                                speed < 0.5,
                        ).length,
                );
            }
        }
        session.updateCompletedTrips(simulation);
        const queued: number = waiting.filter((count) => count >= 4).length;

        expect(network.trafficSignalControllers ?? []).toEqual([]);
        expect(approachLaneIds.size).toBe(4);
        expect(queued / waiting.length).toBeGreaterThan(0.5);
        expect(session.getSnapshot().completedTrips).toBeGreaterThan(60);
        expect(simulation.getTrafficDiagnostics().deadlockedVehicleIds).toEqual(
            [],
        );
    }, 180_000);
});

function createSimulation(): VehicleSimulation {
    return new VehicleSimulation(graph, null, {
        approachControls: network.markingConfiguration?.approachControls,
        trafficSigns: network.trafficSigns,
    });
}

function createRectangle(
    halfWidth: number,
    halfDepth: number,
): readonly RoadPoint[] {
    return [
        { x: -halfWidth, z: -halfDepth },
        { x: halfWidth, z: -halfDepth },
        { x: halfWidth, z: halfDepth },
        { x: -halfWidth, z: halfDepth },
    ];
}
