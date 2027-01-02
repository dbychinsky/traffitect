import { isResidentialRoadsideNear } from '#/roads/roadsideClearance';
import { getRoadLayout } from '#/roadService/roadsidePlacement';
import { SIDEWALK_WIDTH } from '#/roads/sidewalkTypes';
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
import { findTerritoryConflict, getSceneryRole } from '#/scenery/territory';

describe('territory rules', () => {
    it('uses the width of the rendered sidewalk', () => {
        expect(SIDEWALK_WIDTH).toBe(ROAD_SIDEWALK_WIDTH);
    });

    it.each([
        ['medical-center', 'permanent'],
        ['footpath', 'functional'],
        ['round-tree', 'adaptable'],
        ['street-lamp', 'adaptable'],
    ] as const)('treats %s as %s', (kind, role) => {
        expect(getSceneryRole(kind)).toBe(role);
    });

    it('protects a building and the sidewalk before it', () => {
        // The front of the center lies at z = -3, and the road is 1.25 wide.
        const center = createObject('medical-center');

        expect(findConflict(center, -3.4)).toBe('blocked-by-building');
        expect(findConflict(center, -3.8)).toBe('no-pedestrian-passage');
        expect(findConflict(center, -4)).toBeNull();
        expect(findConflict(center, -30)).toBeNull();
    });

    it('protects the parking of a larger site', () => {
        // The parking of the shopping center lies far behind the building.
        const center = createObject('department-store');

        expect(findConflict(center, 3.5)).toBe('blocked-by-site');
        expect(findConflict(center, -1.5)).toBe('blocked-by-building');
    });

    it('lets roads take landscaping and the ends of paths', () => {
        for (const kind of ['round-tree', 'street-lamp', 'footpath'] as const) {
            expect(findConflict(createObject(kind), 0), kind).toBeNull();
        }
    });

    it('protects a building beside the transition to a wider road', () => {
        // The wide road ends before the center, and its taper passes it.
        const center = createObject('medical-center');
        const roads = (profile: RoadProfile): RoadNetwork =>
            (
                [
                    [-30, 5.8, 'two-lane'],
                    [5.8, 23, profile],
                ] as const
            ).reduce<RoadNetwork>((network, [start, end, roadProfile]) => {
                const result = insertRoadSegment(
                    network,
                    network.nodes.find(({ point }) => point.x === start)?.id ??
                        null,
                    { x: start, z: -4 },
                    null,
                    { x: end, z: -4 },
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
            findTerritoryConflict(before, after, changed, [center])?.reason,
        ).toBe('blocked-by-building');
    });

    it('does not treat a distant join as a part of a residential street', () => {
        const roads = (
            [
                [-30, 0, 0, 'two-lane', undefined],
                [0, 30, 0, 'four-lane', undefined],
                [-30, 30, 60, 'two-lane', 'residential'],
            ] as const
        ).reduce<RoadNetwork>((network, [startX, endX, z, profile, type]) => {
            const result = insertRoadSegment(
                network,
                network.nodes.find(
                    ({ point }) => point.x === startX && point.z === z,
                )?.id ?? null,
                { x: startX, z },
                null,
                { x: endX, z },
                profile,
                type,
            );
            if (!result.success) throw new Error(result.error);

            return result.network;
        }, createRoadNetwork());
        const layout = getRoadLayout(roads);

        expect(isResidentialRoadsideNear(layout, { x: 0, z: 0.9 }, 0)).toBe(
            false,
        );
        expect(isResidentialRoadsideNear(layout, { x: 0, z: 60.9 }, 0)).toBe(
            true,
        );
    });

    it('ignores a conflict that existed before', () => {
        const center = createObject('medical-center');
        const network = build(createRoadNetwork(), -3.4).network;
        const changed = build(network, -5.9, 'two-lane');

        expect(
            findTerritoryConflict(network, changed.network, changed.segments, [
                center,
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
