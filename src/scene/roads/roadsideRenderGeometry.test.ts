import { describe, expect, it } from 'vitest';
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
import { getRoadWidth, type RoadPoint } from '#/roads/model';
import {
    createRoadRenderLayout,
    type RoadRenderLayout,
} from '#/roads/roadGeometry';
import type { RoadNetwork } from '#/roads/network';
import {
    createRoadsideGeometry,
    filletReflexVertices,
    createExteriorPavementContours,
    ROAD_CURB_HEIGHT,
    ROAD_SIDEWALK_HEIGHT,
    ROAD_SIDEWALK_WIDTH,
} from './roadsideRenderGeometry';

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
): boolean {
    const positions = geometry.getAttribute('position');
    const indices = geometry.getIndex();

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
                    Math.abs(
                        positions.getY(corner) - (0.04 + ROAD_SIDEWALK_HEIGHT),
                    ) < 0.0001,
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

function getBoundingBox(geometry: BufferGeometry): {
    readonly maximumX: number;
    readonly minimumX: number;
    readonly minimumZ: number;
} {
    const positions = geometry.getAttribute('position');
    let maximumX: number = -Infinity;
    let minimumX: number = Infinity;
    let minimumZ: number = Infinity;

    for (let index: number = 0; index < positions.count; index += 1) {
        maximumX = Math.max(maximumX, positions.getX(index));
        minimumX = Math.min(minimumX, positions.getX(index));
        minimumZ = Math.min(minimumZ, positions.getZ(index));
    }

    return { maximumX, minimumX, minimumZ };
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
