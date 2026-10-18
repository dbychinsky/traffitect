import { describe, expect, it } from 'vitest';
import {
    phase3SupportedFixtures,
    type Phase3Fixture,
} from '#/geometry/phase3Fixtures';
import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';

const WARMUP_ITERATIONS = 5;
const SAMPLE_ITERATIONS = 25;
const BENCHMARK_FIXTURE_IDS = [
    'short-positive-road',
    'orthogonal-crossing',
    'two-by-two-grid',
    'closed-rectangular-loop',
] as const;

describe('Phase 3 bounded geometry benchmark', () => {
    it('records compilation timing without enforcing a speed target', () => {
        const fixtures = BENCHMARK_FIXTURE_IDS.map((id) => findFixture(id));
        const measurements = fixtures.map(measureFixture);

        for (const measurement of measurements) {
            expect(measurement.successfulSamples).toBe(SAMPLE_ITERATIONS);
        }
        console.log(
            `PHASE3_BENCHMARK ${JSON.stringify({
                node: process.version,
                platform: process.platform,
                architecture: process.arch,
                warmupIterations: WARMUP_ITERATIONS,
                sampleIterations: SAMPLE_ITERATIONS,
                measurements,
            })}`,
        );
    });
});

function findFixture(id: string): Phase3Fixture {
    const fixture = phase3SupportedFixtures.find(
        (candidate) => candidate.id === id,
    );
    if (fixture === undefined) {
        throw new Error(`Missing Phase 3 benchmark fixture '${id}'.`);
    }
    return fixture;
}

function measureFixture(fixture: Phase3Fixture): {
    readonly fixtureId: string;
    readonly successfulSamples: number;
    readonly averageMilliseconds: number;
    readonly p95Milliseconds: number;
} {
    for (let iteration = 0; iteration < WARMUP_ITERATIONS; iteration += 1) {
        expect(compileRoadGeometry(fixture.network).status).toBe('valid');
    }
    const samples: number[] = [];
    let successfulSamples = 0;
    for (let iteration = 0; iteration < SAMPLE_ITERATIONS; iteration += 1) {
        const started = performance.now();
        const result = compileRoadGeometry(fixture.network);
        samples.push(performance.now() - started);
        if (result.status === 'valid') {
            successfulSamples += 1;
        }
    }
    samples.sort((first, second) => first - second);
    return {
        fixtureId: fixture.id,
        successfulSamples,
        averageMilliseconds:
            samples.reduce((total, sample) => total + sample, 0) /
            samples.length,
        p95Milliseconds: samples[Math.ceil(samples.length * 0.95) - 1]!,
    };
}
