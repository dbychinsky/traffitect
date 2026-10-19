import { describe, expect, it } from 'vitest';
import { areaTwice } from '#/geometry/clipper2Adapter';
import {
    adaptLegacyRoadNetwork,
    type LegacyRoadNetworkRecord,
    type LegacyRoadProfileCatalog,
    type LegacyRoadProfileDefinition,
    type LegacyRoadProfileId,
    type LegacyRoadSegmentRecord,
    type LegacyWorldPosition,
} from '#/geometry/legacyRoadNetworkAdapter';
import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';

describe('legacy straight road network adapter', () => {
    it('maps source-grounded straight records, profiles, IDs, and directions', () => {
        const result = adaptLegacyRoadNetwork(
            legacyNetwork(
                {
                    a: node('a', 0, 0),
                    b: node('b', 10, 0),
                    c: node('c', 10, 10),
                    d: node('d', 20, 10),
                },
                {
                    'road-z': segment('road-z', 'c', 'd', {
                        profileId: 'highway',
                        type: 'highway',
                    }),
                    'road-a': segment('road-a', 'b', 'a', {
                        type: 'street',
                    }),
                    'road-m': segment('road-m', 'b', 'c', {
                        profileId: 'wide',
                    }),
                },
            ),
        );

        expect(result.ok).toBe(true);
        if (!result.ok) {
            return;
        }

        expect(result.network.segments).toEqual({
            'road-a': {
                id: 'road-a',
                startNodeId: 'b',
                endNodeId: 'a',
                profileId: 'local',
            },
            'road-m': {
                id: 'road-m',
                startNodeId: 'b',
                endNodeId: 'c',
                profileId: 'wide',
            },
            'road-z': {
                id: 'road-z',
                startNodeId: 'c',
                endNodeId: 'd',
                profileId: 'highway',
            },
        });
        expect(result.network.profiles).toEqual({
            local: { id: 'local', width: 1.2 },
            wide: { id: 'wide', width: 2.4 },
            highway: { id: 'highway', width: 1.2 },
        });
        expect(result.idMappings.segmentIds).toEqual([
            { legacyId: 'road-a', currentId: 'road-a' },
            { legacyId: 'road-m', currentId: 'road-m' },
            { legacyId: 'road-z', currentId: 'road-z' },
        ]);
        expect(
            result.profileMappings.map((mapping) => mapping.metadata),
        ).toEqual([
            {
                id: 'local',
                label: 'Local road',
                directionalLaneCount: 1,
                totalLaneCount: 2,
                laneWidth: 0.6,
                materialRole: 'road',
            },
            {
                id: 'wide',
                label: 'Wide road',
                directionalLaneCount: 2,
                totalLaneCount: 4,
                laneWidth: 0.6,
                materialRole: 'road',
            },
            {
                id: 'highway',
                label: 'Highway',
                directionalLaneCount: 1,
                totalLaneCount: 2,
                laneWidth: 0.6,
                materialRole: 'highway',
            },
        ]);
    });

    it('is deterministic for shuffled records and repeated conversion', () => {
        const firstInput = legacyNetwork(
            {
                a: node('a', 0, 0),
                b: node('b', 8, 0),
                c: node('c', 8, 8),
            },
            {
                first: segment('first', 'a', 'b', { profileId: 'local' }),
                second: segment('second', 'b', 'c', { profileId: 'wide' }),
            },
        );
        const shuffledInput = legacyNetwork(
            {
                c: node('c', 8, 8),
                a: node('a', 0, 0),
                b: node('b', 8, 0),
            },
            {
                second: segment('second', 'b', 'c', { profileId: 'wide' }),
                first: segment('first', 'a', 'b', { profileId: 'local' }),
            },
        );

        const firstResult = adaptLegacyRoadNetwork(firstInput);
        const repeatedResult = adaptLegacyRoadNetwork(firstInput);
        const shuffledResult = adaptLegacyRoadNetwork(shuffledInput);

        expect(JSON.stringify(repeatedResult)).toBe(
            JSON.stringify(firstResult),
        );
        expect(JSON.stringify(shuffledResult)).toBe(
            JSON.stringify(firstResult),
        );
    });

    it('preserves explicit profile identity and legacy type fallback semantics', () => {
        const result = adaptLegacyRoadNetwork(
            legacyNetwork(
                {
                    a: node('a', 0, 0),
                    b: node('b', 2, 0),
                    c: node('c', 4, 0),
                    d: node('d', 6, 0),
                    e: node('e', 8, 0),
                    f: node('f', 10, 0),
                },
                {
                    localType: segment('localType', 'a', 'b', {
                        type: 'local',
                    }),
                    streetType: segment('streetType', 'b', 'c', {
                        type: 'street',
                    }),
                    highwayType: segment('highwayType', 'c', 'd', {
                        type: 'highway',
                    }),
                    explicitLocal: segment('explicitLocal', 'd', 'e', {
                        profileId: 'local',
                    }),
                    explicitWide: segment('explicitWide', 'e', 'f', {
                        profileId: 'wide',
                        type: 'street',
                    }),
                },
            ),
        );

        expect(result.ok).toBe(true);
        if (!result.ok) {
            return;
        }

        expect(
            Object.fromEntries(
                Object.values(result.network.segments).map((road) => [
                    road.id,
                    road.profileId,
                ]),
            ),
        ).toEqual({
            localType: 'local',
            streetType: 'local',
            highwayType: 'highway',
            explicitLocal: 'local',
            explicitWide: 'wide',
        });
    });

    it('produces a network accepted by the current compiler without compiling geometry', () => {
        const result = adaptLegacyRoadNetwork(createRegion01StraightSubset());

        expect(result.ok).toBe(true);
        if (!result.ok) {
            return;
        }

        const compilation = compileRoadGeometry(result.network);
        expect(compilation.status).toBe('valid');
        if (compilation.status !== 'valid') {
            return;
        }
        expect(areaTwice(compilation.value.required)).toBe(
            areaTwice(compilation.value.produced),
        );
        expect(
            compilation.value.sourceToCompiled.map(
                (mapping) => mapping.sourceSegmentId,
            ),
        ).toEqual([
            'segment-1',
            'segment-2',
            'segment-3',
            'segment-4',
            'segment-5',
            'segment-6',
        ]);
    });

    it('preserves one planar cubic record and mixed input atomically', () => {
        const cubicSegment: LegacyRoadSegmentRecord = {
            id: 'curve-1',
            startNodeId: 'a',
            endNodeId: 'b',
            profileId: 'local',
            geometry: {
                kind: 'cubic-bezier',
                startControl: position(2, 4),
                endControl: position(8, 4),
            },
        };
        const cubicResult = adaptLegacyRoadNetwork(
            legacyNetwork(
                { a: node('a', 0, 0), b: node('b', 10, 0) },
                { 'curve-1': cubicSegment },
            ),
        );
        const mixedResult = adaptLegacyRoadNetwork(
            legacyNetwork(
                {
                    a: node('a', 0, 0),
                    b: node('b', 10, 0),
                    c: node('c', 0, 10),
                },
                {
                    'curve-1': cubicSegment,
                    'straight-1': segment('straight-1', 'a', 'c', {
                        profileId: 'wide',
                    }),
                },
            ),
        );

        expect(cubicResult.ok).toBe(true);
        if (!cubicResult.ok) {
            return;
        }
        expect(cubicResult.network.segments['curve-1']?.geometry).toEqual({
            kind: 'cubic-bezier',
            startControl: { x: 2, z: 4 },
            endControl: { x: 8, z: 4 },
        });
        expect(mixedResult.ok).toBe(true);
        if (!mixedResult.ok) {
            return;
        }
        expect(mixedResult.network.segments['curve-1']?.geometry).toEqual({
            kind: 'cubic-bezier',
            startControl: { x: 2, z: 4 },
            endControl: { x: 8, z: 4 },
        });
        expect(mixedResult.idMappings.segmentIds).toEqual([
            { legacyId: 'curve-1', currentId: 'curve-1' },
            { legacyId: 'straight-1', currentId: 'straight-1' },
        ]);
        expect(
            mixedResult.network.segments['straight-1']?.geometry,
        ).toBeUndefined();
    });

    it('rejects elevated cubic controls without projecting them', () => {
        const result = adaptLegacyRoadNetwork(
            legacyNetwork(
                { a: node('a', 0, 0), b: node('b', 10, 0) },
                {
                    curve: {
                        ...segment('curve', 'a', 'b', { profileId: 'local' }),
                        geometry: {
                            kind: 'cubic-bezier',
                            startControl: { x: 2, y: 1, z: 4 },
                            endControl: position(8, 4),
                        },
                    },
                },
            ),
        );
        expect(result.ok).toBe(false);
        if (result.ok) {
            return;
        }
        expect(result.diagnostics[0]?.code).toBe('UNSUPPORTED_ELEVATION');
    });

    it('rejects invalid and ambiguous source references without partial output', () => {
        const invalidProfiles: LegacyRoadProfileCatalog = createProfileCatalog({
            local: {
                ...profileDefinition('local', 0),
            },
        });
        const cases: readonly [string, LegacyRoadNetworkRecord, string][] = [
            [
                'unknown profile',
                legacyNetwork(
                    { a: node('a', 0, 0), b: node('b', 4, 0) },
                    {
                        road: segment('road', 'a', 'b', {
                            profileId: 'express',
                        }),
                    },
                ),
                'UNKNOWN_PROFILE',
            ],
            [
                'missing node',
                legacyNetwork(
                    { a: node('a', 0, 0) },
                    {
                        road: segment('road', 'a', 'missing', {
                            profileId: 'local',
                        }),
                    },
                ),
                'MISSING_NODE',
            ],
            [
                'duplicate node ID',
                legacyNetwork(
                    {
                        alias: node('a', 0, 0),
                        a: node('a', 4, 0),
                        b: node('b', 8, 0),
                    },
                    { road: segment('road', 'a', 'b', { profileId: 'local' }) },
                ),
                'IDENTITY_MAPPING_CONFLICT',
            ],
            [
                'invalid coordinate',
                legacyNetwork(
                    { a: node('a', Number.NaN, 0), b: node('b', 4, 0) },
                    { road: segment('road', 'a', 'b', { profileId: 'local' }) },
                ),
                'INVALID_COORDINATE',
            ],
            [
                'invalid width',
                legacyNetwork(
                    { a: node('a', 0, 0), b: node('b', 4, 0) },
                    { road: segment('road', 'a', 'b', { profileId: 'local' }) },
                ),
                'INVALID_PROFILE_WIDTH',
            ],
            [
                'inconsistent type and profile',
                legacyNetwork(
                    { a: node('a', 0, 0), b: node('b', 4, 0) },
                    {
                        road: segment('road', 'a', 'b', {
                            profileId: 'local',
                            type: 'highway',
                        }),
                    },
                ),
                'INCONSISTENT_PROFILE_REFERENCE',
            ],
        ];

        for (const [name, input, expectedCode] of cases) {
            const result = adaptLegacyRoadNetwork(
                input,
                name === 'invalid width'
                    ? { profiles: invalidProfiles }
                    : undefined,
            );
            expect(result.ok, name).toBe(false);
            if (result.ok) {
                continue;
            }
            expect(
                result.diagnostics.map((item) => item.code),
                name,
            ).toContain(expectedCode);
            expect('network' in result, name).toBe(false);
        }
    });

    it('rejects missing profile references and unsupported elevations', () => {
        const missingProfile = adaptLegacyRoadNetwork(
            legacyNetwork(
                { a: node('a', 0, 0), b: node('b', 4, 0) },
                { road: segment('road', 'a', 'b') },
            ),
        );
        const elevatedNode = adaptLegacyRoadNetwork(
            legacyNetwork(
                { a: node('a', 0, 0, 1), b: node('b', 4, 0) },
                { road: segment('road', 'a', 'b', { profileId: 'local' }) },
            ),
        );

        expect(missingProfile.ok).toBe(false);
        expect(elevatedNode.ok).toBe(false);
        if (!missingProfile.ok && !elevatedNode.ok) {
            expect(missingProfile.diagnostics[0]?.code).toBe(
                'MISSING_PROFILE_REFERENCE',
            );
            expect(elevatedNode.diagnostics[0]?.code).toBe(
                'UNSUPPORTED_ELEVATION',
            );
        }
    });

    it('accepts an empty network and does not share source object references', () => {
        const emptyResult = adaptLegacyRoadNetwork(legacyNetwork({}, {}));
        const input = legacyNetwork(
            { a: node('a', 0, 0), b: node('b', 4, 0) },
            { road: segment('road', 'a', 'b', { profileId: 'local' }) },
        );
        const inputBefore = JSON.stringify(input);
        const result = adaptLegacyRoadNetwork(input);

        expect(emptyResult.ok).toBe(true);
        if (!emptyResult.ok || !result.ok) {
            return;
        }
        expect(emptyResult.network).toEqual({
            nodes: {},
            segments: {},
            profiles: {
                local: { id: 'local', width: 1.2 },
                wide: { id: 'wide', width: 2.4 },
                highway: { id: 'highway', width: 1.2 },
            },
        });
        expect(JSON.stringify(input)).toBe(inputBefore);
        expect(result.network.nodes.a).not.toBe(input.nodes.a);
        expect(result.network.nodes.a?.position).not.toBe(
            input.nodes.a.position,
        );
        expect(result.network.segments.road).not.toBe(input.segments.road);
    });
});

