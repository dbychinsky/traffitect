import { describe, expect, it } from 'vitest';
import { PINE_CREEK } from '#/gameplay/pineCreek';
import { NEW_TOWN } from '#/gameplay/newTown';
import { getDrivewayAccesses } from '#/scene/roads/drivewayAccess';
import { ROAD_ELEVATION } from '#/scene/roads/roadRenderGeometry';
import { ACUTE_EDITOR_JUNCTION_NETWORK } from '#/roads/acuteJunction.fixture';
import {
    ACUTE_T_JUNCTION_NETWORK,
    CLOSE_ANGLE_DOUBLE_SIDE_JUNCTION_NETWORK,
    MIXED_WIDTH_T_JUNCTION_NETWORK,
    PERPENDICULAR_T_JUNCTION_NETWORK,
    SHALLOW_Y_JUNCTION_NETWORK,
    SHORT_SECTION_BETWEEN_JUNCTIONS_NETWORK,
} from '#/roads/junctionRounding.fixture';
import type { BufferGeometry } from 'three';
import {
    getRoadProfileDescriptor,
    getRoadWidth,
    reverseAsymmetricRoadProfile,
    type RoadPoint,
    type RoadProfile,
    type RoadProfileDefinition,
} from '#/roads/model';
import { calculatePathOffsetPoint } from '#/roads/roadGeometryPrimitives';
import {
    createRoadRenderLayout,
    type RoadRenderSection,
    type RoadRenderLayout,
} from '#/roads/roadGeometry';
import type { RoadNetwork } from '#/roads/network';
import {
    createRoadsideGeometry,
    filletReflexVertices,
    createExteriorPavementContours,
    ROAD_CURB_HEIGHT,
    ROAD_CURB_WIDTH,
    ROAD_SIDEWALK_HEIGHT,
    ROAD_SIDEWALK_WIDTH,
    ROADSIDE_FACE_MATERIAL_INDEX,
    ROADSIDE_TOP_MATERIAL_INDEX,
    ROADSIDE_TOP_MAX_STRETCH,
} from './roadsideRenderGeometry';
import {
    ROAD_CURB_TEXTURE_TILE_SIZE,
    ROAD_SIDEWALK_TEXTURE_TILE_LENGTH,
    ROAD_SIDEWALK_TEXTURE_TILE_WIDTH,
} from './roadsideTexture';

/** Half of the straight test road length used by the texture mapping tests. */
const STRAIGHT_ROAD_HALF_LENGTH: number = 8;

/** Guards against runaway refinement: a straight road with a sidewalk. */
const MAX_STRAIGHT_TOP_TRIANGLES: number = 1200;

/** Texture coordinates are stored as 32-bit floats, which limits precision. */
const UV_FLOAT_TOLERANCE: number = 1e-4;

describe('createRoadsideGeometry with many curved roads', () => {
    // The exact outlines of these turning circles make the clipping library
    // fail with an incomplete ring.
    it.each(['curb', 'sidewalk'] as const)(
        'builds the %s of a town with turning circles',
        (treatment) => {
            const geometry = createRoadsideGeometry(
                createRoadRenderLayout(PINE_CREEK.initialNetwork),
                treatment,
            );
            const positions = geometry.getAttribute('position');

            expect(positions.count).toBeGreaterThan(0);
            expect(Array.from(positions.array).every(Number.isFinite)).toBe(
                true,
            );
        },
    );
});

describe('driveway crossings', () => {
    it.each(['sidewalk', 'curb'] as const)(
        'slopes %s to road level without changing a distant road',
        (treatment) => {
            const layout = createRoadRenderLayout(
                createStraightNetwork('two-lane'),
            );
            const scenery = [
                {
                    id: 'entrance',
                    kind: 'station-apron' as const,
                    position: { x: 0, z: getRoadWidth('two-lane') / 2 + 0.5 },
                    rotationRadians: 0,
                    variant: 1,
                },
            ];
            const geometry = createRoadsideGeometry(
                layout,
                treatment,
                getDrivewayAccesses(scenery),
            );
            const positions = geometry.getAttribute('position');
            const indices = geometry.getIndex();
            expect(indices).not.toBeNull();
            if (indices === null)
                throw new Error('Expected roadside triangles.');
            const topGroup = geometry.groups.find(
                ({ materialIndex }) =>
                    materialIndex === ROADSIDE_TOP_MATERIAL_INDEX,
            );
            expect(topGroup).toBeDefined();
            if (topGroup === undefined)
                throw new Error('Expected roadside top.');
            const lowNearEntrance = Array.from(
                { length: topGroup.count },
                (_, index) => indices.getX(topGroup.start + index),
            ).some(
                (index) =>
                    Math.abs(positions.getX(index)) < 0.8 &&
                    Math.abs(
                        positions.getZ(index) - getRoadWidth('two-lane') / 2,
                    ) < 0.01 &&
                    Math.abs(positions.getY(index) - ROAD_ELEVATION) < 0.001,
            );
            expect(lowNearEntrance).toBe(true);
            const distant = getDrivewayAccesses([
                { ...scenery[0], position: { x: 0, z: 50 } },
            ]);
            expect(
                createRoadsideGeometry(layout, treatment, distant).getAttribute(
                    'position',
                ).count,
            ).toBe(
                createRoadsideGeometry(layout, treatment).getAttribute(
                    'position',
                ).count,
            );
        },
    );

    it('builds the bundled town with all of its driveway crossings', () => {
        const geometry = createRoadsideGeometry(
            createRoadRenderLayout(NEW_TOWN.initialNetwork),
            'sidewalk',
            getDrivewayAccesses(NEW_TOWN.initialScenery),
        );
        expect(
            Array.from(geometry.getAttribute('position').array).every(
                Number.isFinite,
            ),
        ).toBe(true);
    });

    it('builds the larger town with its driveway crossings', () => {
        const geometry = createRoadsideGeometry(
            createRoadRenderLayout(PINE_CREEK.initialNetwork),
            'sidewalk',
            getDrivewayAccesses(PINE_CREEK.initialScenery),
        );
        expect(
            Array.from(geometry.getAttribute('position').array).every(
                Number.isFinite,
            ),
        ).toBe(true);
    }, 30_000);
});

