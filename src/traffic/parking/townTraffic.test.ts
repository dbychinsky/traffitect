import { describe, expect, it } from 'vitest';
import type { ScenarioTrafficRelationship } from '#/gameplay/scenarioTraffic';
import { changeRoadSectionProfile, type RoadNetwork } from '#/roads/network';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    HIGHWAY_TO_SHOP,
    HOME_TO_HIGHWAY,
    HOME_TO_SHOP,
    SMALL_TOWN_LOCATIONS,
    SMALL_TOWN_NETWORK,
    SMALL_TOWN_PLACES,
} from '#/traffic/parking/smallTown.fixture';
import { resolveParkingAccess } from '#/traffic/parking/parkingAccess';
import {
    getCarId,
    hasAccessiblePermit,
    TownTraffic,
    type TownTripResult,
} from '#/traffic/parking/townTraffic';
import { AutomaticTrafficGenerator } from '#/traffic/vehicles/automaticTrafficGenerator';
import { VehicleSimulation } from '#/traffic/vehicles/vehicleSimulation';

const STEP_SECONDS: number = 0.02;
const HOME_CAR_IDS: readonly string[] = ['home-car-1', 'home-car-2'];

describe('TownTraffic', () => {
    it('parks one car in every space of a home', () => {
        const { getCars } = createTown();

        expect(getCars().map(({ id }) => id)).toEqual(HOME_CAR_IDS);
        expect(getCars().map(({ position }) => position)).toEqual(
            SMALL_TOWN_PLACES.get('home')?.spaces.map(
                ({ pose }) => pose.position,
            ),
        );
    });

    it('drives a car to the shop and back to its home', () => {
        const town = createTown();
        const start = town.getCars();
        const result = town.startTrip(HOME_TO_SHOP);
        if (result.status !== 'started') throw new Error(result.status);
        const carId = getCarId(result.vehicle.id);
        const isParkedAtShop = (): boolean =>
            town
                .getCars()
                .some(
                    ({ id, position }) =>
                        id === carId && (position?.x ?? 0) > 18,
                );

        expect(town.runUntil(isParkedAtShop, 90)).toBe(true);
        expect(town.completed).toEqual([HOME_TO_SHOP.id]);
        expect(
            town.runUntil(
                () =>
                    town.completed.length === 2 &&
                    town.getCars().every(({ id }) => HOME_CAR_IDS.includes(id)),
                200,
            ),
        ).toBe(true);
        town.runUntil(() => false, 5);
        expect(sortById(town.getCars())).toEqual(sortById(start));
    });

    it('shows a car without jumps between the space and the road', () => {
        const town = createTown();
        town.startTrip(HOME_TO_SHOP);
        const previous = new Map(
            town.getCars().map(({ id, position }) => [getCarId(id), position]),
        );

        town.runUntil(() => {
            for (const { id, position } of town.getCars()) {
                const last = previous.get(getCarId(id));
                if (last && position) {
                    expect(
                        Math.hypot(position.x - last.x, position.z - last.z),
                        id,
                    ).toBeLessThan(0.15);
                }
                previous.set(getCarId(id), position);
            }
            return false;
        }, 60);
    });

    it('reaches a driveway beside a transition of the road width', () => {
        const town = createTown();
        // The home lies in front of the wide road, where lanes open and end.
        const wide = changeRoadSectionProfile(
            SMALL_TOWN_NETWORK,
            'street',
            { x: -14, z: 0 },
            'four-lane',
        );
        if (!wide.success) throw new Error(wide.error);
        town.replaceNetwork(wide.network);
        const access = resolveParkingAccess(
            wide.network,
            buildLaneGraph(wide.network),
            SMALL_TOWN_PLACES.get('home')!,
        );
        expect(
            [...access.arrivals, ...access.departures].some(
                ({ approach }) => approach.length > 0,
            ),
        ).toBe(true);
        for (const { pose } of [...access.arrivals, ...access.departures]) {
            expect(Math.abs(pose.position.x + 20)).toBeLessThan(1.5);
        }

        expect(town.startTrip(HOME_TO_SHOP).status).toBe('started');
        const previous = new Map(
            town.getCars().map(({ id, position }) => [getCarId(id), position]),
        );
        let longestStep: number = 0;
        const isBack: boolean = town.runUntil(() => {
            for (const { id, position } of town.getCars()) {
                const last = previous.get(getCarId(id));
                if (last && position) {
                    longestStep = Math.max(
                        longestStep,
                        Math.hypot(position.x - last.x, position.z - last.z),
                    );
                }
                previous.set(getCarId(id), position);
            }
            return (
                town.completed.length === 2 &&
                town.getCars().every(({ id }) => HOME_CAR_IDS.includes(id))
            );
        }, 250);

        expect(isBack).toBe(true);
        expect(longestStep).toBeLessThan(0.15);
    });

    it('has no more trips than cars', () => {
        const town = createTown();

        expect(town.startTrip(HOME_TO_SHOP).status).toBe('started');
        // The second car waits until the first one has left the driveway.
        expect(town.startTrip(HOME_TO_SHOP).status).not.toBe('started');
        town.runUntil(() => false, 8);
        expect(town.startTrip(HOME_TO_SHOP).status).toBe('started');
        town.runUntil(() => false, 8);
        expect(town.startTrip(HOME_TO_SHOP).status).toBe('unavailable');
        expect(town.getCars()).toHaveLength(2);
    });

    it('lets visitors come from the highway and leave the map again', () => {
        const town = createTown();
        const result = town.startTrip(HIGHWAY_TO_SHOP);
        if (result.status !== 'started') throw new Error(result.status);

        expect(result.vehicle.position?.x).toBeCloseTo(-40, 1);
        expect(town.getCars()).toHaveLength(3);
        expect(town.runUntil(() => town.completed.length === 2, 250)).toBe(
            true,
        );
        expect(town.getCars().map(({ id }) => id)).toEqual(HOME_CAR_IDS);
    });

    it('brings a resident back from outside the map', () => {
        const town = createTown();

        expect(town.startTrip(HOME_TO_HIGHWAY).status).toBe('started');
        expect(town.runUntil(() => town.getCars().length === 1, 60)).toBe(true);
        expect(town.runUntil(() => town.completed.length === 2, 200)).toBe(
            true,
        );
        expect(town.getCars()).toHaveLength(2);
    });

    it('returns a car to its home when the road disappears', () => {
        const town = createTown();
        town.startTrip(HOME_TO_SHOP);
        town.runUntil(() => false, 8);
        town.replaceNetwork({ nodes: [], segments: [] });
        town.runUntil(() => false, 1);

        expect(town.getCars().map(({ id }) => id)).toEqual(HOME_CAR_IDS);
        expect(town.startTrip(HOME_TO_SHOP).status).toBe('unavailable');
    });

    it('repeats the same trips after a reset', () => {
        const run = (town: ReturnType<typeof createTown>): unknown => {
            town.startTrip(HOME_TO_SHOP);
            town.runUntil(() => false, 30);
            town.startTrip(HIGHWAY_TO_SHOP);
            town.runUntil(() => false, 60);
            return town.getCars();
        };
        const town = createTown();
        const first = run(town);
        town.reset();

        expect(town.getCars().map(({ id }) => id)).toEqual(HOME_CAR_IDS);
        expect(run(town)).toEqual(first);
        expect(run(createTown())).toEqual(first);
    });
});