function legacyNetwork(
    nodes: Readonly<Record<string, LegacyRoadNetworkRecord['nodes'][string]>>,
    segments: Readonly<
        Record<string, LegacyRoadNetworkRecord['segments'][string]>
    >,
): LegacyRoadNetworkRecord {
    return {
        nodes,
        segments,
        nextNodeIndex: Object.keys(nodes).length + 1,
        nextSegmentIndex: Object.keys(segments).length + 1,
    };
}

function node(
    id: string,
    x: number,
    z: number,
    y: number = 0,
): LegacyRoadNetworkRecord['nodes'][string] {
    return { id, position: position(x, z, y) };
}

function segment(
    id: string,
    startNodeId: string,
    endNodeId: string,
    profile: Pick<LegacyRoadSegmentRecord, 'profileId' | 'type'> = {},
): LegacyRoadNetworkRecord['segments'][string] {
    return { id, startNodeId, endNodeId, ...profile };
}

function position(x: number, z: number, y: number = 0): LegacyWorldPosition {
    return { x, y, z };
}

function profileDefinition(
    id: LegacyRoadProfileId,
    width: number,
): LegacyRoadProfileDefinition {
    const laneCount: number = id === 'wide' ? 2 : 1;
    return {
        id,
        label: id,
        directionalLaneCount: laneCount,
        totalLaneCount: laneCount * 2,
        laneWidth: 0.6,
        width,
        materialRole: id === 'highway' ? 'highway' : 'road',
    };
}

