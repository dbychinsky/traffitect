import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import {
    createBend,
    createCrossroads,
    createSidewalkChange,
    createSidewalkJunction,
    createStraightRoad,
    withSidewalks,
} from '#/assetGallery/registry/roadSamples';
import { NEW_TOWN } from '#/gameplay/newTown';
import { getRoadProfileDescriptor } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import { createRoadRenderLayout } from '#/roads/roadGeometry';
import { getJoinEdgeOffsets } from '#/roads/widening/roadTransition';
import { upgradeRoadSection } from '#/state/roadUpgrade';
import {
    RESIDENTIAL_CURB_WIDTH,
    RESIDENTIAL_SIDEWALK_OFFSET,
    ROADSIDE_WIDTHS,
    type SidewalkType,
} from '#/roads/sidewalkTypes';
import { getDrivewayAccesses } from '#/scene/roads/drivewayAccess';
import { ROAD_ELEVATION } from '#/scene/roads/roadRenderGeometry';
import {
    createRoadsideGeometry,
    ROAD_SIDEWALK_HEIGHT,
    ROADSIDE_CURB_TOP_MATERIAL_INDEX,
    ROADSIDE_FACE_MATERIAL_INDEX,
    ROADSIDE_LAWN_MATERIAL_INDEX,
    ROADSIDE_TOP_MATERIAL_INDEX,
} from '#/scene/roads/roadsideRenderGeometry';

interface Surface {
    readonly height: number;
    readonly isFacingUp: boolean;
    readonly material: number;
}

const ROAD_EDGE: number =
    getRoadProfileDescriptor('two-lane').rightBoundaryOffset;
const SIDEWALK_MIDDLE: number =
    (RESIDENTIAL_SIDEWALK_OFFSET + ROADSIDE_WIDTHS.residential) / 2;
const LAWN_MIDDLE: number =
    (RESIDENTIAL_CURB_WIDTH + RESIDENTIAL_SIDEWALK_OFFSET) / 2;

/** One horizontal triangle as x, y, and z of its corners. */
interface Triangle {
    readonly corners: readonly number[];
    readonly material: number;
}

const build = (network: RoadNetwork): readonly Triangle[] =>
    readTriangles(
        createRoadsideGeometry(createRoadRenderLayout(network), 'sidewalk'),
    );

/** Lists the horizontal triangles of the roadside. */
function readTriangles(geometry: BufferGeometry): readonly Triangle[] {
    const index = geometry.getIndex();
    const positions = geometry.getAttribute('position');
    if (index === null) return [];

    return geometry.groups
        .filter(
            ({ materialIndex }) =>
                materialIndex !== ROADSIDE_FACE_MATERIAL_INDEX,
        )
        .flatMap(({ count, materialIndex = 0, start }) =>
            Array.from({ length: count / 3 }, (_, triangle) => ({
                corners: [0, 1, 2].flatMap((corner) => {
                    const vertex: number = index.getX(
                        start + triangle * 3 + corner,
                    );

                    return [
                        positions.getX(vertex),
                        positions.getY(vertex),
                        positions.getZ(vertex),
                    ];
                }),
                material: materialIndex,
            })),
        );
}

/** Finds all horizontal surfaces of the roadside at one point of the map. */
function findSurfaces(
    triangles: readonly Triangle[],
    x: number,
    z: number,
): readonly Surface[] {
    const surfaces: Surface[] = [];
    for (const { corners, material } of triangles) {
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = corners;
        const first: number = (bx - ax) * (z - az) - (bz - az) * (x - ax);
        const second: number = (cx - bx) * (z - bz) - (cz - bz) * (x - bx);
        const third: number = (ax - cx) * (z - cz) - (az - cz) * (x - cx);
        if (
            Math.min(first, second, third) > 1e-9 ||
            Math.max(first, second, third) < -1e-9
        ) {
            surfaces.push({
                height: Math.max(ay, by, cy),
                isFacingUp: first < 0,
                material,
            });
        }
    }

    return surfaces;
}

