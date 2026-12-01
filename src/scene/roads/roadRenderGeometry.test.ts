import { describe, expect, it } from 'vitest';
import {
    buildRoadMarkings,
    type PavementSymbolRoadMarking,
} from '#/roads/markings/roadMarkings';
import { createLaneUseArrowPolygons } from '#/roads/markings/pavementSymbolGeometry';
import { createIslandCrosshatchPolygons } from '#/roads/markings/islandMarkingGeometry';
import {
    buildRoadCrosswalks,
    createCrosswalkStripeMarkings,
} from '#/roads/markings/crosswalkMarkings';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import {
    getRoadProfileDescriptor,
    type RoadProfileDefinition,
} from '#/roads/model';
import { createCurvedRoadPath } from '#/roads/roadCurveGeometry';
import { calculatePathOffsetPoint } from '#/roads/roadGeometryPrimitives';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    createAsphaltTexture,
    createProfileRoadStripGeometry,
    createRoadStripGeometry,
    createCrosswalkMarkingGeometry,
    createRoadMarkingGeometries,
    getRoadJunctionSurfaceRendering,
    getPreviewRoadMarkingLayout,
} from '#/scene/roads/roadRenderGeometry';
import { createRoadRenderLayout } from '#/roads/roadGeometry';

describe('profile road strip geometry', () => {
    it.each<[RoadProfileDefinition, number, number]>([
        ['asymmetric-1-forward-2-backward', -1.25, 0.625],
        ['asymmetric-2-forward-1-backward', -0.625, 1.25],
        ['asymmetric-2-forward-3-backward', -1.875, 1.25],
        ['asymmetric-3-forward-2-backward', -1.25, 1.875],
    ])('uses the signed boundaries of %s', (profile, left, right) => {
        const path = [
            { x: 0, z: 0 },
            { x: 10, z: 0 },
        ];
        const geometry = createProfileRoadStripGeometry(path, profile, 0);
        const position = geometry.getAttribute('position');

        expect(position.count).toBe(4);
        expect(position.getZ(0)).toBe(right);
        expect(position.getZ(1)).toBe(left);
        expect(position.getZ(2)).toBe(right);
        expect(position.getZ(3)).toBe(left);
        expect(geometry.getIndex()?.count).toBe(6);
        geometry.dispose();
    });

    it.each<RoadProfileDefinition>([
        'asymmetric-1-forward-2-backward',
        'asymmetric-2-forward-1-backward',
        'asymmetric-2-forward-3-backward',
        'asymmetric-3-forward-2-backward',
    ])(
        'uses both profile boundaries along the sampled curve for %s',
        (profile) => {
            const path = createCurvedRoadPath([
                { x: 0, z: 0 },
                { x: 5, z: 0 },
                { x: 10, z: 5 },
            ]);
            const geometry = createProfileRoadStripGeometry(path, profile, 0);
            const position = geometry.getAttribute('position');
            const descriptor = getRoadProfileDescriptor(profile);

            path.forEach((_point, index) => {
                const right = calculatePathOffsetPoint(
                    path,
                    index,
                    descriptor.rightBoundaryOffset,
                );
                const left = calculatePathOffsetPoint(
                    path,
                    index,
                    descriptor.leftBoundaryOffset,
                );
                expect(position.getX(index * 2)).toBeCloseTo(right.x, 5);
                expect(position.getZ(index * 2)).toBeCloseTo(right.z, 5);
                expect(position.getX(index * 2 + 1)).toBeCloseTo(left.x, 5);
                expect(position.getZ(index * 2 + 1)).toBeCloseTo(left.z, 5);
            });
            geometry.dispose();
        },
    );

    it.each<RoadProfileDefinition>([
        'two-lane',
        'four-lane',
        'one-way-one-lane',
        'one-way-two-lane',
        'one-way-four-lane',
    ])('preserves the existing strip for %s', (profile) => {
        const path = [
            { x: 0, z: 0 },
            { x: 3, z: 2 },
            { x: 8, z: 4 },
        ];
        const actual = createProfileRoadStripGeometry(path, profile, 0.04);
        const previous = createRoadStripGeometry(
            path,
            getRoadProfileDescriptor(profile).pavedWidth,
            0.04,
        );
        expect(Array.from(actual.getAttribute('position').array)).toEqual(
            Array.from(previous.getAttribute('position').array),
        );
        expect(Array.from(actual.getIndex()!.array)).toEqual(
            Array.from(previous.getIndex()!.array),
        );
        actual.dispose();
        previous.dispose();
    });
});

