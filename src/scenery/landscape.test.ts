import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { PINE_CREEK } from '#/gameplay/pineCreek';
import type { RoadProfile } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { doesCircleIntersectRenderedPavement } from '#/roads/roadPavement';
import {
    doConvexShapesOverlap,
    getRoadLayout,
} from '#/roadService/roadsidePlacement';
import { getDepotLotPolygon } from '#/roadService/depot';
import { resolveLandscape } from '#/scenery/landscape';
import {
    getSceneryPolygon,
    SCENERY_KINDS,
    type SceneryObject,
} from '#/scenery/scenery';
import { getSceneryRole, SIDEWALK_WIDTH } from '#/scenery/territory';

const { initialNetwork, initialScenery } = NEW_TOWN;

describe('resolveLandscape', () => {
    it.each([
        ['New Town', NEW_TOWN],
        ['Pine Creek', PINE_CREEK],
    ])('keeps every object of %s and adds greenery', (_, scenario) => {
        const objects = resolveLandscape(
            scenario.initialScenery,
            scenario.initialNetwork,
        );
        const added = getAdded(objects, scenario.initialScenery);

        expect(objects.slice(0, scenario.initialScenery.length)).toEqual(
            scenario.initialScenery,
        );
        expect(added.length).toBeGreaterThan(15);
        for (const kind of ['shrub', 'street-lamp']) {
            expect(added.some((object) => object.kind === kind)).toBe(true);
        }
        // Lone benches and round flower beds on the grass looked out of place.
        expect(
            added.some(({ kind }) => kind === 'bench' || kind === 'flower-bed'),
        ).toBe(false);
        expect(new Set(objects.map(({ id }) => id)).size).toBe(objects.length);
    });

    it('keeps the lot and the driveways of a depot free', () => {
        const depot = {
            id: 'depot-1',
            position: { x: -56, z: -4 },
            rotationRadians: Math.PI,
            vehicles: [],
        };
        const tree: SceneryObject = {
            id: 'tree-1',
            kind: 'round-tree',
            position: { x: -56, z: -4 },
            rotationRadians: 0,
            variant: 0,
        };

        expect(resolveLandscape([tree], initialNetwork)).toEqual([tree]);
        expect(resolveLandscape([tree], initialNetwork, [depot])).toEqual([]);
        // The depot takes the greenery beside the restaurant.
        const nearSite = { ...depot, position: { x: -48.6, z: -4.6 } };
        const lot = getDepotLotPolygon(nearSite);
        const added = (depots: readonly (typeof depot)[]) =>
            getAdded(
                resolveLandscape(initialScenery, initialNetwork, depots),
                initialScenery,
            ).filter((object) =>
                doConvexShapesOverlap(getSceneryPolygon(object), lot),
            );
        expect(added([]).length).toBeGreaterThan(0);
        expect(added([nearSite])).toEqual([]);
    });

    it('gives the same result for equal maps', () => {
        expect(
            resolveLandscape(
                structuredClone(initialScenery),
                structuredClone(initialNetwork),
            ),
        ).toEqual(resolveLandscape(initialScenery, initialNetwork));
    });

    it('plants shrubs around the diner', () => {
        const objects = resolveLandscape(initialScenery, initialNetwork);
        const restaurant = objects.filter(({ id }) =>
            id.startsWith('family-restaurant-2:'),
        );
        expect(restaurant.some(({ kind }) => kind === 'shrub')).toBe(true);
    });

    it('does not add decorative street lamps around grocery stores', () => {
        const objects = resolveLandscape(initialScenery, initialNetwork);
        const plants = objects.filter(({ id }) =>
            id.startsWith('grocery-store-'),
        );
        expect(plants.some(({ kind }) => kind === 'shrub')).toBe(true);
        expect(plants.some(({ kind }) => kind === 'street-lamp')).toBe(false);
    });

    it.each([
        'two-lane',
        'four-lane',
        'asymmetric-2-forward-3-backward',
        'asymmetric-3-forward-2-backward',
    ] as const)('keeps streets, sites, and paths free beside %s', (profile) => {
        const network = widen(profile);
        const objects = resolveLandscape(initialScenery, network);
        const layout = getRoadLayout(network);
        const others = initialScenery.filter(
            ({ kind }) => getSceneryRole(kind) !== 'adaptable',
        );

        // Buildings, driveways, and paths never change.
        expect(objects).toEqual(expect.arrayContaining([...others]));
        for (const object of objects.filter(isUpright)) {
            expect(
                doesCircleIntersectRenderedPavement(
                    layout,
                    object.position,
                    SIDEWALK_WIDTH,
                ),
                object.id,
            ).toBe(false);
        }
        for (const object of getAdded(objects, initialScenery)) {
            expect(
                others.filter((other) =>
                    doConvexShapesOverlap(
                        getSceneryPolygon(other),
                        getTrunk(object),
                    ),
                ),
                object.id,
            ).toEqual([]);
        }
    });

    it('gives land to a wider street and returns when it is narrow', () => {
        const before = resolveLandscape(initialScenery, initialNetwork);
        const during = resolveLandscape(
            initialScenery,
            widen('asymmetric-3-forward-2-backward'),
        );

        expect(during.length).toBeLessThan(before.length);
        expect(resolveLandscape(initialScenery, widen('two-lane'))).toEqual(
            before,
        );
    });
});

function widen(profile: RoadProfile): RoadNetwork {
    return {
        ...initialNetwork,
        segments: initialNetwork.segments.map((segment) =>
            segment.profile === 'two-lane' ? { ...segment, profile } : segment,
        ),
    };
}

function getAdded(
    objects: readonly SceneryObject[],
    original: readonly SceneryObject[],
): readonly SceneryObject[] {
    const ids = new Set(original.map(({ id }) => id));

    return objects.filter(({ id }) => !ids.has(id));
}

function isUpright({ kind }: SceneryObject): boolean {
    return (
        getSceneryRole(kind) === 'adaptable' &&
        SCENERY_KINDS[kind].category !== 'ground'
    );
}

function getTrunk({ position: { x, z } }: SceneryObject) {
    return [
        { x: x - 0.05, z: z - 0.05 },
        { x: x + 0.05, z: z - 0.05 },
        { x: x + 0.05, z: z + 0.05 },
        { x: x - 0.05, z: z + 0.05 },
    ];
}