describe('createRoadsideGeometry texture mapping', () => {
    const layout: RoadRenderLayout = createRoadRenderLayout(
        createStraightNetwork('two-lane'),
    );

    describe.each(['curb', 'sidewalk'] as const)(
        '%s treatment',
        (treatment) => {
            const geometry = createRoadsideGeometry(layout, treatment);
            const positions = geometry.getAttribute('position');
            const uvs = geometry.getAttribute('uv');
            const indices = geometry.getIndex();

            it('has one finite texture coordinate pair per vertex', () => {
                expect(uvs.count).toBe(positions.count);
                expect(uvs.itemSize).toBe(2);
                expect(
                    Array.from(uvs.array).every((value) =>
                        Number.isFinite(value),
                    ),
                ).toBe(true);
            });

            it('has no vertex colors', () => {
                expect(geometry.getAttribute('color')).toBeUndefined();
            });

            it('splits indices into a top group and a face group', () => {
                const groups = geometry.groups;

                expect(indices).not.toBeNull();
                expect(groups.map((group) => group.materialIndex)).toEqual([
                    ROADSIDE_TOP_MATERIAL_INDEX,
                    ROADSIDE_FACE_MATERIAL_INDEX,
                ]);
                expect(groups[0].start).toBe(0);
                expect(groups[0].start + groups[0].count).toBe(groups[1].start);
                expect(groups[1].start + groups[1].count).toBe(indices?.count);
                expect(groups[0].count).toBeGreaterThan(0);
                expect(groups[1].count).toBeGreaterThan(0);
            });

            it('keeps top triangles flat and face triangles vertical', () => {
                const [topGroup, faceGroup] = geometry.groups;

                for (const triangle of getGroupTriangles(geometry, topGroup)) {
                    const elevations = triangle.map((index) =>
                        positions.getY(index),
                    );

                    expect(Math.max(...elevations)).toBeCloseTo(
                        Math.min(...elevations),
                        6,
                    );
                }

                for (const triangle of getGroupTriangles(geometry, faceGroup)) {
                    const elevations = triangle.map((index) =>
                        positions.getY(index),
                    );

                    expect(Math.max(...elevations)).toBeGreaterThan(
                        Math.min(...elevations) + 0.001,
                    );
                }
            });
        },
    );

    it('aligns top surfaces to the asphalt edge', () => {
        const halfWidth: number = getRoadWidth('two-lane') / 2;

        for (const [treatment, tileLength, tileWidth] of [
            ['curb', ROAD_CURB_TEXTURE_TILE_SIZE, ROAD_CURB_TEXTURE_TILE_SIZE],
            [
                'sidewalk',
                ROAD_SIDEWALK_TEXTURE_TILE_LENGTH,
                ROAD_SIDEWALK_TEXTURE_TILE_WIDTH,
            ],
        ] as const) {
            const geometry = createRoadsideGeometry(layout, treatment);
            const positions = geometry.getAttribute('position');
            const uvs = geometry.getAttribute('uv');
            let checkedTriangleCount: number = 0;

            for (const triangle of getGroupTriangles(
                geometry,
                geometry.groups[0],
            )) {
                const centroidX: number =
                    triangle.reduce(
                        (sum, index) => sum + positions.getX(index),
                        0,
                    ) / 3;
                const alongStraightEdge: boolean =
                    Math.abs(centroidX) < STRAIGHT_ROAD_HALF_LENGTH - 1 &&
                    triangle.every(
                        (index) =>
                            Math.abs(positions.getZ(index)) >= halfWidth - 1e-6,
                    );

                if (!alongStraightEdge) {
                    continue;
                }

                checkedTriangleCount += 1;

                const isBesideRoad = (index: number): boolean =>
                    Math.abs(positions.getX(index)) <=
                    STRAIGHT_ROAD_HALF_LENGTH + 1e-6;

                for (const index of triangle.filter(isBesideRoad)) {
                    expect(uvs.getY(index) * tileWidth).toBeCloseTo(
                        Math.abs(positions.getZ(index)) - halfWidth,
                        5,
                    );
                }

                for (let corner = 0; corner < 3; corner += 1) {
                    const first: number = triangle[corner];
                    const second: number = triangle[(corner + 1) % 3];

                    if (!isBesideRoad(first) || !isBesideRoad(second)) {
                        continue;
                    }

                    expect(
                        Math.abs(uvs.getX(second) - uvs.getX(first)) *
                            tileLength,
                    ).toBeCloseTo(
                        Math.abs(
                            positions.getX(second) - positions.getX(first),
                        ),
                        5,
                    );
                }
            }

            expect(checkedTriangleCount).toBeGreaterThan(0);
        }
    });

    it('keeps the top triangle count bounded on a straight road', () => {
        const geometry = createRoadsideGeometry(layout, 'sidewalk');
        const [topGroup] = geometry.groups;

        expect(topGroup.count / 3).toBeLessThan(MAX_STRAIGHT_TOP_TRIANGLES);
    });

    it('keeps top coordinates finite and continuous in a T-junction', () => {
        const junctionLayout: RoadRenderLayout = createRoadRenderLayout(
            PERPENDICULAR_T_JUNCTION_NETWORK,
        );
        const geometry = createRoadsideGeometry(junctionLayout, 'sidewalk');
        const positions = geometry.getAttribute('position');
        const uvs = geometry.getAttribute('uv');
        const [topGroup] = geometry.groups;

        for (const triangle of getGroupTriangles(geometry, topGroup)) {
            const values: readonly number[] = triangle.flatMap((index) => [
                uvs.getX(index),
                uvs.getY(index),
            ]);

            expect(values.every((value) => Number.isFinite(value))).toBe(true);

            const columns: readonly number[] = triangle.map((index) =>
                uvs.getX(index),
            );
            const rows: readonly number[] = triangle.map((index) =>
                uvs.getY(index),
            );

            const longestEdge: number = Math.max(
                ...[0, 1, 2].map((corner) => {
                    const first: number = triangle[corner];
                    const second: number = triangle[(corner + 1) % 3];

                    return Math.hypot(
                        positions.getX(second) - positions.getX(first),
                        positions.getZ(second) - positions.getZ(first),
                    );
                }),
            );

            expect(
                (Math.max(...columns) - Math.min(...columns)) *
                    ROAD_SIDEWALK_TEXTURE_TILE_LENGTH,
            ).toBeLessThanOrEqual(
                longestEdge * ROADSIDE_TOP_MAX_STRETCH + UV_FLOAT_TOLERANCE,
            );
            expect(Math.min(...rows)).toBeGreaterThanOrEqual(-1e-6);
        }
    });

    it('advances face coordinates by the distance along the road edge', () => {
        const geometry = createRoadsideGeometry(layout, 'curb');
        const positions = geometry.getAttribute('position');
        const uvs = geometry.getAttribute('uv');
        let measuredEdgeCount: number = 0;

        for (const triangle of getGroupTriangles(
            geometry,
            geometry.groups[1],
        )) {
            for (let first = 0; first < 3; first += 1) {
                const startIndex: number = triangle[first];
                const endIndex: number = triangle[(first + 1) % 3];
                const isHorizontalEdge: boolean =
                    Math.abs(
                        positions.getY(startIndex) - positions.getY(endIndex),
                    ) < 1e-9;
                const length: number = Math.hypot(
                    positions.getX(endIndex) - positions.getX(startIndex),
                    positions.getZ(endIndex) - positions.getZ(startIndex),
                );

                if (!isHorizontalEdge || length < 1e-6) {
                    continue;
                }

                measuredEdgeCount += 1;
                expect(
                    Math.abs(uvs.getX(endIndex) - uvs.getX(startIndex)),
                ).toBeCloseTo(length / ROAD_CURB_TEXTURE_TILE_SIZE, 5);
            }
        }

        expect(measuredEdgeCount).toBeGreaterThan(0);
    });

    it('scales face height with the same texel density as the length', () => {
        const geometry = createRoadsideGeometry(layout, 'curb');
        const positions = geometry.getAttribute('position');
        const uvs = geometry.getAttribute('uv');
        const faceVertexIndices: readonly number[] = getGroupTriangles(
            geometry,
            geometry.groups[1],
        ).flat();
        const topV: readonly number[] = faceVertexIndices
            .filter((index) => positions.getY(index) > 0.04 + 1e-6)
            .map((index) => uvs.getY(index));
        const baseV: readonly number[] = faceVertexIndices
            .filter((index) => positions.getY(index) <= 0.04 + 1e-6)
            .map((index) => uvs.getY(index));

        expect(Math.min(...baseV)).toBe(0);
        expect(Math.max(...baseV)).toBe(0);
        expect(Math.min(...topV)).toBeCloseTo(
            ROAD_CURB_HEIGHT / ROAD_CURB_TEXTURE_TILE_SIZE,
            5,
        );
    });
});