describe('getPreviewRoadMarkingLayout', () => {
    it('uses the same explicitly selected US standard as a committed road', () => {
        const points = [
            { x: 0, z: 0 },
            { x: 12, z: 0 },
        ] as const;
        const previewMarkings = getPreviewRoadMarkingLayout(
            points,
            'four-lane',
            'US',
        );
        const committedMarkings = buildRoadMarkings(
            {
                junctions: [],
                sections: [
                    {
                        endPoint: points[1],
                        endJunctionId: null,
                        hasEndCap: true,
                        hasEndCurvedJunction: false,
                        hasEndJunction: false,
                        hasStartCap: true,
                        hasStartCurvedJunction: false,
                        hasStartJunction: false,
                        id: 'preview',
                        pathPoints: points,
                        profile: 'four-lane',
                        startJunctionId: null,
                        startPoint: points[0],
                    },
                ],
            },
            { standardId: 'US' },
        );

        expect(previewMarkings.standard).toBe(committedMarkings.standard);
        expect(previewMarkings.markings).toEqual(committedMarkings.markings);
    });

    it('batches all crosswalk stripe bars into one indexed geometry', () => {
        const crosswalks = buildRoadCrosswalks(
            createRoadRenderLayout(PERPENDICULAR_T_JUNCTION_NETWORK),
            buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK),
            {
                roadsideTreatment: 'sidewalk',
                standard: DEFAULT_ROAD_MARKING_STANDARD,
            },
        );
        const stripes = createCrosswalkStripeMarkings(
            crosswalks,
            DEFAULT_ROAD_MARKING_STANDARD,
        );
        const geometry = createCrosswalkMarkingGeometry(stripes);
        const positions = geometry.getAttribute('position');
        const indices = geometry.getIndex();

        expect(stripes.length).toBeGreaterThan(0);
        expect(positions.count).toBe(stripes.length * 4);
        expect(indices?.count).toBe(stripes.length * 6);
        expect(
            Array.from(positions.array).every((value) =>
                Number.isFinite(value),
            ),
        ).toBe(true);
    });

    it('fills every polygon of a pavement symbol in the marking colour mesh', () => {
        const pose = { center: { x: 0, z: 0 }, direction: { x: 0, z: 1 } };
        const arrow = createLaneUseArrowPolygons('through-left', pose);
        const island = createIslandCrosshatchPolygons(
            [
                { x: -0.5, z: -2 },
                { x: 0.5, z: -2 },
                { x: 0, z: 2 },
            ],
            { pattern: 'diagonal', trafficDirection: { x: 0, z: 1 } },
        );
        const markings: readonly PavementSymbolRoadMarking[] = [
            {
                color: 'white',
                id: 'arrow',
                kind: 'pavement-symbol',
                parent: { type: 'section', id: 'section' },
                polygons: arrow,
                role: 'directional-guidance',
                symbol: { type: 'lane-use-arrow', arrow: 'through-left' },
            },
            {
                color: 'yellow',
                id: 'island',
                kind: 'pavement-symbol',
                parent: { type: 'section', id: 'section' },
                polygons: island,
                role: 'channelizing',
                symbol: { type: 'island-crosshatch', pattern: 'diagonal' },
            },
        ];
        const geometries = createRoadMarkingGeometries(markings);
        const triangleIndexCount = (
            polygons: readonly (readonly { x: number; z: number }[])[],
        ): number =>
            polygons.reduce(
                (sum, polygon) => sum + (polygon.length - 2) * 3,
                0,
            );

        expect(island.length).toBeGreaterThan(0);
        expect(geometries.map(({ color }) => color)).toEqual([
            'white',
            'yellow',
        ]);
        expect(geometries[0].geometry.getIndex()?.count).toBe(
            triangleIndexCount(arrow),
        );
        expect(geometries[1].geometry.getIndex()?.count).toBe(
            triangleIndexCount(island),
        );
    });

    it('creates subtle grayscale asphalt grain without dark outliers', () => {
        const texture = createAsphaltTexture();
        const pixels = texture.image.data;

        expect(pixels).not.toBeNull();
        if (pixels === null) {
            throw new Error('Asphalt texture has no pixel data.');
        }

        const colorValues: readonly number[] = Array.from(pixels).filter(
            (_, index: number) => index % 4 !== 3,
        );

        expect(Math.min(...colorValues)).toBeGreaterThanOrEqual(220);
        expect(Math.max(...colorValues)).toBeLessThanOrEqual(249);
        expect(new Set(colorValues).size).toBeGreaterThan(8);
    });
});

describe('getRoadJunctionSurfaceRendering', () => {
    it('draws multi-road junction surfaces above overlapping road sections', () => {
        expect(getRoadJunctionSurfaceRendering(false)).toEqual({
            renderOrder: 1,
            shouldDisableDepthWrite: false,
            shouldUsePolygonOffset: true,
        });
    });

    it('keeps the curved junction depth-write behavior', () => {
        expect(getRoadJunctionSurfaceRendering(true)).toEqual({
            renderOrder: 1,
            shouldDisableDepthWrite: true,
            shouldUsePolygonOffset: true,
        });
    });
});
