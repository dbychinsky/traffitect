import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import { PINE_CREEK } from '#/gameplay/pineCreek';
import type { RoadNetwork } from '#/roads/network';
import { getRoadLayout } from '#/roadService/roadsidePlacement';
import { getGroupChance, plantBlocks, plantStreets } from '#/scenery/greenery';
import type { SceneryObject } from '#/scenery/scenery';
import { createUsedLand, TOWN_REACH } from '#/scenery/usedLand';

describe('getGroupChance', () => {
    it('has groups and clearings and ends in the open meadow', () => {
        expect(getGroupChance(1, 0.9)).toBeGreaterThan(
            getGroupChance(1, 0.1) + 0.2,
        );
        expect(getGroupChance(0, 0.1)).toBeGreaterThan(getGroupChance(3, 0.1));
        expect(getGroupChance(8, 0.3)).toBeLessThan(0.1);
        expect(getGroupChance(TOWN_REACH, 1)).toBe(0);
    });
});

describe('greenery of a town', () => {
    it.each([
        ['New Town', NEW_TOWN],
        ['Pine Creek', PINE_CREEK],
    ] as const)('mixes the kinds of plants in %s', (_, scenario) => {
        const plants = collectPlants(
            scenario.initialScenery,
            scenario.initialNetwork,
        );
        const kinds = new Set(plants.map(({ kind }) => kind));

        for (const kind of [
            'shrub',
            'round-tree',
            'birch-tree',
            'maple-tree',
            'pine-tree',
        ] as const) {
            expect(kinds.has(kind), kind).toBe(true);
        }
    });

    it('has no row of evenly spaced plants along a street', () => {
        const trees = collectStreet().filter(
            ({ kind, position }) =>
                kind.endsWith('tree') && position.z > 0 && position.z < 3,
        );
        const xs = trees
            .map(({ position }) => position.x)
            .sort((a, b) => a - b);
        const gaps = xs.slice(1).map((x, index) => x - xs[index]);

        expect(trees.length).toBeGreaterThan(5);
        expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(1);
        expect(
            new Set(trees.map(({ position }) => position.z.toFixed(2))).size,
        ).toBeGreaterThan(trees.length / 2);
    });

    it('keeps street trees in place when a junction splits the street', () => {
        const before = collectStreet();
        const { initialNetwork } = NEW_TOWN;
        const [segment] = initialNetwork.segments.filter(({ id }) =>
            id.startsWith('main'),
        );
        const start = initialNetwork.nodes.find(
            ({ id }) => id === segment.startNodeId,
        );
        const end = initialNetwork.nodes.find(
            ({ id }) => id === segment.endNodeId,
        );
        if (start === undefined || end === undefined) {
            throw new Error('Expected a street.');
        }
        const split: RoadNetwork = {
            ...initialNetwork,
            nodes: [
                ...initialNetwork.nodes,
                {
                    id: 'split',
                    point: {
                        x: (start.point.x + end.point.x) / 2,
                        z: (start.point.z + end.point.z) / 2,
                    },
                },
            ],
            segments: initialNetwork.segments.flatMap((other) =>
                other === segment
                    ? [
                          { ...other, endNodeId: 'split' },
                          { ...other, id: 'half', startNodeId: 'split' },
                      ]
                    : [other],
            ),
        };

        expect(new Set(collectStreet(split).map(toKey))).toEqual(
            new Set(before.map(toKey)),
        );
    });
});

function toKey({ id, position }: SceneryObject): string {
    return `${id}@${position.x.toFixed(4)},${position.z.toFixed(4)}`;
}

function collectStreet(
    network: RoadNetwork = NEW_TOWN.initialNetwork,
): readonly SceneryObject[] {
    const plants: SceneryObject[] = [];
    plantStreets(
        getRoadLayout(network),
        createUsedLand(NEW_TOWN.initialScenery),
        (object) => {
            plants.push(object);
            return true;
        },
    );

    return plants;
}

function collectPlants(
    scenery: readonly SceneryObject[],
    network: RoadNetwork,
): readonly SceneryObject[] {
    const land = createUsedLand(scenery);
    const plants: SceneryObject[] = [];
    const place = (object: SceneryObject): boolean => {
        if (!land.isOpen(object.position, 0.3)) return false;
        plants.push(object);
        return true;
    };
    plantStreets(getRoadLayout(network), land, place);
    plantBlocks(land, place);

    return plants;
}
