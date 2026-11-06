import { describe, expect, it } from 'vitest';
import {
    buildCircularReferenceGeometry,
    buildVariableCurvatureGeometry,
    EXPERIMENT_ROAD_WIDTH,
    type RoadGeometryResult,
    type ValidRoadGeometry,
} from './geometry';
import type { RoadPoint } from '#/roads/model';
import {
    createRoadGeometryFixturePoints,
    ROAD_GEOMETRY_FIXTURES,
} from './fixtures';

describe('variable-curvature road geometry', () => {
    it.each(ROAD_GEOMETRY_FIXTURES)(
        'creates a deterministic long-segment result for $label',
        (fixture) => {
            const points = createRoadGeometryFixturePoints(fixture, 'long');
            const firstResult: RoadGeometryResult =
                buildVariableCurvatureGeometry(points);
            const secondResult: RoadGeometryResult =
                buildVariableCurvatureGeometry(points);

            expect(firstResult).toEqual(secondResult);
        },
    );

    it('keeps a 0-degree continuation straight', () => {
        const points = createRoadGeometryFixturePoints(
            ROAD_GEOMETRY_FIXTURES[0],
            'long',
        );
        const result = expectValid(buildVariableCurvatureGeometry(points));

        expect(result.transitions).toHaveLength(0);
        expect(result.metrics.maximumCurvature).toBe(0);
        expect(
            result.centerline.every((sample) => sample.tangent.x > 0.999),
        ).toBe(true);
    });

    it.each([90, 133, 140])(
        'has tangent-continuous entry and exit for a %d-degree turn',
        (turnAngle) => {
            const fixture = {
                id: `turn-${turnAngle}`,
                label: `${turnAngle}-degree turn`,
                turnAnglesDegrees: [turnAngle],
            };
            const points = createRoadGeometryFixturePoints(fixture, 'long');
            const result = expectValid(buildVariableCurvatureGeometry(points));
            const transition = result.transitions[0];
            const incomingDirection = normalize(points[1].x, points[1].z);
            const outgoingVector = {
                x: points[2].x - points[1].x,
                z: points[2].z - points[1].z,
            };
            const outgoingDirection = normalize(
                outgoingVector.x,
                outgoingVector.z,
            );

            expect(dot(transition.startTangent, incomingDirection)).toBeCloseTo(
                1,
                4,
            );
            expect(dot(transition.endTangent, outgoingDirection)).toBeCloseTo(
                1,
                4,
            );
        },
    );

    it('keeps pavement width constant for a sharp turn', () => {
        const fixture = ROAD_GEOMETRY_FIXTURES.find(
            (candidate) => candidate.id === 'turn-140',
        )!;
        const points = createRoadGeometryFixturePoints(fixture, 'long');
        const result = expectValid(buildVariableCurvatureGeometry(points));

        result.centerline.forEach((sample, sampleIndex) => {
            const gap = distance(
                result.pavement.left[sampleIndex],
                result.pavement.right[sampleIndex],
            );

            expect(gap).toBeCloseTo(EXPERIMENT_ROAD_WIDTH, 5);
        });
        expect(result.metrics.maximumOffsetRatio).toBeLessThan(0.8);
    });

    it('mirrors left and right turns without changing validation', () => {
        const rightFixture = ROAD_GEOMETRY_FIXTURES.find(
            (fixture) => fixture.id === 'turn-140',
        )!;
        const leftFixture = ROAD_GEOMETRY_FIXTURES.find(
            (fixture) => fixture.id === 'turn-left-140',
        )!;
        const rightResult = expectValid(
            buildVariableCurvatureGeometry(
                createRoadGeometryFixturePoints(rightFixture, 'long'),
            ),
        );
        const leftResult = expectValid(
            buildVariableCurvatureGeometry(
                createRoadGeometryFixturePoints(leftFixture, 'long'),
            ),
        );

        expect(leftResult.metrics).toEqual(rightResult.metrics);
        expect(leftResult.transitions).toHaveLength(
            rightResult.transitions.length,
        );
    });

    it('does not make a short 140-degree transition appear valid', () => {
        const fixture = ROAD_GEOMETRY_FIXTURES.find(
            (candidate) => candidate.id === 'turn-140',
        )!;
        const result = buildVariableCurvatureGeometry(
            createRoadGeometryFixturePoints(fixture, 'short'),
        );

        expect(result.status).toBe('invalid');

        if (result.status !== 'invalid') {
            throw new Error('Expected short geometry to be invalid.');
        }

        expect([
            'insufficient-segment-length',
            'boundary-intersection',
        ]).toContain(result.reason);
    });

    it('rejects non-finite points before generating centerline samples', () => {
        const result = buildVariableCurvatureGeometry([
            { x: 0, z: 0 },
            { x: Number.NaN, z: 4 },
        ]);

        expect(result).toMatchObject({
            status: 'invalid',
            reason: 'non-finite-point',
        });
    });

    it('keeps a 140-degree transition invalid until both segments support it', () => {
        const angle: number = (140 * Math.PI) / 180;
        const createPoints = (segmentLength: number): readonly RoadPoint[] => [
            { x: 0, z: 0 },
            { x: segmentLength, z: 0 },
            {
                x: segmentLength + Math.cos(angle) * segmentLength,
                z: Math.sin(angle) * segmentLength,
            },
        ];
        const shortResult: RoadGeometryResult = buildVariableCurvatureGeometry(
            createPoints(5),
        );
        const supportedResult: RoadGeometryResult =
            buildVariableCurvatureGeometry(createPoints(6));

        expect(shortResult).toMatchObject({
            status: 'invalid',
            reason: 'boundary-intersection',
        });
        expect(supportedResult.status).toBe('valid');
    });

    it('handles two consecutive turns with one validated chain', () => {
        const fixture = ROAD_GEOMETRY_FIXTURES.find(
            (candidate) => candidate.id === 'consecutive',
        )!;
        const result = expectValid(
            buildVariableCurvatureGeometry(
                createRoadGeometryFixturePoints(fixture, 'long'),
            ),
        );

        expect(result.transitions).toHaveLength(2);
        expect(result.metrics.transitionLengths[0]).toBeGreaterThan(0);
        expect(result.metrics.transitionLengths[1]).toBeGreaterThan(0);
    });

    it.each([90, 133, 140])(
        'builds a same-input circular comparison for %d degrees',
        (turnAngle) => {
            const fixture = {
                id: `comparison-${turnAngle}`,
                label: `${turnAngle}-degree comparison`,
                turnAnglesDegrees: [turnAngle],
            };
            const points = createRoadGeometryFixturePoints(fixture, 'long');
            const variableResult = buildVariableCurvatureGeometry(points);
            const circularResult = buildCircularReferenceGeometry(points);

            expect(variableResult.status).toBe('valid');
            expect(circularResult.status).toBe('valid');
            expect(circularResult.model).toBe('circular-reference');
        },
    );
});

function expectValid(result: RoadGeometryResult): ValidRoadGeometry {
    expect(result.status).toBe('valid');

    if (result.status !== 'valid') {
        throw new Error(`Expected valid geometry, got ${result.reason}`);
    }

    return result;
}

function normalize(x: number, z: number): RoadPointLike {
    const length: number = Math.hypot(x, z);

    return { x: x / length, z: z / length };
}

function dot(first: RoadPointLike, second: RoadPointLike): number {
    return first.x * second.x + first.z * second.z;
}

function distance(first: RoadPointLike, second: RoadPointLike): number {
    return Math.hypot(second.x - first.x, second.z - first.z);
}

interface RoadPointLike {
    readonly x: number;
    readonly z: number;
}
