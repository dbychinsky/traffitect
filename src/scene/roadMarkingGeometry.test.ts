import { describe, expect, it } from 'vitest';
import { SNAP_GRID } from '#/geometry/clipper2Adapter';
import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';
import { CROSSING_TRIANGULATION_REGRESSION_CANDIDATE } from '#/geometry/fixtures/crossingTriangulationRegression';
import { REGION_01_UPGRADE_TRIANGULATION_CANDIDATE } from '#/geometry/fixtures/region01UpgradeTriangulationRegression';
import type {
    CompiledRoadGeometry,
    RoadNetwork,
    WorldPoint,
} from '#/geometry/roadGeometryTypes';
import {
    calculateRoadLaneMarkings,
    getRoadMarkingFootprint,
    ROAD_CENTER_DASH_LENGTH,
    ROAD_MARKING_WIDTH,
    type RoadMarkingGeometry,
} from './roadMarkingGeometry';

describe('road marking geometry', () => {
    it('generates profile-aware edge and lane markings', () => {
        const localNetwork = createStraightNetwork('local', 2);
        const wideNetwork = createStraightNetwork('wide', 4);
        const localCompilation = compileRoadGeometry(localNetwork);
        const wideCompilation = compileRoadGeometry(wideNetwork);

        expect(localCompilation.status).toBe('valid');
        expect(wideCompilation.status).toBe('valid');
        if (
            localCompilation.status !== 'valid' ||
            wideCompilation.status !== 'valid'
        ) {
            return;
        }

        const localMarkings = calculateRoadLaneMarkings(
            localNetwork,
            localCompilation.value,
        );
        const wideMarkings = calculateRoadLaneMarkings(
            wideNetwork,
            wideCompilation.value,
        );

        expect(
            localMarkings.filter((marking) => marking.style === 'solid'),
        ).toHaveLength(2);
        expect(
            localMarkings.filter((marking) => marking.style === 'dashed'),
        ).toHaveLength(6);
        expect(
            wideMarkings.filter((marking) => marking.style === 'solid'),
        ).toHaveLength(4);
        expect(
            wideMarkings.filter((marking) => marking.style === 'dashed'),
        ).toHaveLength(12);
        expect(
            wideMarkings
                .filter((marking) => marking.style === 'dashed')
                .every((marking) => marking.length === ROAD_CENTER_DASH_LENGTH),
        ).toBe(true);
    });

    it('follows a cubic centerline with arc-length sampled markings', () => {
        const network: RoadNetwork = {
            nodes: {
                start: { id: 'start', position: { x: 0, z: 0 } },
                end: { id: 'end', position: { x: 10, z: 0 } },
            },
            segments: {
                curve: {
                    id: 'curve',
                    startNodeId: 'start',
                    endNodeId: 'end',
                    profileId: 'local',
                    geometry: {
                        kind: 'cubic-bezier',
                        startControl: { x: 0, z: 8 },
                        endControl: { x: 10, z: 8 },
                    },
                },
            },
            profiles: { local: { id: 'local', width: 2 } },
        };
        const compilation = compileRoadGeometry(network);
        expect(compilation.status).toBe('valid');
        if (compilation.status !== 'valid') {
            return;
        }

        const markings = calculateRoadLaneMarkings(network, compilation.value);
        expect(
            markings.filter((marking) => marking.style === 'solid').length,
        ).toBeGreaterThan(2);
        expect(
            markings.filter((marking) => marking.style === 'dashed').length,
        ).toBeGreaterThan(0);
        expect(
            markings.some(
                (marking) =>
                    marking.center.x > 4 &&
                    marking.center.x < 6 &&
                    marking.center.z > 2,
            ),
        ).toBe(true);
    });

    it('continues dashed phase across source segments with shared marking lineage', () => {
        const network: RoadNetwork = {
            nodes: {
                first: { id: 'first', position: { x: 0, z: 0 } },
                middle: { id: 'middle', position: { x: 10, z: 0 } },
                end: { id: 'end', position: { x: 20, z: 0 } },
            },
            segments: {
                firstRoad: {
                    id: 'firstRoad',
                    startNodeId: 'first',
                    endNodeId: 'middle',
                    profileId: 'local',
                    markingPathId: 'main-road',
                    markingPhaseOffset: 0,
                },
                secondRoad: {
                    id: 'secondRoad',
                    startNodeId: 'middle',
                    endNodeId: 'end',
                    profileId: 'local',
                    markingPathId: 'main-road',
                    markingPhaseOffset: 10,
                },
            },
            profiles: { local: { id: 'local', width: 2 } },
        };
        const compilation = compileRoadGeometry(network);
        expect(compilation.status).toBe('valid');
        if (compilation.status !== 'valid') {
            return;
        }

        const markings = calculateRoadLaneMarkings(network, compilation.value);
        const secondRoadDashes = markings.filter(
            (marking) =>
                marking.sourceSegmentId === 'secondRoad' &&
                marking.style === 'dashed',
        );

        expect(secondRoadDashes[0]?.center.x).toBeCloseTo(11.6, 5);
    });

    it('preserves legacy highway semantics and skips unknown metadata', () => {
        const highwayNetwork = createStraightNetwork(
            'region-01:legacy:highway',
            1.2,
        );
        const compilation = compileRoadGeometry(highwayNetwork);
        expect(compilation.status).toBe('valid');
        if (compilation.status !== 'valid') {
            return;
        }

        const highwayMarkings = calculateRoadLaneMarkings(
            highwayNetwork,
            compilation.value,
        );
        expect(highwayMarkings.length).toBeGreaterThan(0);
        expect(
            highwayMarkings.every(
                (marking) => marking.materialRole === 'highway',
            ),
        ).toBe(true);

        const unknownNetwork: RoadNetwork = {
            ...highwayNetwork,
            segments: {
                road: {
                    ...highwayNetwork.segments.road,
                    profileId: 'express',
                },
            },
        };
        expect(
            calculateRoadLaneMarkings(unknownNetwork, compilation.value),
        ).toEqual([]);
    });

    it('refreshes markings after a profile change and removes deleted roads', () => {
        const localNetwork = createStraightNetwork('local', 2);
        const localCompilation = compileRoadGeometry(localNetwork);
        expect(localCompilation.status).toBe('valid');
        if (localCompilation.status !== 'valid') {
            return;
        }

        const wideNetwork: RoadNetwork = {
            ...localNetwork,
            profiles: {
                ...localNetwork.profiles,
                wide: { id: 'wide', width: 4 },
            },
            segments: {
                road: { ...localNetwork.segments.road, profileId: 'wide' },
            },
        };
        const wideCompilation = compileRoadGeometry(wideNetwork);
        expect(wideCompilation.status).toBe('valid');
        if (wideCompilation.status !== 'valid') {
            return;
        }

        const localMarkings = calculateRoadLaneMarkings(
            localNetwork,
            localCompilation.value,
        );
        const wideMarkings = calculateRoadLaneMarkings(
            wideNetwork,
            wideCompilation.value,
        );
        expect(wideMarkings.length).toBeGreaterThan(localMarkings.length);
        expect(
            wideMarkings.every((marking) => marking.sourceSegmentId === 'road'),
        ).toBe(true);

        const deletedNetwork: RoadNetwork = {
            ...wideNetwork,
            nodes: {},
            segments: {},
        };
        const deletedCompilation = compileRoadGeometry(deletedNetwork);
        expect(deletedCompilation.status).toBe('valid');
        if (deletedCompilation.status !== 'valid') {
            return;
        }
        expect(
            calculateRoadLaneMarkings(deletedNetwork, deletedCompilation.value),
        ).toEqual([]);
    });

    it('is invariant to source endpoint direction and record order', () => {
        const forwardNetwork = createTwoRoadNetwork(false);
        const reversedNetwork = createTwoRoadNetwork(true);
        const forwardCompilation = compileRoadGeometry(forwardNetwork);
        const reversedCompilation = compileRoadGeometry(reversedNetwork);

        expect(forwardCompilation.status).toBe('valid');
        expect(reversedCompilation.status).toBe('valid');
        if (
            forwardCompilation.status !== 'valid' ||
            reversedCompilation.status !== 'valid'
        ) {
            return;
        }

        expect(
            summarizeMarkings(
                calculateRoadLaneMarkings(
                    forwardNetwork,
                    forwardCompilation.value,
                ),
            ),
        ).toEqual(
            summarizeMarkings(
                calculateRoadLaneMarkings(
                    reversedNetwork,
                    reversedCompilation.value,
                ),
            ),
        );
    });

    it('clears markings through an orthogonal junction footprint', () => {
        const network: RoadNetwork = {
            nodes: {
                west: { id: 'west', position: { x: -5, z: 0 } },
                east: { id: 'east', position: { x: 5, z: 0 } },
                south: { id: 'south', position: { x: 0, z: -5 } },
                north: { id: 'north', position: { x: 0, z: 5 } },
            },
            segments: {
                horizontal: {
                    id: 'horizontal',
                    startNodeId: 'west',
                    endNodeId: 'east',
                    profileId: 'local',
                },
                vertical: {
                    id: 'vertical',
                    startNodeId: 'south',
                    endNodeId: 'north',
                    profileId: 'wide',
                },
            },
            profiles: {
                local: { id: 'local', width: 2 },
                wide: { id: 'wide', width: 4 },
            },
        };
        const compilation = compileRoadGeometry(network);
        expect(compilation.status).toBe('valid');
        if (compilation.status !== 'valid') {
            return;
        }

        const markings = calculateRoadLaneMarkings(network, compilation.value);
        const horizontal = markings.filter(
            (marking) => marking.sourceSegmentId === 'horizontal',
        );
        expect(horizontal.length).toBeGreaterThan(0);
        expect(
            horizontal.every((marking) => Math.abs(marking.center.x) > 2),
        ).toBe(true);
    });

    it('trims both the main road and arm at a T-junction endpoint', () => {
        const network: RoadNetwork = {
            nodes: {
                west: { id: 'west', position: { x: -5, z: 0 } },
                east: { id: 'east', position: { x: 5, z: 0 } },
                branch: { id: 'branch', position: { x: 0, z: 5 } },
            },
            segments: {
                main: {
                    id: 'main',
                    startNodeId: 'west',
                    endNodeId: 'east',
                    profileId: 'local',
                },
                arm: {
                    id: 'arm',
                    startNodeId: 'east',
                    endNodeId: 'branch',
                    profileId: 'local',
                },
            },
            profiles: { local: { id: 'local', width: 2 } },
        };
        const compilation = compileRoadGeometry(network);
        expect(compilation.status).toBe('valid');
        if (compilation.status !== 'valid') {
            return;
        }

        const markings = calculateRoadLaneMarkings(network, compilation.value);
        expect(
            markings
                .filter((marking) => marking.sourceSegmentId === 'main')
                .every(
                    (marking) =>
                        Math.hypot(marking.center.x - 5, marking.center.z) > 1,
                ),
        ).toBe(true);
        expect(
            markings
                .filter((marking) => marking.sourceSegmentId === 'arm')
                .every(
                    (marking) =>
                        Math.hypot(marking.center.x - 5, marking.center.z) > 1,
                ),
        ).toBe(true);
    });

    it.each([90, 15, 10, 5])(
        'keeps markings outside a %d degree crossing footprint',
        (angleInDegrees) => {
            const network = createCrossingNetwork(angleInDegrees);
            const compilation = compileRoadGeometry(network);
            expect(compilation.status).toBe('valid');
            if (compilation.status !== 'valid') {
                return;
            }

            const markings = calculateRoadLaneMarkings(
                network,
                compilation.value,
            ).filter((marking) => marking.sourceSegmentId === 'main');
            const crossingCorridor = getCompiledCorridorFootprint(
                compilation.value,
                'crossing',
            );
            expect(crossingCorridor).toBeDefined();
            if (crossingCorridor === undefined) {
                return;
            }
            expect(
                markings.every(
                    (marking) =>
                        !polygonsHavePositiveAreaOverlap(
                            getRoadMarkingFootprint(marking),
                            crossingCorridor,
                        ),
                ),
            ).toBe(true);
        },
    );

    it('trims an edge stripe that crosses an offset orthogonal corridor', () => {
        const network = createOffsetOrthogonalCorridorNetwork();
        const compilation = compileRoadGeometry(network);
        expect(compilation.status).toBe('valid');
        if (compilation.status !== 'valid') {
            return;
        }

        const markings = calculateRoadLaneMarkings(
            network,
            compilation.value,
        ).filter((marking) => marking.sourceSegmentId === 'main');
        const offsetCorridor = getCompiledCorridorFootprint(
            compilation.value,
            'offset-arm',
        );
        expect(offsetCorridor).toBeDefined();
        if (offsetCorridor === undefined) {
            return;
        }

        expect(
            markings.some((marking) =>
                polygonsHavePositiveAreaOverlap(
                    getRoadMarkingFootprint(marking),
                    offsetCorridor,
                ),
            ),
        ).toBe(false);
    });

    it.each([15, 10, 5])(
        'handles mixed-width acute corridor intersections at %d degrees',
        (angleInDegrees) => {
            const baseNetwork = createCrossingNetwork(angleInDegrees);
            const network: RoadNetwork = {
                ...baseNetwork,
                segments: {
                    main: {
                        ...baseNetwork.segments.main!,
                        profileId: 'wide',
                    },
                    crossing: {
                        ...baseNetwork.segments.crossing!,
                        profileId: 'region-01:legacy:highway',
                    },
                },
                profiles: {
                    ...baseNetwork.profiles,
                    wide: { id: 'wide', width: 4 },
                    'region-01:legacy:highway': {
                        id: 'region-01:legacy:highway',
                        width: 1.2,
                    },
                },
            };
            const compilation = compileRoadGeometry(network);
            expect(compilation.status).toBe('valid');
            if (compilation.status !== 'valid') {
                return;
            }

            expect(
                markingsAvoidOtherCorridors(
                    calculateRoadLaneMarkings(network, compilation.value),
                    compilation.value,
                ),
            ).toBe(true);
        },
    );

    it('handles a wide main road and narrow T-junction arm', () => {
        const network = createWideToNarrowTNetwork();
        const compilation = compileRoadGeometry(network);
        expect(compilation.status).toBe('valid');
        if (compilation.status !== 'valid') {
            return;
        }

        expect(
            markingsAvoidOtherCorridors(
                calculateRoadLaneMarkings(network, compilation.value),
                compilation.value,
            ),
        ).toBe(true);
    });

    it.each([
        ['M2.1 Region 01 upgrade', REGION_01_UPGRADE_TRIANGULATION_CANDIDATE],
        ['M2.2 crossing', CROSSING_TRIANGULATION_REGRESSION_CANDIDATE],
    ] as const)(
        '%s keeps marking strips outside other corridors',
        (_, network) => {
            const compilation = compileRoadGeometry(network);
            expect(compilation.status).toBe('valid');
            if (compilation.status !== 'valid') {
                return;
            }

            expect(
                calculateRoadLaneMarkings(network, compilation.value).length,
            ).toBeGreaterThan(0);
            expect(
                markingsAvoidOtherCorridors(
                    calculateRoadLaneMarkings(network, compilation.value),
                    compilation.value,
                ),
            ).toBe(true);
        },
    );

    it('keeps normal markings on an unconnected source road', () => {
        const network = createStraightNetwork('local', 2);
        const compilation = compileRoadGeometry(network);
        expect(compilation.status).toBe('valid');
        if (compilation.status !== 'valid') {
            return;
        }

        const markings = calculateRoadLaneMarkings(network, compilation.value);
        expect(
            markings.filter((marking) => marking.style === 'solid'),
        ).toHaveLength(2);
        expect(
            markings.filter((marking) => marking.style === 'dashed'),
        ).not.toHaveLength(0);
    });

    it('matches rendered marking dimensions and rotation', () => {
        const network = createCrossingNetwork(15);
        const compilation = compileRoadGeometry(network);
        expect(compilation.status).toBe('valid');
        if (compilation.status !== 'valid') {
            return;
        }

        const markings = calculateRoadLaneMarkings(
            network,
            compilation.value,
        ).filter((marking) => marking.sourceSegmentId === 'main');
        const marking = markings.find((item) => item.style === 'solid');
        expect(marking).toBeDefined();
        if (marking === undefined) {
            return;
        }

        const footprint = getRoadMarkingFootprint(marking);
        expect(distanceBetween(footprint[0]!, footprint[1]!)).toBeCloseTo(
            marking.length,
        );
        expect(distanceBetween(footprint[1]!, footprint[2]!)).toBeCloseTo(
            ROAD_MARKING_WIDTH,
        );
    });
});

