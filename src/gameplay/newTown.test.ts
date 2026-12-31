import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { getRoadProfileDescriptor } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import {
    doConvexShapesOverlap,
    overlapsRoad,
} from '#/roadService/roadsidePlacement';
import { resolveParkingPlaces } from '#/scenery/parking';
import {
    getSceneryPolygon,
    isBuilding,
    SCENERY_KINDS,
} from '#/scenery/scenery';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { resolveParkingAccess } from '#/traffic/parking/parkingAccess';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { ScenarioTrafficDemandSession } from '#/traffic/vehicles/scenarioTrafficDemandSession';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

const graph = buildLaneGraph(NEW_TOWN.initialNetwork);

describe('New Town', () => {
    it('keeps buildings clear of roads and each other', () => {
        const buildings = NEW_TOWN.initialScenery.filter(isBuilding);
        const shapes = buildings.map(getSceneryPolygon);

        buildings.forEach((building, index) => {
            expect(
                overlapsRoad(
                    NEW_TOWN.initialNetwork,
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

    it('leaves room for four-lane streets in every direction', () => {
        const widened: RoadNetwork = {
            ...NEW_TOWN.initialNetwork,
            segments: NEW_TOWN.initialNetwork.segments.map((segment) =>
                segment.profile === 'two-lane'
                    ? { ...segment, profile: 'four-lane' }
                    : segment,
            ),
        };

        const buildings = NEW_TOWN.initialScenery.filter(isBuilding);
        expect(
            buildings.filter((building) =>
                overlapsRoad(
                    widened,
                    building,
                    SCENERY_KINDS[building.kind].footprint,
                ),
            ),
        ).toEqual([]);

        // Trees may stand on the future sidewalk, but not on the asphalt.
        // The streets run along the axes through the centre.
        const { pavedWidth } = getRoadProfileDescriptor('four-lane');
        const onAsphalt = NEW_TOWN.initialScenery.filter(
            ({ kind, position }) =>
                SCENERY_KINDS[kind].category === 'plant' &&
                Math.min(Math.abs(position.x), Math.abs(position.z)) -
                    SCENERY_KINDS[kind].footprint.width / 2 <
                    pavedWidth / 2 - 0.001,
        );
        expect(onAsphalt.map(({ id }) => id)).toEqual([]);
    });

    it('lets cars from the highway reach every parking place', () => {
        const places = resolveParkingPlaces(NEW_TOWN.initialScenery);

        expect([...places.keys()].sort()).toEqual(
            NEW_TOWN.trafficLocations
                .flatMap(({ parkingIds = [] }) => parkingIds)
                .sort(),
        );
        expect(places.size).toBe(3);
        for (const place of places.values()) {
            const { arrivals } = resolveParkingAccess(
                NEW_TOWN.initialNetwork,
                graph,
                place,
            );

            expect(
                arrivals.some(
                    (arrival) =>
                        findShortestRoute(
                            graph,
                            {
                                distance: 0,
                                laneId: 'highway-south-1:forward:1',
                            },
                            arrival,
                        ).success,
                ),
                place.id,
            ).toBe(true);
        }
    });

    it.each(['department-store-1', 'medical-center-1', 'police-station-1'])(
        'lets visitors park at %s and leave again',
        (parkingId) => {
            const simulation = new VehicleSimulation(graph, null, {
                trafficSigns: NEW_TOWN.initialNetwork.trafficSigns,
            });
            const generator = new AutomaticTrafficGenerator(graph, {
                maximumActiveVehicleCount: 50,
                spawnIntervalSeconds: 2,
            });
            const session = new ScenarioTrafficDemandSession(
                NEW_TOWN.initialNetwork,
                graph,
                {
                    ...NEW_TOWN.trafficDemand,
                    locations: NEW_TOWN.trafficLocations.map((location) =>
                        location.id === 'commerce'
                            ? { ...location, parkingIds: [parkingId] }
                            : location,
                    ),
                    parkingPlaces: resolveParkingPlaces(
                        NEW_TOWN.initialScenery,
                    ),
                    relationships: NEW_TOWN.trafficRelationships.filter(
                        ({ destinationLocationId }) =>
                            destinationLocationId === 'commerce',
                    ),
                },
            );

            let hasVisitorLeft: boolean = false;
            for (let step: number = 0; step < 240 * 50; step += 1) {
                session.advance(0.02, simulation, generator);
                simulation.advance(0.02);
                session.updateCompletedTrips(simulation, 0.02);
                // Visitors use these parts of the highway only on their way back.
                hasVisitorLeft ||= simulation
                    .getVehicles()
                    .some(({ path }) =>
                        /^highway-(north|south)-2:/.test(path?.id ?? ''),
                    );
            }

            expect(hasVisitorLeft).toBe(true);
            expect(session.getSnapshot().completedTrips).toBeGreaterThan(5);
            expect(
                simulation.getTrafficDiagnostics().deadlockedVehicleIds,
            ).toEqual([]);
        },
        60_000,
    );

    it('has one crossing of narrow streets in the centre', () => {
        const { nodes, segments } = NEW_TOWN.initialNetwork;
        const center = nodes.find(({ id }) => id === 'center');
        const streets = segments.filter(
            ({ endNodeId, startNodeId }) =>
                startNodeId === 'center' || endNodeId === 'center',
        );

        expect(center?.point).toEqual({ x: 0, z: 0 });
        expect(streets.map(({ profile }) => profile)).toEqual(
            Array(4).fill('two-lane'),
        );
    });

    it.each([
        ['highway-south-1:forward:1', 'main-3:forward:0'],
        ['highway-north-1:forward:0', 'central-1:backward:0'],
        ['main-3:backward:0', 'highway-south-2:forward:1'],
        ['central-2:backward:0', 'highway-north-2:forward:0'],
    ])('connects %s with %s', (startLaneId, destinationLaneId) => {
        expect(
            findShortestRoute(
                graph,
                { distance: 0, laneId: startLaneId },
                { distance: 1, laneId: destinationLaneId },
            ).success,
        ).toBe(true);
    });
});
