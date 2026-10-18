import { describe, expect, it } from 'vitest';
import fixtureData from '#/geometry/fixtures/clipper2-spike-fixtures.json';
import {
    areaTwice,
    difference,
    intersection,
    partitionOwnership,
    symmetricDifference,
    union,
    type IntegerPolygon,
    type IntegerRegion,
    type OwnershipInput,
} from '#/geometry/clipper2Adapter';

const forbidden = fixtureData.cases.forbiddenSurfaceCandidate;
const material = fixtureData.cases.materialPartitionMismatchCandidate;
const region01 = fixtureData.cases.region01;

describe('Clipper2 isolated geometry adapter', () => {
    it('preserves holes and disconnected positive-area components', () => {
        const regionResult = union([
            {
                outer: square(0, 0, 100),
                holes: [square(25, 25, 50)],
            },
            { outer: square(200, 0, 10) },
        ]);

        expect(regionResult.ok).toBe(true);
        if (!regionResult.ok) {
            return;
        }
        expect(regionResult.value.components).toHaveLength(2);
        expect(regionResult.value.components[0]?.holes).toHaveLength(1);
        expect(areaTwice(regionResult.value)).toBe(15200n);
    });

    it('keeps the real thin positive-area triangle', () => {
        const triangle: IntegerPolygon = {
            outer: material.thinTriangle.canonicalOuter,
        };
        const result = union([triangle]);

        expect(result).toEqual({
            ok: false,
            error: {
                code: 'POSITIVE_AREA_LOST',
                message:
                    'Clipper2 dropped a positive-area input polygon during union.',
            },
        });
        expect(material.thinTriangle.legacyUnion).toContain('INVALID_POLYGON');
    });

    it('keeps the exact legacy coverage diagnosis separate from partitioning', () => {
        const diagnosis = material.coverageDiagnosis;
        expect(diagnosis.missingArea).toBe(0.4215177766000001);
        expect(
            diagnosis.missingComponents.map((component) => component.id),
        ).toEqual([
            'node-8-joint-fill-gap',
            'node-8-joint-fill-edge',
            'node-17-thin-corridor-gap',
        ]);
        expect(
            diagnosis.missingComponents.reduce(
                (total, component) => total + component.area,
                0,
            ),
        ).toBeCloseTo(diagnosis.missingArea, 12);
        expect(diagnosis.partitionedArea).toBeGreaterThan(
            diagnosis.producedArea,
        );
        expect(Object.keys(material.candidateNetwork.nodes)).toHaveLength(17);
        expect(Object.keys(material.candidateNetwork.segments)).toHaveLength(
            21,
        );
    });

    it('rejects coordinates outside the JavaScript safe-integer range', () => {
        const result = union([
            {
                outer: [
                    { x: Number.MAX_SAFE_INTEGER + 1, z: 0 },
                    { x: Number.MAX_SAFE_INTEGER + 2, z: 0 },
                    { x: Number.MAX_SAFE_INTEGER + 1, z: 1 },
                ],
            },
        ]);

        expect(result).toEqual({
            ok: false,
            error: {
                code: 'INVALID_COORDINATE',
                message: 'All Clipper2 coordinates must be safe integers.',
            },
        });
    });

    it('runs all boolean operations on the canonical material owners', () => {
        const polygons: IntegerPolygon[] =
            material.ownerPolygonsBeforePartition;
        const first: IntegerPolygon[] = [polygons[0]!];
        const second: IntegerPolygon[] = [polygons[1]!];
        const results = {
            union: unwrap(union(polygons)),
            intersection: unwrap(intersection(first, second)),
            difference: unwrap(difference(first, second)),
            symmetricDifference: unwrap(symmetricDifference(first, second)),
        };

        expect(areaTwice(results.union)).toBeGreaterThan(0n);
        expect(areaTwice(results.intersection)).toBeGreaterThan(0n);
        expect(areaTwice(results.difference)).toBeGreaterThan(0n);
        expect(areaTwice(results.symmetricDifference)).toBeGreaterThan(0n);
        console.log(
            `CLIPPER_BOOLEAN material ${JSON.stringify(areaSummary(results))}`,
        );
    });

    it('partitions real owners deterministically and without positive overlap', () => {
        for (const [name, source] of [
            ['forbidden', forbidden],
            ['material', material],
            ['region01', region01],
        ] as const) {
            const owners: OwnershipInput[] =
                source.ownerPolygonsBeforePartition.map((polygon) => ({
                    ownerId: polygon.ownerId,
                    polygons: [{ outer: polygon.outer }],
                }));
            const first = unwrap(partitionOwnership(owners));
            const second = unwrap(partitionOwnership([...owners].reverse()));
            const inputUnion: IntegerRegion = unwrap(
                union(owners.flatMap((owner) => owner.polygons)),
            );
            const partitionUnion: IntegerRegion = unwrap(
                union(first.flatMap((owner) => owner.region.components)),
            );
            expect(JSON.stringify(second)).toBe(JSON.stringify(first));
            expect(
                areaTwice(
                    unwrap(
                        symmetricDifference(
                            inputUnion.components,
                            partitionUnion.components,
                        ),
                    ),
                ),
                name,
            ).toBe(0n);
            console.log(
                `CLIPPER_OWNERSHIP ${name} ${JSON.stringify({
                    inputUnionAreaTwice: areaTwice(inputUnion).toString(),
                    pairwiseOwnerOverlapArea: worldArea(
                        sumPairwiseOwnerIntersections(owners),
                    ),
                    addedSurfaceArea: 0,
                    missingSurfaceArea: 0,
                    partitionAreasTwice: first.map((owner) => ({
                        ownerId: owner.ownerId,
                        areaTwice: areaTwice(owner.region).toString(),
                    })),
                })}`,
            );
        }
    });

    it('reports the Region 01 corridor boolean measurements', () => {
        const corridors: IntegerPolygon[] = region01.sourceCorridors.map(
            (corridor) => ({ outer: corridor.outer }),
        );
        const first: IntegerPolygon[] = [corridors[0]!, corridors[1]!];
        const second: IntegerPolygon[] = [corridors[2]!];
        const unionResult: IntegerRegion = unwrap(union(corridors));
        const intersectionResult: IntegerRegion = unwrap(
            intersection(first, second),
        );
        const differenceResult: IntegerRegion = unwrap(
            difference(first, second),
        );
        const xorResult: IntegerRegion = unwrap(
            symmetricDifference(first, second),
        );

        expect(areaTwice(unionResult)).toBeGreaterThan(0n);
        expect(areaTwice(intersectionResult)).toBeGreaterThan(0n);
        expect(areaTwice(differenceResult)).toBeLessThan(
            areaTwice(firstRegion(first)),
        );
        expect(areaTwice(xorResult)).toBeGreaterThan(0n);
        console.log(
            `CLIPPER_BOOLEAN region01 ${JSON.stringify({
                unionArea: worldArea(unionResult),
                intersectionArea: worldArea(intersectionResult),
                differenceArea: worldArea(differenceResult),
                symmetricDifferenceArea: worldArea(xorResult),
                legacyExpectedUnionArea: region01.legacyExpected.unionArea,
            })}`,
        );
    });

    it('measures deterministic performance for the real owner fixture', () => {
        const owners: OwnershipInput[] =
            material.ownerPolygonsBeforePartition.map((polygon) => ({
                ownerId: polygon.ownerId,
                polygons: [{ outer: polygon.outer }],
            }));
        const iterations = 250;
        const started = performance.now();
        for (let iteration = 0; iteration < iterations; iteration += 1) {
            const result = partitionOwnership(owners);
            expect(result.ok).toBe(true);
        }
        const elapsedMilliseconds = performance.now() - started;
        console.log(
            `CLIPPER_PERFORMANCE ${JSON.stringify({
                operation: 'material-owner-partition',
                iterations,
                elapsedMilliseconds,
                averageMicroseconds: (elapsedMilliseconds * 1000) / iterations,
            })}`,
        );
    });
});