function createStraightNetwork(profileId: string, width: number): RoadNetwork {
    return {
        nodes: {
            start: { id: 'start', position: { x: 0, z: 0 } },
            end: { id: 'end', position: { x: 10, z: 0 } },
        },
        segments: {
            road: {
                id: 'road',
                startNodeId: 'start',
                endNodeId: 'end',
                profileId,
            },
        },
        profiles: { [profileId]: { id: profileId, width } },
    };
}

function createTwoRoadNetwork(reversed: boolean): RoadNetwork {
    const first = reversed
        ? { startNodeId: 'b', endNodeId: 'a' }
        : { startNodeId: 'a', endNodeId: 'b' };
    const second = reversed
        ? { startNodeId: 'd', endNodeId: 'c' }
        : { startNodeId: 'c', endNodeId: 'd' };
    return {
        nodes: {
            a: { id: 'a', position: { x: 0, z: 0 } },
            b: { id: 'b', position: { x: 10, z: 0 } },
            c: { id: 'c', position: { x: 0, z: 4 } },
            d: { id: 'd', position: { x: 10, z: 4 } },
        },
        segments: reversed
            ? {
                  second: {
                      id: 'second',
                      ...second,
                      profileId: 'wide',
                  },
                  first: {
                      id: 'first',
                      ...first,
                      profileId: 'local',
                  },
              }
            : {
                  first: {
                      id: 'first',
                      ...first,
                      profileId: 'local',
                  },
                  second: {
                      id: 'second',
                      ...second,
                      profileId: 'wide',
                  },
              },
        profiles: {
            local: { id: 'local', width: 2 },
            wide: { id: 'wide', width: 4 },
        },
    };
}

