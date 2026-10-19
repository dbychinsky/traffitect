import { describe, expect, it } from 'vitest';
import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';
import type { RoadNetwork } from '#/geometry/roadGeometryTypes';
import {
    calculateRoadLaneMarkings,
    ROAD_CENTER_DASH_LENGTH,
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
            const clearance =
                1 / (2 * Math.sin((angleInDegrees * Math.PI) / 180)) + 0.08;
            expect(
                markings.every(
                    (marking) => Math.abs(marking.center.x) >= clearance,
                ),
            ).toBe(true);
        },
    );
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
