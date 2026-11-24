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
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import {
    createAsphaltTexture,
    createCrosswalkMarkingGeometry,
    createRoadMarkingGeometries,
    getRoadJunctionSurfaceRendering,
    getPreviewRoadMarkingLayout,
} from '#/scene/roads/roadRenderGeometry';
import { createRoadRenderLayout } from '#/roads/roadGeometry';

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