describe('accessible parking spaces', () => {
    it.each([1, 5, 2024])(
        'gives about one car of twenty a permit with seed %i',
        (seed) => {
            const count: number = 4000;
            const permits: number = Array.from(
                { length: count },
                (_, index) => `visitor-${index + 1}`,
            ).filter((id) => hasAccessiblePermit(id, seed)).length;

            expect(permits / count).toBeGreaterThan(0.035);
            expect(permits / count).toBeLessThan(0.065);
        },
    );

    it('keeps marked spaces free from cars without a permit', () => {
        const seed: number = findSeed(false);
        // All spaces of this shop are marked.
        const town = createTown({ markedCount: 3, seed });

        for (let attempt: number = 0; attempt < 200; attempt += 1) {
            expect(town.startTrip(HIGHWAY_TO_SHOP).status).toBe('unavailable');
        }
        expect(town.getCars()).toHaveLength(HOME_CAR_IDS.length);
    });

    it('sends a car with a permit to the marked space', () => {
        const town = createTown({ markedCount: 1, seed: findSeed(true) });
        const marked = SMALL_TOWN_PLACES.get('shop')?.spaces[0].pose.position;
        expect(town.startTrip(HIGHWAY_TO_SHOP).status).toBe('started');

        expect(
            town.runUntil(
                () =>
                    town
                        .getCars()
                        .some(
                            ({ id, position }) =>
                                id === 'visitor-1' &&
                                position?.x === marked?.x &&
                                position?.z === marked?.z,
                        ),
                120,
            ),
        ).toBe(true);
    });

    it('lets a car with a permit use an ordinary space', () => {
        const town = createTown({ markedCount: 0, seed: findSeed(true) });

        expect(town.startTrip(HIGHWAY_TO_SHOP).status).toBe('started');
    });
});