function getGroupTriangles(
    geometry: BufferGeometry,
    group: { readonly start: number; readonly count: number },
): readonly (readonly [number, number, number])[] {
    const indices = geometry.getIndex();

    if (indices === null) {
        throw new Error('Roadside geometry has no index.');
    }

    const triangles: [number, number, number][] = [];

    for (
        let offset: number = group.start;
        offset < group.start + group.count;
        offset += 3
    ) {
        triangles.push([
            indices.getX(offset),
            indices.getX(offset + 1),
            indices.getX(offset + 2),
        ]);
    }

    return triangles;
}

const ASYMMETRIC_PROFILES: readonly RoadProfileDefinition[] = [
    'asymmetric-1-forward-2-backward',
    'asymmetric-2-forward-1-backward',
    'asymmetric-2-forward-3-backward',
    'asymmetric-3-forward-2-backward',
];

type TestRoadsideSection = Omit<RoadRenderSection, 'profile'> & {
    readonly profile: RoadProfileDefinition;
};

type TestRoadsideLayout = Omit<RoadRenderLayout, 'sections'> & {
    readonly sections: readonly TestRoadsideSection[];
};

const NETWORK_CASES: readonly (readonly [string, RoadNetwork])[] = [
    ['straight two-lane road', createStraightNetwork('two-lane')],
    ['straight four-lane road', createStraightNetwork('four-lane')],
    ['one-way single-lane road', createStraightNetwork('one-way-one-lane')],
    ['one-way multi-lane road', createStraightNetwork('one-way-two-lane')],
    ['curved road', createCurvedNetwork()],
    ['degree-two rounded connection', createDegreeTwoNetwork()],
    ['perpendicular T-junction', PERPENDICULAR_T_JUNCTION_NETWORK],
    ['four-way X-junction', createCrossNetwork()],
    ['shallow-angle Y-junction', SHALLOW_Y_JUNCTION_NETWORK],
    ['acute-angle T-junction', ACUTE_T_JUNCTION_NETWORK],
    ['mixed-width junction', MIXED_WIDTH_T_JUNCTION_NETWORK],
    ['closely spaced junctions', CLOSE_ANGLE_DOUBLE_SIDE_JUNCTION_NETWORK],
    [
        'short section between junctions',
        SHORT_SECTION_BETWEEN_JUNCTIONS_NETWORK,
    ],
];

