import { describe, expect, it } from 'vitest';
import {
    createCurveFromControlPoint,
    createCubicBezierArcLengthLookup,
    evaluateCubicBezier,
    flattenCubicBezier,
    projectPointOntoCubicBezier,
    reverseCubicBezier,
    sampleCubicBezierByDistance,
    splitCubicBezier,
    validateCubicBezier,
    type CubicBezierCurve,
} from '#/geometry/cubicBezier';

describe('cubic Bezier source geometry', () => {
    it('evaluates endpoints and the symmetric midpoint', () => {
        const curve = createCurve();

        expect(evaluateCubicBezier(curve, 0)).toEqual(curve.start);
        expect(evaluateCubicBezier(curve, 1)).toEqual(curve.end);
        expect(evaluateCubicBezier(curve, 0.5)).toEqual({ x: 5, z: 3.75 });
    });

    it('keeps the physical curve unchanged when reversing controls', () => {
        const curve = createCurve();
        const reversed = reverseCubicBezier(curve);

        expect(evaluateCubicBezier(reversed, 0.25)).toEqual(
            evaluateCubicBezier(curve, 0.75),
        );
        expect(
            flattenCubicBezier(reversed).map((point) => point.position),
        ).toEqual(
            flattenCubicBezier(curve)
                .map((point) => point.position)
                .reverse(),
        );
    });

    it('projects onto the bent centerline rather than its endpoint chord', () => {
        const curve = createCurve();
        const projection = projectPointOntoCubicBezier(curve, { x: 5, z: 3.7 });

        expect(projection.distanceSquared).toBeLessThan(0.2);
        expect(projection.parameter).toBeGreaterThan(0.25);
        expect(projection.parameter).toBeLessThan(0.75);
    });

    it('preserves endpoints and parameter order when splitting', () => {
        const curve = createCurve();
        const split = splitCubicBezier(curve, 0.4);

        expect(split.first.start).toEqual(curve.start);
        expect(split.second.end).toEqual(curve.end);
        expect(split.first.end).toEqual(split.second.start);
    });

    it('supports arc-length samples and validates endpoint tangents', () => {
        const curve = createCurve();
        const lookup = createCubicBezierArcLengthLookup(curve);
        const sample = sampleCubicBezierByDistance(
            curve,
            lookup,
            lookup.totalLength / 2,
        );

        expect(lookup.totalLength).toBeGreaterThan(10);
        expect(sample.position.z).toBeGreaterThan(2);
        expect(validateCubicBezier(curve)).toEqual({ ok: true });
        expect(
            validateCubicBezier({
                ...curve,
                startControl: curve.start,
            }),
        ).toEqual({ ok: false, error: 'zero-start-tangent' });
    });

    it('matches the legacy three-click quadratic bend convention', () => {
        const curve = createCurveFromControlPoint(
            { x: 0, z: 0 },
            { x: 5, z: 5 },
            { x: 10, z: 0 },
        );

        expect(curve.startControl.x).toBeCloseTo(10 / 3);
        expect(curve.startControl.z).toBeCloseTo(10 / 3);
        expect(curve.endControl.x).toBeCloseTo(20 / 3);
        expect(curve.endControl.z).toBeCloseTo(10 / 3);
    });
});

function createCurve(): CubicBezierCurve {
    return {
        start: { x: 0, z: 0 },
        startControl: { x: 0, z: 5 },
        endControl: { x: 10, z: 5 },
        end: { x: 10, z: 0 },
    };
}