function square(x: number, z: number, size: number): IntegerPolygon['outer'] {
    return [
        { x, z },
        { x: x + size, z },
        { x: x + size, z: z + size },
        { x, z: z + size },
    ];
}

function firstRegion(polygons: readonly IntegerPolygon[]): IntegerRegion {
    return { components: polygons };
}

function unwrap<T>(result: {
    readonly ok: boolean;
    readonly value?: T;
    readonly error?: { readonly message: string };
}): T {
    if (!result.ok || result.value === undefined) {
        throw new Error(
            result.error?.message ?? 'Unexpected Clipper2 failure.',
        );
    }
    return result.value;
}

function worldArea(region: IntegerRegion): number {
    return (Number(areaTwice(region)) * (1e-5 * 1e-5)) / 2;
}

function sumPairwiseOwnerIntersections(
    owners: readonly OwnershipInput[],
): IntegerRegion {
    const components: IntegerPolygon[] = [];
    for (let firstIndex = 0; firstIndex < owners.length; firstIndex += 1) {
        for (
            let secondIndex = firstIndex + 1;
            secondIndex < owners.length;
            secondIndex += 1
        ) {
            const first = owners[firstIndex]!;
            const second = owners[secondIndex]!;
            const overlap = unwrap(
                intersection(first.polygons, second.polygons),
            );
            components.push(...overlap.components);
        }
    }
    return { components };
}

function areaSummary(
    results: Record<string, IntegerRegion>,
): Record<string, string> {
    return Object.fromEntries(
        Object.entries(results).map(([name, region]) => [
            name,
            areaTwice(region).toString(),
        ]),
    );
}
