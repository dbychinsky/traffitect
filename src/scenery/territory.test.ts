import { describe, expect, it } from 'vitest';
import { NEW_TOWN } from '#/gameplay/newTown';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import {
    createRoadNetwork,
    insertRoadSegment,
    type RoadNetwork,
} from '#/roads/network';
import { ROAD_SIDEWALK_WIDTH } from '#/scene/roads/roadsideRenderGeometry';
import type { SceneryKind, SceneryObject } from '#/scenery/scenery';
import {
    findTerritoryConflict,
    getSceneryRole,
    SIDEWALK_WIDTH,
} from '#/scenery/territory';

describe('territory rules', () => {
    it('uses the width of the rendered sidewalk', () => {
        expect(SIDEWALK_WIDTH).toBe(ROAD_SIDEWALK_WIDTH);
    });

    it.each([
        ['cottage', 'permanent'],
        ['medical-center', 'permanent'],
        ['parking-lot', 'functional'],
        ['footpath', 'functional'],
        ['round-tree', 'adaptable'],
        ['bench', 'adaptable'],
        ['park', 'adaptable'],
    ] as const)('treats %s as %s', (kind, role) => {
        expect(getSceneryRole(kind)).toBe(role);
    });

    it('protects a building and the sidewalk before it', () => {
        // The front of the shop lies at z = -1.1, and the road is 1.25 wide.
        const shop = createObject('shop');

        expect(findConflict(shop, -1.5)).toBe('blocked-by-building');
        expect(findConflict(shop, -1.9)).toBe('no-pedestrian-passage');
        expect(findConflict(shop, -2.1)).toBeNull();
        expect(findConflict(shop, -30)).toBeNull();
    });

    it('protects the parking of a larger site', () => {
        // The parking of the shopping center lies far behind the building.
        const center = createObject('department-store');

        expect(findConflict(center, 3.5)).toBe('blocked-by-site');
        expect(findConflict(center, -1.5)).toBe('blocked-by-building');
    });

    it('protects a parking without a building', () => {
        expect(findConflict(createObject('parking-lot'), 0)).toBe(
            'blocked-by-site',
        );
    });

    it('lets roads take landscaping and the ends of paths', () => {
        for (const kind of ['round-tree', 'bench', 'footpath'] as const) {
            expect(findConflict(createObject(kind), 0), kind).toBeNull();
        }
    });

    it('protects a building beside the transition to a wider road', () => {
        // The wide road ends before the shop, and its taper passes the shop.
        const shop = createObject('shop');
        const roads = (profile: RoadProfile): RoadNetwork =>
            (
                [
                    [-30, 3, 'two-lane'],
                    [3, 20, profile],
                ] as const
            ).reduce<RoadNetwork>((network, [start, end, roadProfile]) => {
                const result = insertRoadSegment(
                    network,
                    network.nodes.find(({ point }) => point.x === start)?.id ??
                        null,
                    { x: start, z: -2.1 },
                    null,
                    { x: end, z: -2.1 },
                    roadProfile,
                );
                if (!result.success) throw new Error(result.error);

                return result.network;
            }, createRoadNetwork());
        const before = roads('two-lane');
        const after = roads('four-lane');
        const changed = after.segments.filter(
            ({ profile }) => profile === 'four-lane',
        );

        expect(
            findTerritoryConflict(before, after, changed, [shop])?.reason,
        ).toBe('blocked-by-building');
    });

    it('ignores a conflict that existed before', () => {
        const shop = createObject('shop');
        const network = build(createRoadNetwork(), -1.5).network;
        const changed = build(network, -4, 'two-lane');

        expect(
            findTerritoryConflict(network, changed.network, changed.segments, [
                shop,
            ]),
        ).toBeNull();
    });

    it.each([
        'four-lane',
        'asymmetric-2-forward-3-backward',
        'asymmetric-3-forward-2-backward',
    ] as const)('allows %s streets in New Town', (profile) => {
        const { initialNetwork, initialScenery } = NEW_TOWN;
        for (const street of ['main', 'central']) {
            const segments = initialNetwork.segments.map((segment) =>
                segment.id.startsWith(street) && segment.id !== 'main-1'
                    ? { ...segment, profile }
                    : segment,
            );

            expect(
                findTerritoryConflict(
                    initialNetwork,
                    { ...initialNetwork, segments },
                    segments,
                    initialScenery,
                ),
            ).toBeNull();
        }
    });
});

function findConflict(object: SceneryObject, z: number): string | null {
    const network = createRoadNetwork();
    const changed = build(network, z);

    return (
        findTerritoryConflict(network, changed.network, changed.segments, [
            object,
        ])?.reason ?? null
    );
}

/** Builds a street along the x axis. */
function build(
    network: RoadNetwork,
    z: number,
    profile: RoadProfile = 'two-lane',
) {
    const start: RoadPoint = { x: -12, z };
    const result = insertRoadSegment(
        network,
        null,
        start,
        null,
        { x: 12, z },
        profile,
    );
    if (!result.success) throw new Error(result.error);

    return result;
}

function createObject(kind: SceneryKind): SceneryObject {
    return {
        id: kind,
        kind,
        position: { x: 0, z: 0 },
        rotationRadians: 0,
        variant: 0,
    };
}