const getMaterials = (
    triangles: readonly Triangle[],
    x: number,
    z: number,
): readonly number[] =>
    findSurfaces(triangles, x, z).map(({ material }) => material);

describe('sidewalk types beside a road', () => {
    it('stays beside a short residential road between urban sidewalks', () => {
        const straight = createStraightRoad('two-lane');
        const [road] = straight.segments;
        const length: number = 5;
        const network: RoadNetwork = {
            ...straight,
            nodes: [
                { id: 'west', point: { x: -20, z: 0 } },
                { id: 'start', point: { x: 0, z: 0 } },
                { id: 'end', point: { x: length, z: 0 } },
                { id: 'east', point: { x: 25, z: 0 } },
            ],
            segments: [
                { ...road, id: 'a', startNodeId: 'west', endNodeId: 'start' },
                {
                    ...road,
                    id: 'b',
                    startNodeId: 'start',
                    endNodeId: 'end',
                    sidewalkType: 'residential',
                },
                { ...road, id: 'c', startNodeId: 'end', endNodeId: 'east' },
            ],
        };
        const triangles = build(network);

        for (const x of [0.5, length / 2, length - 0.5]) {
            expect(getMaterials(triangles, x, ROAD_EDGE + 0.041)).toEqual([
                ROADSIDE_TOP_MATERIAL_INDEX,
            ]);
        }
    });

    it('stays behind the lawn where a residential street becomes wider', () => {
        const { network } = upgradeRoadSection(
            NEW_TOWN.initialNetwork,
            { x: -12, z: 23.2 },
            'four-lane',
            NEW_TOWN.initialScenery,
        );
        if (network === null) throw new Error('Expected a wider street.');
        const layout = createRoadRenderLayout(network);
        const triangles = build(network);
        const joins = layout.junctions.filter(({ pathPoints }) =>
            pathPoints?.every(
                ({ x, z }) => Math.abs(z - 23.2) < 0.01 && x > -23 && x < -1,
            ),
        );

        expect(joins.length).toBeGreaterThan(0);
        for (const { pathPoints, pathProfiles, transition } of joins) {
            if (pathPoints === null || pathProfiles === null) continue;
            const edges = getJoinEdgeOffsets(
                pathPoints,
                pathProfiles,
                transition,
            );
            const index: number = Math.floor(pathPoints.length / 2);
            const [from, to] = [pathPoints[index - 1], pathPoints[index]];
            const direction: number = Math.sign(to.x - from.x);

            for (const [side, edge] of [
                [-1, edges.left[index]],
                [1, edges.right[index]],
            ]) {
                const at = (distance: number): readonly number[] =>
                    getMaterials(
                        triangles,
                        to.x,
                        to.z + direction * (edge + side * distance),
                    );

                expect(at(0.041)).toEqual([ROADSIDE_CURB_TOP_MATERIAL_INDEX]);
                expect(at(LAWN_MIDDLE)).toEqual([ROADSIDE_LAWN_MATERIAL_INDEX]);
                expect(at(SIDEWALK_MIDDLE)).toEqual([
                    ROADSIDE_TOP_MATERIAL_INDEX,
                ]);
            }
        }
    });

    it.each([
        ['none', []],
        ['urban', [ROADSIDE_TOP_MATERIAL_INDEX]],
        ['residential', [ROADSIDE_CURB_TOP_MATERIAL_INDEX]],
    ] as const)('meets the asphalt with type %s', (type, expected) => {
        const triangles = build(
            withSidewalks(createStraightRoad('two-lane'), type),
        );

        for (const side of [-1, 1]) {
            expect(
                getMaterials(triangles, 0.13, side * (ROAD_EDGE + 0.041)),
            ).toEqual(expected);
        }
    });

    it('builds the cross section of a residential street at one height', () => {
        const triangles = build(
            withSidewalks(createStraightRoad('two-lane'), 'residential'),
        );
        const at = (distance: number): readonly Surface[] =>
            findSurfaces(triangles, 0.13, ROAD_EDGE + distance);

        expect(at(LAWN_MIDDLE)).toMatchObject([
            { isFacingUp: true, material: ROADSIDE_LAWN_MATERIAL_INDEX },
        ]);
        expect(at(SIDEWALK_MIDDLE)).toMatchObject([
            { material: ROADSIDE_TOP_MATERIAL_INDEX },
        ]);
        for (const distance of [0.041, LAWN_MIDDLE, SIDEWALK_MIDDLE]) {
            expect(at(distance)[0].height).toBeCloseTo(
                ROAD_ELEVATION + ROAD_SIDEWALK_HEIGHT,
            );
        }
        expect(at(ROADSIDE_WIDTHS.residential + 0.01)).toEqual([]);
    });

    const samples: readonly (readonly [string, RoadNetwork])[] = [
        ['a curve', withSidewalks(createBend(), 'residential')],
        ['an intersection', withSidewalks(createCrossroads(), 'residential')],
        ['a change from urban', createSidewalkChange('urban', 'residential')],
        ['a change to none', createSidewalkChange('residential', 'none')],
        ['a residential side street', createSidewalkJunction('residential')],
        ['a side street without one', createSidewalkJunction('none')],
    ];

    it.each(samples)('has no overlapping surfaces at %s', (_, network) => {
        const triangles = build(network);
        const getRange = (axis: number): readonly [number, number] => {
            const values = triangles.flatMap(({ corners }) =>
                corners.filter((_value, index) => index % 3 === axis),
            );

            return [
                values.reduce((first, second) => Math.min(first, second)),
                values.reduce((first, second) => Math.max(first, second)),
            ];
        };
        const [minX, maxX] = getRange(0);
        const [minZ, maxZ] = getRange(2);
        const overlaps: string[] = [];
        let covered: number = 0;
        for (let x = minX + 0.0137; x < maxX; x += 0.31) {
            for (let z = minZ + 0.0173; z < maxZ; z += 0.31) {
                const count: number = findSurfaces(triangles, x, z).length;
                covered += count;
                if (count > 1) overlaps.push(`${x}, ${z}`);
            }
        }

        expect(overlaps).toEqual([]);
        expect(covered).toBeGreaterThan(10);
    });

    it.each(['urban', 'none'] as const)(
        'continues a residential road with type %s',
        (type: SidewalkType) => {
            const triangles = build(createSidewalkChange(type, 'residential'));
            const other: number = -3.07;
            const edge: number = ROAD_EDGE + 0.15;

            expect(getMaterials(triangles, other, edge)).toEqual(
                type === 'urban' ? [ROADSIDE_TOP_MATERIAL_INDEX] : [],
            );
            expect(getMaterials(triangles, 5.03, edge)).toEqual([
                ROADSIDE_LAWN_MATERIAL_INDEX,
            ]);
            if (type === 'none') return;
            // The land beside the asphalt stays closed along the change.
            for (let x = other; x < 5; x += 0.173) {
                expect(getMaterials(triangles, x, edge), `${x}`).toHaveLength(
                    1,
                );
            }
        },
    );

    it('paves the lawn at the driveways and keeps the sidewalk', () => {
        const network = withSidewalks(NEW_TOWN.initialNetwork, 'residential');
        const accesses = getDrivewayAccesses(NEW_TOWN.initialScenery).filter(
            ({ object }) => object.id === 'apron-pharmacy-1',
        );
        const { x } = accesses[0].object.position;
        const triangles = readTriangles(
            createRoadsideGeometry(
                createRoadRenderLayout(network),
                'sidewalk',
                accesses,
            ),
        );

        for (const distance of [0.041, LAWN_MIDDLE, SIDEWALK_MIDDLE]) {
            expect(
                getMaterials(triangles, x + 0.07, -ROAD_EDGE - distance),
            ).toEqual([ROADSIDE_TOP_MATERIAL_INDEX]);
        }
        expect(
            getMaterials(triangles, x + 1.5, -ROAD_EDGE - LAWN_MIDDLE),
        ).toEqual([ROADSIDE_LAWN_MATERIAL_INDEX]);
    });
});
