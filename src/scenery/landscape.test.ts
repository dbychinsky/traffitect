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
        for (const kind of ['bench', 'flower-bed', 'shrub', 'street-lamp']) {
            expect(added.some((object) => object.kind === kind)).toBe(true);
        }
        expect(new Set(objects.map(({ id }) => id)).size).toBe(objects.length);
    });

    it('gives the same result for equal maps', () => {
        expect(
            resolveLandscape(
                structuredClone(initialScenery),
                structuredClone(initialNetwork),
            ),
        ).toEqual(resolveLandscape(initialScenery, initialNetwork));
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