function createCrossingNetwork(angleInDegrees: number): RoadNetwork {
    const angle = (angleInDegrees * Math.PI) / 180;
    const directionX = Math.cos(angle);
    const directionZ = Math.sin(angle);
    return {
        nodes: {
            mainStart: { id: 'mainStart', position: { x: -10, z: 0 } },
            mainEnd: { id: 'mainEnd', position: { x: 10, z: 0 } },
            crossingStart: {
                id: 'crossingStart',
                position: { x: -10 * directionX, z: -10 * directionZ },
            },
            crossingEnd: {
                id: 'crossingEnd',
                position: { x: 10 * directionX, z: 10 * directionZ },
            },
        },
        segments: {
            main: {
                id: 'main',
                startNodeId: 'mainStart',
                endNodeId: 'mainEnd',
                profileId: 'local',
            },
            crossing: {
                id: 'crossing',
                startNodeId: 'crossingStart',
                endNodeId: 'crossingEnd',
                profileId: 'local',
            },
        },
        profiles: { local: { id: 'local', width: 2 } },
    };
}

function createOffsetOrthogonalCorridorNetwork(): RoadNetwork {
    return {
        nodes: {
            mainStart: { id: 'mainStart', position: { x: -10, z: 0 } },
            mainEnd: { id: 'mainEnd', position: { x: 10, z: 0 } },
            crossingStart: { id: 'crossingStart', position: { x: -5, z: -5 } },
            crossingEnd: { id: 'crossingEnd', position: { x: -5, z: 5 } },
            offsetStart: { id: 'offsetStart', position: { x: 0.5, z: 0.7 } },
            offsetEnd: { id: 'offsetEnd', position: { x: 0.5, z: 5 } },
        },
        segments: {
            main: {
                id: 'main',
                startNodeId: 'mainStart',
                endNodeId: 'mainEnd',
                profileId: 'local',
            },
            crossing: {
                id: 'crossing',
                startNodeId: 'crossingStart',
                endNodeId: 'crossingEnd',
                profileId: 'local',
            },
            'offset-arm': {
                id: 'offset-arm',
                startNodeId: 'offsetStart',
                endNodeId: 'offsetEnd',
                profileId: 'local',
            },
        },
        profiles: { local: { id: 'local', width: 2 } },
    };
}