describe('createRoadsideGeometry', () => {
    it('preserves curb and sidewalk dimensions', () => {
        expect(ROAD_CURB_WIDTH).toBe(0.08);
        expect(ROAD_CURB_HEIGHT).toBe(0.07);
        expect(ROAD_SIDEWALK_WIDTH).toBe(0.325);
        expect(ROAD_SIDEWALK_HEIGHT).toBe(0.03);
    });

    describe.each(['curb', 'sidewalk'] as const)(
        '%s treatment',
        (treatment) => {
            const roadsideHeight: number =
                treatment === 'sidewalk'
                    ? ROAD_SIDEWALK_HEIGHT
                    : ROAD_CURB_HEIGHT;

            it.each(NETWORK_CASES)(
                '%s has finite batched geometry',
                (_, network: RoadNetwork) => {
                    const layout: RoadRenderLayout =
                        createRoadRenderLayout(network);
                    const geometry = createRoadsideGeometry(layout, treatment);
                    const positions = geometry.getAttribute('position');
                    const indices = geometry.getIndex();

                    expect(positions).not.toBeNull();
                    expect(indices).not.toBeNull();
                    if (positions === null || indices === null) {
                        throw new Error(
                            'Roadside geometry has no render data.',
                        );
                    }
                    expect(positions.count).toBeGreaterThan(0);
                    expect(indices.count % 3).toBe(0);
                    expect(
                        Array.from(positions.array).every((coordinate) =>
                            Number.isFinite(coordinate),
                        ),
                    ).toBe(true);
                    expect(
                        Array.from(indices.array).every(
                            (index) => index >= 0 && index < positions.count,
                        ),
                    ).toBe(true);
                    expect(getElevationRange(positions.array)).toEqual({
                        maximum: expect.closeTo(0.04 + roadsideHeight, 0.0001),
                        minimum: expect.closeTo(0.04, 0.0001),
                    });
                },
            );
        },
    );

    it('builds one exterior contour for close angled approaches', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            CLOSE_ANGLE_DOUBLE_SIDE_JUNCTION_NETWORK,
        );

        expect(createExteriorPavementContours(layout)).toHaveLength(1);
    });

    it('places the sidewalk directly against the asphalt without a curb strip', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            createStraightNetwork('two-lane'),
        );
        const sidewalk = createRoadsideGeometry(layout, 'sidewalk');
        const curb = createRoadsideGeometry(layout, 'curb');
        const halfWidth: number = getRoadWidth('two-lane') / 2;

        expect(getBoundingBox(sidewalk).minimumZ).toBeCloseTo(
            -(halfWidth + ROAD_SIDEWALK_WIDTH),
            2,
        );
        expect(getBoundingBox(curb).minimumZ).toBeGreaterThan(
            -(halfWidth + ROAD_SIDEWALK_WIDTH),
        );
        expect(
            getDistinctElevations(sidewalk.getAttribute('position').array),
        ).toHaveLength(2);
    });

    it('wraps the sidewalk around round dead-end caps', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            createStraightNetwork('two-lane'),
        );
        const box = getBoundingBox(createRoadsideGeometry(layout, 'sidewalk'));
        const capRadius: number = getRoadWidth('two-lane') / 2;

        expect(box.maximumX).toBeCloseTo(
            8 + capRadius + ROAD_SIDEWALK_WIDTH,
            1,
        );
        expect(box.minimumX).toBeCloseTo(
            -8 - capRadius - ROAD_SIDEWALK_WIDTH,
            1,
        );
    });

    it('builds a continuous sidewalk band inside enclosed pavement holes', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            createTriangleLoopNetwork(),
        );
        const geometry = createRoadsideGeometry(layout, 'sidewalk');
        // The west side of the loop runs along x = -circumradius / 2.
        const innerPavementEdgeX: number =
            -TRIANGLE_LOOP_CIRCUMRADIUS / 2 + getRoadWidth('two-lane') / 2;
        const bandCenterX: number =
            innerPavementEdgeX + ROAD_SIDEWALK_WIDTH / 2;

        for (const z of [-9, -3, 0, 3, 9]) {
            expect(isPointCoveredByTopSurface(geometry, bandCenterX, z)).toBe(
                true,
            );
        }
        expect(
            isPointCoveredByTopSurface(
                geometry,
                innerPavementEdgeX + ROAD_SIDEWALK_WIDTH + 0.3,
                0,
            ),
        ).toBe(false);
    });

    it('builds roadside geometry for the editor acute junction fixture', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            ACUTE_EDITOR_JUNCTION_NETWORK,
        );

        expect(() => createRoadsideGeometry(layout, 'sidewalk')).not.toThrow();
        expect(createExteriorPavementContours(layout)).toHaveLength(1);
    });

    it('returns no render data for the none treatment', () => {
        const layout: RoadRenderLayout = createRoadRenderLayout(
            createStraightNetwork('two-lane'),
        );
        const geometry = createRoadsideGeometry(layout, 'none');

        expect(geometry.getAttribute('position')).toBeUndefined();
        expect(geometry.getIndex()).toBeNull();
    });

    it('is deterministic for identical layouts', () => {
        const network: RoadNetwork = createDegreeTwoNetwork();
        const firstGeometry = createRoadsideGeometry(
            createRoadRenderLayout(network),
            'curb',
        );
        const secondGeometry = createRoadsideGeometry(
            createRoadRenderLayout(network),
            'curb',
        );

        expect(firstGeometry.getAttribute('position').array).toEqual(
            secondGeometry.getAttribute('position').array,
        );
        expect(firstGeometry.getIndex()?.array).toEqual(
            secondGeometry.getIndex()?.array,
        );
    });

    it.each(ASYMMETRIC_PROFILES)(
        'uses the signed pavement edges for %s roadside bands',
        (profile) => {
            const layout = createRoadsideLayout(
                [
                    { x: 0, z: 0 },
                    { x: 10, z: 0 },
                ],
                profile,
            );
            const descriptor = getRoadProfileDescriptor(profile);

            for (const treatment of ['curb', 'sidewalk'] as const) {
                const width: number =
                    treatment === 'curb'
                        ? ROAD_CURB_WIDTH
                        : ROAD_SIDEWALK_WIDTH;
                const geometry = createRoadsideGeometry(layout, treatment);

                expect(
                    isPointCoveredByTopSurface(
                        geometry,
                        5,
                        descriptor.leftBoundaryOffset - width / 2,
                        treatment,
                    ),
                ).toBe(true);
                expect(
                    isPointCoveredByTopSurface(
                        geometry,
                        5,
                        descriptor.rightBoundaryOffset + width / 2,
                        treatment,
                    ),
                ).toBe(true);
                expect(
                    isPointCoveredByTopSurface(
                        geometry,
                        5,
                        descriptor.leftBoundaryOffset + 0.01,
                        treatment,
                    ),
                ).toBe(false);
                expect(
                    isPointCoveredByTopSurface(
                        geometry,
                        5,
                        descriptor.rightBoundaryOffset - 0.01,
                        treatment,
                    ),
                ).toBe(false);
                expect(
                    isPointCoveredByTopSurface(
                        geometry,
                        5,
                        descriptor.leftBoundaryOffset - width - 0.02,
                        treatment,
                    ),
                ).toBe(false);
                expect(
                    isPointCoveredByTopSurface(
                        geometry,
                        5,
                        descriptor.rightBoundaryOffset + width + 0.02,
                        treatment,
                    ),
                ).toBe(false);
                expectGeometryHasNoDegenerateTriangles(geometry);
            }
        },
    );

    it.each(ASYMMETRIC_PROFILES)(
        'keeps %s pavement contours on the signed exterior boundaries',
        (profile) => {
            const layout = createRoadsideLayout(
                [
                    { x: 0, z: 0 },
                    { x: 10, z: 0 },
                ],
                profile,
            );
            const descriptor = getRoadProfileDescriptor(profile);
            const contour = createExteriorPavementContours(layout)[0];
            const crossingZ = getContourCrossingsAtX(contour, 5);

            expect(Math.min(...crossingZ)).toBeCloseTo(
                descriptor.leftBoundaryOffset,
                3,
            );
            expect(Math.max(...crossingZ)).toBeCloseTo(
                descriptor.rightBoundaryOffset,
                3,
            );
        },
    );

    it.each(ASYMMETRIC_PROFILES)(
        'wraps %s sidewalk geometry around shared rounded caps',
        (profile) => {
            const layout = createRoadsideLayout(
                [
                    { x: 0, z: 0 },
                    { x: 10, z: 0 },
                ],
                profile,
            );
            const descriptor = getRoadProfileDescriptor(profile);

            expect(createExteriorPavementContours(layout)).toHaveLength(1);

            for (const treatment of ['curb', 'sidewalk'] as const) {
                const bandWidth: number =
                    treatment === 'curb'
                        ? ROAD_CURB_WIDTH
                        : ROAD_SIDEWALK_WIDTH;
                const geometry = createRoadsideGeometry(layout, treatment);
                const box = getBoundingBox(geometry);

                expect(box.minimumX).toBeCloseTo(
                    -descriptor.pavedWidth / 2 - bandWidth,
                    2,
                );
                expect(box.maximumX).toBeCloseTo(
                    10 + descriptor.pavedWidth / 2 + bandWidth,
                    2,
                );
            }
        },
    );

    it('does not add a rounded cap at a connected asymmetric endpoint', () => {
        const path = [
            { x: 0, z: 0 },
            { x: 10, z: 0 },
        ];
        const cappedLayout = createRoadsideLayout(
            path,
            'asymmetric-1-forward-2-backward',
        );
        const connectedLayout: TestRoadsideLayout = {
            junctions: [],
            sections: [
                {
                    ...cappedLayout.sections[0],
                    hasStartCap: false,
                    hasStartJunction: true,
                },
            ],
        };
        const cappedContour = createExteriorPavementContours(cappedLayout)[0];
        const connectedContour =
            createExteriorPavementContours(connectedLayout)[0];

        expect(Math.min(...cappedContour.map(({ x }) => x))).toBeCloseTo(
            -0.9375,
            3,
        );
        expect(Math.min(...connectedContour.map(({ x }) => x))).toBeCloseTo(
            0,
            3,
        );
    });

    it.each(ASYMMETRIC_PROFILES)(
        'places curb bands on both sides of rotated %s roads',
        (profile) => {
            const layout = createRoadsideLayout(
                [
                    { x: 0, z: 0 },
                    { x: 0, z: 10 },
                ],
                profile,
            );
            const descriptor = getRoadProfileDescriptor(profile);

            for (const treatment of ['curb', 'sidewalk'] as const) {
                const width: number =
                    treatment === 'curb'
                        ? ROAD_CURB_WIDTH
                        : ROAD_SIDEWALK_WIDTH;
                const geometry = createRoadsideGeometry(layout, treatment);

                expect(
                    isPointCoveredByTopSurface(
                        geometry,
                        -descriptor.rightBoundaryOffset - width / 2,
                        5,
                        treatment,
                    ),
                ).toBe(true);
                expect(
                    isPointCoveredByTopSurface(
                        geometry,
                        -descriptor.leftBoundaryOffset + width / 2,
                        5,
                        treatment,
                    ),
                ).toBe(true);
                expectGeometryHasNoDegenerateTriangles(geometry);
            }
        },
    );

    it.each([
        ['asymmetric-1-forward-2-backward', 'asymmetric-2-forward-1-backward'],
        ['asymmetric-2-forward-3-backward', 'asymmetric-3-forward-2-backward'],
    ] as const)(
        'mirrors sidewalk boundaries when reversing %s to %s',
        (profile, reversedProfile) => {
            const descriptor = getRoadProfileDescriptor(profile);
            const reversedDescriptor = getRoadProfileDescriptor(
                reverseAsymmetricRoadProfile(profile),
            );
            const sectionLayout = createRoadsideLayout(
                [
                    { x: 0, z: 0 },
                    { x: 10, z: 0 },
                ],
                profile,
            );
            const reversedLayout = createRoadsideLayout(
                [
                    { x: 0, z: 0 },
                    { x: 10, z: 0 },
                ],
                reversedProfile,
            );
            const sidewalk = createRoadsideGeometry(sectionLayout, 'sidewalk');
            const reversedSidewalk = createRoadsideGeometry(
                reversedLayout,
                'sidewalk',
            );

            expect(reversedDescriptor.leftBoundaryOffset).toBe(
                -descriptor.rightBoundaryOffset,
            );
            expect(reversedDescriptor.rightBoundaryOffset).toBe(
                -descriptor.leftBoundaryOffset,
            );
            expect(getBoundingBox(reversedSidewalk).minimumZ).toBeCloseTo(
                -getBoundingBox(sidewalk).maximumZ,
                3,
            );
            expect(getBoundingBox(reversedSidewalk).maximumZ).toBeCloseTo(
                -getBoundingBox(sidewalk).minimumZ,
                3,
            );
        },
    );

    it.each(ASYMMETRIC_PROFILES)(
        'creates valid curb and sidewalk meshes along curved %s roads',
        (profile) => {
            const layout = createRoadsideLayout(
                [
                    { x: 0, z: 0 },
                    { x: 4, z: 0 },
                    { x: 8, z: 4 },
                ],
                profile,
            );

            for (const treatment of ['curb', 'sidewalk'] as const) {
                const geometry = createRoadsideGeometry(layout, treatment);
                const positions = geometry.getAttribute('position');
                const descriptor = getRoadProfileDescriptor(profile);
                const width: number =
                    treatment === 'curb'
                        ? ROAD_CURB_WIDTH
                        : ROAD_SIDEWALK_WIDTH;
                const leftExterior = calculatePathOffsetPoint(
                    layout.sections[0].pathPoints,
                    1,
                    descriptor.leftBoundaryOffset - width / 2,
                );
                const rightExterior = calculatePathOffsetPoint(
                    layout.sections[0].pathPoints,
                    1,
                    descriptor.rightBoundaryOffset + width / 2,
                );

                expect(positions.count).toBeGreaterThan(0);
                expect(Array.from(positions.array).every(Number.isFinite)).toBe(
                    true,
                );
                expect(
                    isPointCoveredByTopSurface(
                        geometry,
                        leftExterior.x,
                        leftExterior.z,
                        treatment,
                    ),
                ).toBe(true);
                expect(
                    isPointCoveredByTopSurface(
                        geometry,
                        rightExterior.x,
                        rightExterior.z,
                        treatment,
                    ),
                ).toBe(true);
                expectGeometryHasNoDegenerateTriangles(geometry);
            }
        },
    );

    it.each<RoadProfile>([
        'two-lane',
        'four-lane',
        'one-way-one-lane',
        'one-way-two-lane',
        'one-way-four-lane',
    ])('preserves existing roadside geometry for %s', (profile) => {
        const layout = createRoadRenderLayout(createStraightNetwork(profile));
        const section = layout.sections[0];
        const equivalentLayout: TestRoadsideLayout = {
            junctions: layout.junctions,
            sections: [{ ...section, profile }],
        };

        for (const treatment of ['curb', 'sidewalk'] as const) {
            const currentGeometry = createRoadsideGeometry(layout, treatment);
            const equivalentGeometry = createRoadsideGeometry(
                equivalentLayout,
                treatment,
            );

            expect(equivalentGeometry.getAttribute('position').array).toEqual(
                currentGeometry.getAttribute('position').array,
            );
            expect(equivalentGeometry.getIndex()?.array).toEqual(
                currentGeometry.getIndex()?.array,
            );
        }
    });
});