function createProfileCatalog(
    overrides: Partial<
        Record<LegacyRoadProfileId, LegacyRoadProfileDefinition>
    > = {},
): LegacyRoadProfileCatalog {
    return {
        local: overrides.local ?? profileDefinition('local', 1.2),
        wide: overrides.wide ?? profileDefinition('wide', 2.4),
        highway: overrides.highway ?? profileDefinition('highway', 1.2),
    };
}

function createRegion01StraightSubset(): LegacyRoadNetworkRecord {
    return legacyNetwork(
        {
            'node-1': node('node-1', -11, -6),
            'node-2': node('node-2', 0, -6),
            'node-3': node('node-3', 11, -6),
            'node-4': node('node-4', 0, 3),
            'node-5': node('node-5', -9, 3),
            'node-6': node('node-6', 9, 3),
            'node-7': node('node-7', 0, 12),
        },
        {
            'segment-1': segment('segment-1', 'node-1', 'node-2', {
                profileId: 'highway',
            }),
            'segment-2': segment('segment-2', 'node-2', 'node-3', {
                profileId: 'highway',
            }),
            'segment-3': segment('segment-3', 'node-2', 'node-4', {
                profileId: 'local',
            }),
            'segment-4': segment('segment-4', 'node-5', 'node-4', {
                profileId: 'local',
            }),
            'segment-5': segment('segment-5', 'node-4', 'node-6', {
                profileId: 'local',
            }),
            'segment-6': segment('segment-6', 'node-4', 'node-7', {
                profileId: 'local',
            }),
        },
    );
}