function createWideToNarrowTNetwork(): RoadNetwork {
    return {
        nodes: {
            mainStart: { id: 'mainStart', position: { x: -10, z: 0 } },
            junction: { id: 'junction', position: { x: 10, z: 0 } },
            armEnd: { id: 'armEnd', position: { x: 10, z: 6 } },
        },
        segments: {
            main: {
                id: 'main',
                startNodeId: 'mainStart',
                endNodeId: 'junction',
                profileId: 'wide',
            },
            arm: {
                id: 'arm',
                startNodeId: 'junction',
                endNodeId: 'armEnd',
                profileId: 'region-01:legacy:highway',
            },
        },
        profiles: {
            wide: { id: 'wide', width: 4 },
            'region-01:legacy:highway': {
                id: 'region-01:legacy:highway',
                width: 1.2,
            },
        },
    };
}

function getCompiledCorridorFootprint(
    compilation: CompiledRoadGeometry,
    sourceSegmentId: string,
): readonly WorldPoint[] | undefined {
    const segment = compilation.segments.find(
        (item) => item.sourceSegmentId === sourceSegmentId,
    );
    const outer = segment?.corridor.outer;
    return outer?.map((point) => ({
        x: compilation.frame.anchorX + point.x * SNAP_GRID,
        z: compilation.frame.anchorZ + point.z * SNAP_GRID,
    }));
}