describe('filletReflexVertices', () => {
    // Counter-clockwise L-shape: the vertex at (4, 4) is reflex.
    const lShape: readonly RoadPoint[] = [
        { x: 0, z: 0 },
        { x: 10, z: 0 },
        { x: 10, z: 4 },
        { x: 4, z: 4 },
        { x: 4, z: 10 },
        { x: 0, z: 10 },
    ];

    it('replaces a reflex corner with an arc and keeps convex corners', () => {
        const result: readonly RoadPoint[] = filletReflexVertices(
            { isHole: false, points: lShape },
            1,
        );

        expect(result.length).toBeGreaterThan(lShape.length);
        expect(result).not.toContainEqual({ x: 4, z: 4 });
        expect(result).toContainEqual({ x: 0, z: 0 });
        expect(result).toContainEqual({ x: 10, z: 0 });
    });

    it('keeps every fillet point inside the notch at the radius from its center', () => {
        const result: readonly RoadPoint[] = filletReflexVertices(
            { isHole: false, points: lShape },
            1,
        );
        const filletPoints: readonly RoadPoint[] = result.filter(
            (point: RoadPoint) =>
                point.x > 4 && point.x < 5 && point.z > 4 && point.z < 5,
        );

        expect(filletPoints.length).toBeGreaterThan(2);
        for (const point of filletPoints) {
            expect(Math.hypot(point.x - 5, point.z - 5)).toBeCloseTo(1, 5);
        }
    });

    it('limits the radius when the adjacent edges are short', () => {
        const result: readonly RoadPoint[] = filletReflexVertices(
            { isHole: false, points: lShape },
            100,
        );

        for (const point of result) {
            expect(point.x).toBeGreaterThanOrEqual(0);
            expect(point.x).toBeLessThanOrEqual(10);
            expect(point.z).toBeGreaterThanOrEqual(0);
            expect(point.z).toBeLessThanOrEqual(10);
        }
    });
});

