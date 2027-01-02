import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import type { RoadProfile } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { doesCircleIntersectRenderedPavement } from '#/roads/roadPavement';
import {
    doConvexShapesOverlap,
    getRoadLayout,
} from '#/roadService/roadsidePlacement';
import { getDepotLotPolygon } from '#/roadService/depot';
import { toMapPoint } from '#/roadService/mapPose';
import { resolveLandscape } from '#/scenery/landscape';
import {
    getSceneryPolygon,
    isBuilding,
    type SceneryObject,
} from '#/scenery/scenery';
import { getUsedAreas } from '#/scenery/siteGround';
import { SIDEWALK_WIDTH } from '#/roads/sidewalkTypes';
import { getSceneryRole } from '#/scenery/territory';

const { initialNetwork, initialScenery } = NEW_TOWN;

describe('resolveLandscape', () => {
    it('keeps every object of the town and adds greenery', () => {
        const objects = resolveLandscape(initialScenery, initialNetwork);
        const added = getAdded(objects, initialScenery);

        expect(objects.slice(0, initialScenery.length)).toEqual(initialScenery);
        expect(added.length).toBeGreaterThan(475);
        // More instances would cost too much on a large map.
        expect(added.length).toBeLessThan(1200);
        for (const kind of ['shrub', 'street-lamp']) {
            expect(added.some((object) => object.kind === kind)).toBe(true);
        }
        expect(new Set(objects.map(({ id }) => id)).size).toBe(objects.length);
    });

    it('leaves a map without buildings empty', () => {
        expect(resolveLandscape([], initialNetwork)).toEqual([]);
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
            ).filter((object) => doConvexShapesOverlap(getTrunk(object), lot));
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

    it('grows across the edges of the sites', () => {
        const added = getAdded(
            resolveLandscape(initialScenery, initialNetwork),
            initialScenery,
        );
        const sites = initialScenery.filter(isBuilding);
        const inside = added.filter((object) =>
            sites.some((site) =>
                doConvexShapesOverlap(
                    getSceneryPolygon(site),
                    getTrunk(object),
                ),
            ),
        );

        expect(inside.length).toBeGreaterThan(20);
        expect(added.length - inside.length).toBeGreaterThan(inside.length);
    });

    it('keeps the fixed pattern of the land when a building is missing', () => {
        const isFar = ({ position }: SceneryObject): boolean =>
            position.x > -20;
        const complete = getAdded(
            resolveLandscape(initialScenery, initialNetwork),
            initialScenery,
        ).filter(isFar);
        const reduced = initialScenery.filter(
            ({ id }) => id !== 'local-shops-2',
        );

        expect(
            getAdded(resolveLandscape(reduced, initialNetwork), reduced).filter(
                isFar,
            ),
        ).toEqual(complete);
    });

    it('does not add decorative street lamps around grocery stores', () => {
        const store = initialScenery.find(
            ({ kind }) => kind === 'grocery-store',
        );
        if (store === undefined) throw new Error('Expected a grocery store.');
        const lamps = resolveLandscape(initialScenery, initialNetwork).filter(
            ({ kind }) => kind === 'street-lamp',
        );

        expect(lamps.length).toBeGreaterThan(5);
        expect(
            lamps.filter(
                ({ position }) =>
                    Math.abs(position.z - store.position.z) < 6 &&
                    Math.abs(position.x - store.position.x) < 3,
            ),
        ).toEqual([]);
    });

    it('has no greenery on a map without buildings', () => {
        expect(resolveLandscape([], initialNetwork)).toEqual([]);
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
                    getUsedAreas(other).some((area) =>
                        doConvexShapesOverlap(
                            [
                                toMapPoint(other, area.left, area.front),
                                toMapPoint(other, area.right, area.front),
                                toMapPoint(other, area.right, area.back),
                                toMapPoint(other, area.left, area.back),
                            ],
                            getTrunk(object),
                        ),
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
    return getSceneryRole(kind) === 'adaptable';
}

function getTrunk({ position: { x, z } }: SceneryObject) {
    return [
        { x: x - 0.05, z: z - 0.05 },
        { x: x + 0.05, z: z - 0.05 },
        { x: x + 0.05, z: z + 0.05 },
        { x: x - 0.05, z: z + 0.05 },
    ];
}
