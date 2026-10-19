import { describe, expect, it } from 'vitest';
import { areaTwice, symmetricDifference } from '#/geometry/clipper2Adapter';
import {
    intersectCenterlines,
    resolveCenterlineGeometry,
} from '#/geometry/roadCenterlineGeometry';
import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';
import {
    createClipper2M41AcceptedNetwork,
    createClipper2M41RejectedNetwork,
} from '#/geometry/fixtures/clipper2M41IntersectionFixture';

describe('M4.1 cubic crossing regression', () => {
    it('keeps the reported accepted eight-segment state valid', () => {
        const result = compileRoadGeometry(createClipper2M41AcceptedNetwork());

        expect(result.status).toBe('valid');
    });

    it('accepts the exact candidate after stable cubic refinement', () => {
        const network = createClipper2M41RejectedNetwork();
        const result = compileRoadGeometry(network);

        expect(result.status).toBe('valid');
        if (result.status === 'rejected') {
            return;
        }
        expect(result.diagnostics).toEqual([]);
        expect(result.value.segments).toHaveLength(9);
        expect(result.value.junctions).toHaveLength(6);
        expect(areaTwice(result.value.required)).toBe(
            areaTwice(result.value.produced),
        );
        expect(areaTwice(result.value.produced)).toBe(
            areaTwice(result.value.partitioned),
        );
        const requiredDifference = symmetricDifference(
            result.value.required.components,
            result.value.produced.components,
        );
        const partitionDifference = symmetricDifference(
            result.value.produced.components,
            result.value.partitioned.components,
        );
        expect(requiredDifference.ok).toBe(true);
        expect(partitionDifference.ok).toBe(true);
        if (requiredDifference.ok && partitionDifference.ok) {
            expect(areaTwice(requiredDifference.value)).toBe(0n);
            expect(areaTwice(partitionDifference.value)).toBe(0n);
        }
    });

    it('proves both reported centerline crossings are interior geometry events', () => {
        const network = createClipper2M41RejectedNetwork();
        const segment3 = network.segments['segment-3']!;
        const segment5 = network.segments['segment-5']!;
        const segment9 = network.segments['segment-9']!;
        const geometry9 = resolveCenterlineGeometry(
            segment9,
            network.nodes[segment9.startNodeId]!.position,
            network.nodes[segment9.endNodeId]!.position,
        );
        const intersections = [segment3, segment5].map((segment) =>
            intersectCenterlines(
                resolveCenterlineGeometry(
                    segment,
                    network.nodes[segment.startNodeId]!.position,
                    network.nodes[segment.endNodeId]!.position,
                ),
                geometry9,
            ),
        );

        expect(intersections[0]).toHaveLength(1);
        expect(intersections[1]).toHaveLength(1);
        for (const intersection of intersections.flat()) {
            expect(intersection.firstParameter).toBeGreaterThan(0);
            expect(intersection.firstParameter).toBeLessThan(1);
            expect(intersection.secondParameter).toBeGreaterThan(0);
            expect(intersection.secondParameter).toBeLessThan(1);
        }
        expect(intersections[0]![0]!.position.x).toBeCloseTo(0, 5);
        expect(intersections[0]![0]!.position.z).toBeCloseTo(0.228, 3);
        expect(intersections[1]![0]!.position.x).toBeCloseTo(2.669, 3);
        expect(intersections[1]![0]!.position.z).toBeCloseTo(3, 5);
    });
});