function isPointCoveredByTopSurface(
    geometry: BufferGeometry,
    x: number,
    z: number,
    treatment: 'curb' | 'sidewalk' = 'sidewalk',
): boolean {
    const positions = geometry.getAttribute('position');
    const indices = geometry.getIndex();
    const topElevation: number =
        0.04 +
        (treatment === 'sidewalk' ? ROAD_SIDEWALK_HEIGHT : ROAD_CURB_HEIGHT);

    if (indices === null) {
        return false;
    }

    for (let index: number = 0; index < indices.count; index += 3) {
        const corners = [0, 1, 2].map((offset: number) =>
            indices.getX(index + offset),
        );

        if (
            corners.every(
                (corner: number) =>
                    Math.abs(positions.getY(corner) - topElevation) < 0.0001,
            ) &&
            isPointInTriangle(
                x,
                z,
                corners.map((corner: number) => [
                    positions.getX(corner),
                    positions.getZ(corner),
                ]),
            )
        ) {
            return true;
        }
    }

    return false;
}

function expectGeometryHasNoDegenerateTriangles(
    geometry: BufferGeometry,
): void {
    const positions = geometry.getAttribute('position');
    const indices = geometry.getIndex();

    if (indices === null) {
        throw new Error('Roadside geometry has no triangle indices.');
    }

    for (let index: number = 0; index < indices.count; index += 3) {
        const firstIndex: number = indices.getX(index);
        const secondIndex: number = indices.getX(index + 1);
        const thirdIndex: number = indices.getX(index + 2);
        const firstEdge: readonly [number, number, number] = [
            positions.getX(secondIndex) - positions.getX(firstIndex),
            positions.getY(secondIndex) - positions.getY(firstIndex),
            positions.getZ(secondIndex) - positions.getZ(firstIndex),
        ];
        const secondEdge: readonly [number, number, number] = [
            positions.getX(thirdIndex) - positions.getX(firstIndex),
            positions.getY(thirdIndex) - positions.getY(firstIndex),
            positions.getZ(thirdIndex) - positions.getZ(firstIndex),
        ];
        const doubleArea: number = Math.hypot(
            firstEdge[1] * secondEdge[2] - firstEdge[2] * secondEdge[1],
            firstEdge[2] * secondEdge[0] - firstEdge[0] * secondEdge[2],
            firstEdge[0] * secondEdge[1] - firstEdge[1] * secondEdge[0],
        );

        expect(doubleArea).toBeGreaterThan(0.000001);
    }
}

