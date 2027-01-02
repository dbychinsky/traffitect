import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { getRoadMaximumPavementOffset } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import {
    doConvexShapesOverlap,
    overlapsRoad,
} from '#/roadService/roadsidePlacement';
import { ROADSIDE_WIDTHS } from '#/roads/sidewalkTypes';
import { ROAD_SIDEWALK_WIDTH } from '#/scene/roads/roadsideRenderGeometry';
import { LOCAL_BUSINESS_KINDS } from '#/scenery/localBusinessLayout';
import { resolveParkingPlaces } from '#/scenery/parking';
import {
    getSceneryPolygon,
    getSceneryFootprint,
    isBuilding,
    type SceneryObject,
} from '#/scenery/scenery';
import { getUsedPolygons } from '#/scenery/siteGround';
import { editTurnLanes } from '#/state/turnLaneEditing';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { resolveParkingAccess } from '#/traffic/parking/parkingAccess';
import { findShortestRoute } from '#/traffic/routing/routeFinder';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { ScenarioTrafficDemandSession } from '#/traffic/vehicles/scenarioTrafficDemandSession';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';
import { upgradeRoadSection } from '#/state/roadUpgrade';

const graph = buildLaneGraph(NEW_TOWN.initialNetwork);
/** The two streets with houses run along these lines. */
const RESIDENTIAL_STREETS = [
    { id: 'maple-1', z: 23.2 },
    { id: 'birch-1', z: 38.8 },
] as const;

/** Houses stand on streets of their own, away from the central axes. */
const isHouse = ({ kind }: SceneryObject): boolean => kind === 'detached-house';