/** Returns a seed for which the first visitor has a permit or has none. */
function findSeed(hasPermit: boolean): number {
    let seed: number = 1;
    while (hasAccessiblePermit('visitor-1', seed) !== hasPermit) seed += 1;

    return seed;
}

function createPlaces(markedCount: number): typeof SMALL_TOWN_PLACES {
    return new Map(
        [...SMALL_TOWN_PLACES].map(([id, place]) => [
            id,
            {
                ...place,
                spaces: place.spaces.map((space, index) => ({
                    ...space,
                    isAccessible: id === 'shop' && index < markedCount,
                })),
            },
        ]),
    );
}

function createTown({
    markedCount = 0,
    seed = 5,
}: { readonly markedCount?: number; readonly seed?: number } = {}) {
    let graph = buildLaneGraph(SMALL_TOWN_NETWORK);
    let simulation = new VehicleSimulation(graph);
    let generator = new AutomaticTrafficGenerator(graph);
    const town = new TownTraffic(SMALL_TOWN_NETWORK, graph, {
        locations: SMALL_TOWN_LOCATIONS,
        places: createPlaces(markedCount),
        seed,
    });
    const completed: string[] = [];

    return {
        completed,
        getCars: () => town.getDisplayedVehicles(simulation.getVehicles()),
        replaceNetwork(network: RoadNetwork): void {
            graph = buildLaneGraph(network);
            simulation = new VehicleSimulation(graph);
            generator = new AutomaticTrafficGenerator(graph);
            town.updateNetwork(network, graph);
        },
        reset(): void {
            simulation = new VehicleSimulation(graph);
            generator = new AutomaticTrafficGenerator(graph);
            completed.length = 0;
            town.reset();
        },
        runUntil(isDone: () => boolean, seconds: number): boolean {
            for (
                let step: number = 0;
                step < seconds / STEP_SECONDS;
                step += 1
            ) {
                town.startReturnTrips(simulation, generator);
                simulation.advance(STEP_SECONDS);
                completed.push(...town.update(simulation, STEP_SECONDS));
                if (isDone()) return true;
            }
            return false;
        },
        startTrip: (
            relationship: ScenarioTrafficRelationship,
        ): TownTripResult =>
            town.startTrip(relationship, simulation, generator),
    };
}

function sortById<Item extends { readonly id: string }>(
    items: readonly Item[],
): readonly Item[] {
    return [...items].sort((first, second) =>
        first.id.localeCompare(second.id),
    );
}