function isPointInTriangle(
    x: number,
    z: number,
    triangle: readonly (readonly number[])[],
): boolean {
    const signs: number[] = triangle.map((start, index: number) => {
        const end = triangle[(index + 1) % 3];

        return (
            (end[0] - start[0]) * (z - start[1]) -
            (end[1] - start[1]) * (x - start[0])
        );
    });

    return signs.every((sign) => sign >= 0) || signs.every((sign) => sign <= 0);
}

function getContourCrossingsAtX(
    contour: readonly RoadPoint[],
    x: number,
): readonly number[] {
    const crossingZ: number[] = [];

    for (let index: number = 0; index < contour.length; index += 1) {
        const start: RoadPoint = contour[index];
        const end: RoadPoint = contour[(index + 1) % contour.length];

        if ((start.x <= x && x <= end.x) || (end.x <= x && x <= start.x)) {
            if (start.x === end.x) {
                if (start.x === x) {
                    crossingZ.push(start.z, end.z);
                }
                continue;
            }

            const progress: number = (x - start.x) / (end.x - start.x);
            crossingZ.push(start.z + (end.z - start.z) * progress);
        }
    }

    return crossingZ;
}

function getBoundingBox(geometry: BufferGeometry): {
    readonly maximumX: number;
    readonly maximumZ: number;
    readonly minimumX: number;
    readonly minimumZ: number;
} {
    const positions = geometry.getAttribute('position');
    let maximumX: number = -Infinity;
    let maximumZ: number = -Infinity;
    let minimumX: number = Infinity;
    let minimumZ: number = Infinity;

    for (let index: number = 0; index < positions.count; index += 1) {
        maximumX = Math.max(maximumX, positions.getX(index));
        minimumX = Math.min(minimumX, positions.getX(index));
        minimumZ = Math.min(minimumZ, positions.getZ(index));
        maximumZ = Math.max(maximumZ, positions.getZ(index));
    }

    return { maximumX, maximumZ, minimumX, minimumZ };
}