describe('New Town', () => {
    it('keeps buildings clear of roads and each other', () => {
        const buildings = NEW_TOWN.initialScenery.filter(isBuilding);
        // Bounds of neighbours may share open ground, but never ground in use.
        const shapes = buildings.map(getUsedPolygons);

        buildings.forEach((building, index) => {
            expect(
                !overlapsRoad(
                    NEW_TOWN.initialNetwork,
                    building,
                    getSceneryFootprint(building),
                ),
                building.id,
            ).toBe(true);
            expect(
                shapes
                    .slice(index + 1)
                    .flat()
                    .some((shape) =>
                        shapes[index].some((own) =>
                            doConvexShapesOverlap(own, shape),
                        ),
                    ),
                building.id,
            ).toBe(false);
        });
    });

    // Where two five-lane streets have their third lane at the same corner, the
    // round sidewalk needs a little of the lawn there.
    it.each([
        ['four-lane', 'four-lane'],
        ['asymmetric-2-forward-3-backward', 'four-lane'],
        ['asymmetric-3-forward-2-backward', 'four-lane'],
        ['four-lane', 'asymmetric-2-forward-3-backward'],
        ['four-lane', 'asymmetric-3-forward-2-backward'],
    ] as const)('leaves room for %s and %s streets', (main, central) => {
        const widened: RoadNetwork = {
            ...NEW_TOWN.initialNetwork,
            segments: NEW_TOWN.initialNetwork.segments.map((segment) =>
                /^(central|main|maple|birch)-/.test(segment.id)
                    ? {
                          ...segment,
                          profile: segment.id.startsWith('main')
                              ? main
                              : central,
                      }
                    : segment,
            ),
        };

        expect(
            NEW_TOWN.initialScenery
                .filter(isBuilding)
                .filter((building) =>
                    overlapsRoad(
                        widened,
                        building,
                        getSceneryFootprint(building),
                    ),
                )
                .map(({ id }) => id),
        ).toEqual([]);
    });

    it('has building sites close to the sidewalk of the widest street', () => {
        const reserve: number =
            getRoadMaximumPavementOffset('asymmetric-3-forward-2-backward') +
            ROAD_SIDEWALK_WIDTH;

        // The streets run along the axes through the centre.
        for (const building of NEW_TOWN.initialScenery.filter(
            (object) => isBuilding(object) && !isHouse(object),
        )) {
            const nearestZ: number = Math.min(
                ...getSceneryPolygon(building).map(({ z }) => Math.abs(z)),
            );
            // A right-turn lane widens the street before these sites.
            const isBesideTurnLane: boolean = [
                'family-restaurant-2',
                'fire-station-1',
                'police-station-1',
            ].includes(building.id);

            expect(nearestZ, building.id).toBeGreaterThanOrEqual(reserve);
            expect(nearestZ, building.id).toBeLessThan(
                reserve + (isBesideTurnLane ? 0.45 : 0.15),
            );
        }
    });

    it.each([-4, 4])(
        'leaves room for both turn lanes of a four-lane street at x = %s',
        (x) => {
            const { initialNetwork, initialScenery } = NEW_TOWN;
            let network: RoadNetwork = {
                ...initialNetwork,
                segments: initialNetwork.segments.map((segment) =>
                    segment.id.startsWith('main')
                        ? { ...segment, profile: 'four-lane' }
                        : segment,
                ),
            };

            for (const side of ['left', 'right'] as const) {
                const result = editTurnLanes(
                    network,
                    { x, z: 0 },
                    side,
                    initialScenery,
                );
                expect(result.rejection).toBeNull();
                network = result.network ?? network;
            }
        },
    );

    it('has houses along two residential streets behind the fire station', () => {
        const houses = NEW_TOWN.initialScenery.filter(isHouse);
        const reserve: number =
            getRoadMaximumPavementOffset('asymmetric-3-forward-2-backward') +
            ROADSIDE_WIDTHS.residential;

        expect(houses).toHaveLength(16);
        // The corner lots leave room for the widest Central Avenue.
        expect(
            Math.max(
                ...houses.flatMap((house) =>
                    getSceneryPolygon(house).map(({ x }) => x),
                ),
            ),
        ).toBeLessThan(
            -getRoadMaximumPavementOffset('asymmetric-3-forward-2-backward') -
                ROAD_SIDEWALK_WIDTH,
        );
        for (const { id, z: streetZ } of RESIDENTIAL_STREETS) {
            const street = NEW_TOWN.initialNetwork.segments.find(
                (segment) => segment.id === id,
            );
            expect(street?.sidewalkType, id).toBe('residential');
            for (const side of [-1, 1]) {
                const row = houses.filter(
                    ({ position }) =>
                        Math.abs(position.z - streetZ) < 6 &&
                        Math.sign(position.z - streetZ) === side,
                );

                expect(row, id).toHaveLength(4);
                for (const house of row) {
                    const front: number = Math.min(
                        ...getSceneryPolygon(house).map(({ z }) =>
                            Math.abs(z - streetZ),
                        ),
                    );
                    // The lot leaves room for the widest road and sidewalk.
                    expect(front - reserve, house.id).toBeGreaterThanOrEqual(0);
                    expect(front - reserve, house.id).toBeLessThan(0.15);
                }
            }
            for (const profile of [
                'four-lane',
                'asymmetric-3-forward-2-backward',
            ] as const) {
                expect(
                    upgradeRoadSection(
                        NEW_TOWN.initialNetwork,
                        { x: -12, z: streetZ },
                        profile,
                        NEW_TOWN.initialScenery,
                    ).rejection,
                    `${id} ${profile}`,
                ).toBeNull();
            }
            expect(
                findShortestRoute(
                    graph,
                    { distance: 0, laneId: 'highway-south-1:forward:1' },
                    { distance: 1, laneId: `${id}:forward:0` },
                ).success,
                id,
            ).toBe(true);
        }
    });

    it('builds every design of a house once on the newer street', () => {
        const variants: readonly number[] = NEW_TOWN.initialScenery
            .filter(
                (object) =>
                    isHouse(object) &&
                    object.position.z > RESIDENTIAL_STREETS[0].z + 6,
            )
            .map(({ variant }) => variant);

        expect([...variants].sort((a, b) => a - b)).toEqual([
            4, 5, 6, 7, 8, 9, 10, 11,
        ]);
    });

    it('mixes the small businesses along both sides of Main Street', () => {
        const kinds: ReadonlySet<string> = new Set(LOCAL_BUSINESS_KINDS);
        const businesses = NEW_TOWN.initialScenery.filter(({ kind }) =>
            kinds.has(kind),
        );
        const twins = businesses.flatMap((first, index) =>
            businesses
                .slice(index + 1)
                .filter(({ kind }) => kind === first.kind)
                .map((second) => [first, second] as const),
        );

        expect(new Set(businesses.map(({ kind }) => kind))).toEqual(kinds);
        expect(
            businesses.filter(({ position }) => position.z < 0),
        ).toHaveLength(businesses.length / 2);
        for (const [first, second] of twins) {
            expect(first.variant).not.toBe(second.variant);
            expect(
                Math.abs(first.position.x - second.position.x),
            ).toBeGreaterThan(8);
        }
    });

    it('lets cars from the highway reach every parking place', () => {
        const places = resolveParkingPlaces(NEW_TOWN.initialScenery);

        expect([...places.keys()].sort()).toEqual(
            NEW_TOWN.trafficLocations
                .flatMap(({ parkingIds = [] }) => parkingIds)
                .sort(),
        );
        expect(places.size).toBe(11);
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

    it('has marked and ordinary spaces at every parking', () => {
        const places = resolveParkingPlaces(NEW_TOWN.initialScenery);

        for (const { parkingIds = [] } of NEW_TOWN.trafficLocations) {
            for (const id of parkingIds) {
                const marks = places
                    .get(id)
                    ?.spaces.map(({ isAccessible }) => isAccessible === true);

                expect(marks, id).toContain(true);
                expect(marks, id).toContain(false);
            }
        }
    });

    it.each([
        'department-store-1',
        'medical-center-1',
        'police-station-1',
        'pharmacy-1',
        'grocery-store-1',
        'hardware-store-1',
    ])(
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