function distanceBetween(first: WorldPoint, second: WorldPoint): number {
    return Math.hypot(first.x - second.x, first.z - second.z);
}

function markingsAvoidOtherCorridors(
    markings: readonly RoadMarkingGeometry[],
    compilation: CompiledRoadGeometry,
): boolean {
    return markings.every((marking) =>
        markingAvoidsOtherCorridors(marking, compilation),
    );
}

function markingAvoidsOtherCorridors(
    marking: RoadMarkingGeometry,
    compilation: CompiledRoadGeometry,
): boolean {
    const otherCorridors = compilation.segments
        .filter(
            (segment) => segment.sourceSegmentId !== marking.sourceSegmentId,
        )
        .map((segment) =>
            getCompiledCorridorFootprint(compilation, segment.sourceSegmentId),
        );
    return otherCorridors
        .filter(
            (corridor): corridor is readonly WorldPoint[] =>
                corridor !== undefined,
        )
        .every(
            (corridor) =>
                !polygonsHavePositiveAreaOverlap(
                    getRoadMarkingFootprint(marking),
                    corridor,
                ),
        );
}

function polygonsHavePositiveAreaOverlap(
    first: readonly WorldPoint[],
    second: readonly WorldPoint[],
): boolean {
    const axes = [...getPolygonAxes(first), ...getPolygonAxes(second)];
    return axes.every((axis) => {
        const firstProjection = projectPolygon(first, axis);
        const secondProjection = projectPolygon(second, axis);
        return (
            Math.min(firstProjection.max, secondProjection.max) -
                Math.max(firstProjection.min, secondProjection.min) >
            SNAP_GRID * 2
        );
    });
}

function getPolygonAxes(polygon: readonly WorldPoint[]): readonly WorldPoint[] {
    return polygon.map((point, index) => {
        const next = polygon[(index + 1) % polygon.length]!;
        const edge = { x: next.x - point.x, z: next.z - point.z };
        const length = Math.hypot(edge.x, edge.z);
        return { x: -edge.z / length, z: edge.x / length };
    });
}

function projectPolygon(
    polygon: readonly WorldPoint[],
    axis: WorldPoint,
): { readonly min: number; readonly max: number } {
    const projections = polygon.map(
        (point) => point.x * axis.x + point.z * axis.z,
    );
    return {
        min: Math.min(...projections),
        max: Math.max(...projections),
    };
}

function summarizeMarkings(
    markings: readonly RoadMarkingGeometry[],
): readonly string[] {
    return markings
        .map((marking) =>
            [
                marking.sourceSegmentId,
                marking.style,
                marking.materialRole,
                marking.center.x.toFixed(6),
                marking.center.z.toFixed(6),
                marking.length.toFixed(6),
                marking.rotationY.toFixed(6),
            ].join('|'),
        )
        .sort();
}