function getDistinctElevations(
    positions: ArrayLike<number>,
): readonly number[] {
    const elevations: Set<number> = new Set();

    for (let index: number = 1; index < positions.length; index += 3) {
        elevations.add(Math.round(positions[index] * 10_000));
    }

    return [...elevations];
}

function getElevationRange(positions: ArrayLike<number>): {
    readonly maximum: number;
    readonly minimum: number;
} {
    const elevations: number[] = [];

    for (let index: number = 1; index < positions.length; index += 3) {
        elevations.push(positions[index]);
    }

    return {
        maximum: Math.max(...elevations),
        minimum: Math.min(...elevations),
    };
}

function createStraightNetwork(
    profile: RoadNetwork['segments'][number]['profile'],
): RoadNetwork {
    return {
        nodes: [
            { id: 'start', point: { x: -8, z: 0 } },
            { id: 'end', point: { x: 8, z: 0 } },
        ],
        segments: [
            {
                id: 'straight',
                startNodeId: 'start',
                endNodeId: 'end',
                profile,
            },
        ],
    };
}

function createRoadsideLayout(
    pathPoints: readonly RoadPoint[],
    profile: RoadProfileDefinition,
    hasStartCap: boolean = true,
    hasEndCap: boolean = true,
): TestRoadsideLayout {
    const startPoint: RoadPoint = pathPoints[0];
    const endPoint: RoadPoint = pathPoints.at(-1)!;

    return {
        junctions: [],
        sections: [
            {
                endJunctionId: null,
                endPoint,
                hasEndCap,
                hasEndCurvedJunction: false,
                hasEndJunction: false,
                hasStartCap,
                hasStartCurvedJunction: false,
                hasStartJunction: false,
                id: 'asymmetric-test-section',
                lanePathPoints: pathPoints,
                pathPoints,
                profile,
                startJunctionId: null,
                startPoint,
            },
        ],
    };
}

function createCurvedNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'start', point: { x: -8, z: 0 } },
            { id: 'end', point: { x: 8, z: 0 } },
        ],
        segments: [
            {
                controlPoint: { x: 0, z: 6 },
                endNodeId: 'end',
                id: 'curved',
                profile: 'two-lane',
                startNodeId: 'start',
            },
        ],
    };
}

function createDegreeTwoNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'west', point: { x: -8, z: 0 } },
            { id: 'bend', point: { x: 0, z: 0 } },
            { id: 'north', point: { x: 0, z: 8 } },
        ],
        segments: [
            {
                endNodeId: 'bend',
                id: 'west-arm',
                profile: 'two-lane',
                startNodeId: 'west',
            },
            {
                controlPoint: { x: 4, z: 4 },
                endNodeId: 'north',
                id: 'north-arm',
                profile: 'two-lane',
                startNodeId: 'bend',
            },
        ],
    };
}

const TRIANGLE_LOOP_CIRCUMRADIUS: number = 24;

function createTriangleLoopNetwork(): RoadNetwork {
    const nodes = [0, 1, 2].map((index: number) => ({
        id: `corner-${index}`,
        point: {
            x: Math.cos((index * 2 * Math.PI) / 3) * TRIANGLE_LOOP_CIRCUMRADIUS,
            z: Math.sin((index * 2 * Math.PI) / 3) * TRIANGLE_LOOP_CIRCUMRADIUS,
        },
    }));

    return {
        nodes,
        segments: nodes.map((node, index: number) => ({
            endNodeId: nodes[(index + 1) % nodes.length].id,
            id: `side-${index}`,
            profile: 'two-lane' as const,
            startNodeId: node.id,
        })),
    };
}

function createCrossNetwork(): RoadNetwork {
    return {
        nodes: [
            { id: 'west', point: { x: -8, z: 0 } },
            { id: 'east', point: { x: 8, z: 0 } },
            { id: 'south', point: { x: 0, z: -8 } },
            { id: 'north', point: { x: 0, z: 8 } },
            { id: 'junction', point: { x: 0, z: 0 } },
        ],
        segments: [
            {
                endNodeId: 'junction',
                id: 'west-arm',
                profile: 'two-lane',
                startNodeId: 'west',
            },
            {
                endNodeId: 'east',
                id: 'east-arm',
                profile: 'two-lane',
                startNodeId: 'junction',
            },
            {
                endNodeId: 'junction',
                id: 'south-arm',
                profile: 'two-lane',
                startNodeId: 'south',
            },
            {
                endNodeId: 'north',
                id: 'north-arm',
                profile: 'two-lane',
                startNodeId: 'junction',
            },
        ],
    };
}
