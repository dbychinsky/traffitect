import { describe, expect, it } from 'vitest';
import type { RoadPoint } from '#/roads/model';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import {
    getLineOffset,
    getTaperProgress,
    sampleLine,
    type OffsetLine,
    type TaperShape,
} from '#/roads/widening/taperGeometry';
import {
    createLaneAddition,
    createLeftTurnLane,
    createOneSidedWidening,
    createRightTurnLane,
    getConceptEdge,
    LANE,
    type WideningConcept,
} from '#/roads/widening/wideningConcepts';
import { createWideningLayout } from '#/roads/widening/wideningLayout';

const SHAPES: readonly TaperShape[] = ['straight', 'reverse-curve'];
/** A driver or a curb must not turn more than this between two points. */
const LARGEST_SMOOTH_TURN: number = (4 * Math.PI) / 180;

const CONCEPTS: readonly (readonly [string, WideningConcept])[] =
    SHAPES.flatMap((shape) => [
        [`both sides, ${shape}`, createLaneAddition(shape, true)] as const,
        [`one lane, ${shape}`, createLaneAddition(shape, false)] as const,
        [`one side, ${shape}`, createOneSidedWidening(shape)] as const,
        [`right turn, ${shape}`, createRightTurnLane(shape)] as const,
        [`left turn, ${shape}`, createLeftTurnLane(shape)] as const,
    ]);

const getWidth = (concept: WideningConcept, station: number): number =>
    getConceptEdge(concept, -1, station) + getConceptEdge(concept, 1, station);

const getRealTapers = ({ tapers }: OffsetLine): OffsetLine['tapers'] =>
    tapers.filter(({ length }) => length > 0);

/** Returns the largest change of direction between two parts of a path. */
function getLargestTurn(points: readonly RoadPoint[]): number {
    return points.slice(1, -1).reduce((largest, point, index) => {
        const previous: RoadPoint = points[index];
        const next: RoadPoint = points[index + 2];
        const cross: number =
            (point.x - previous.x) * (next.z - point.z) -
            (point.z - previous.z) * (next.x - point.x);

        return Math.max(
            largest,
            Math.asin(
                Math.min(
                    1,
                    Math.abs(cross) /
                        (calculateDistance(previous, point) *
                            calculateDistance(point, next)),
                ),
            ),
        );
    }, 0);
}

describe('taper shapes', () => {
    it.each(SHAPES)('leaves both ends of a %s taper in parallel', (shape) => {
        const step: number = 0.001;

        expect(getTaperProgress(shape, 0)).toBe(0);
        expect(getTaperProgress(shape, 0.5)).toBeCloseTo(0.5);
        expect(getTaperProgress(shape, 1)).toBe(1);
        expect(getTaperProgress(shape, step) / step).toBeLessThan(0.02);
        expect((1 - getTaperProgress(shape, 1 - step)) / step).toBeLessThan(
            0.02,
        );
    });

    it.each(SHAPES)('never moves a %s taper back', (shape) => {
        let previous: number = 0;
        for (let index = 1; index <= 100; index += 1) {
            const progress: number = getTaperProgress(shape, index / 100);
            expect(progress).toBeGreaterThanOrEqual(previous);
            previous = progress;
        }
    });
});

describe('widening concepts', () => {
    it.each(CONCEPTS)('has smooth curbs and driver paths: %s', (_, concept) => {
        const { junction, lanePaths, left, right } = concept;
        const end: number = junction === null ? 40 : junction.station - 0.1;

        for (const points of [
            sampleLine(left, -40, end),
            sampleLine(right, -40, end),
            ...lanePaths.map((path) =>
                sampleLine(path.line, path.start, path.end),
            ),
        ]) {
            expect(getLargestTurn(points)).toBeLessThan(LARGEST_SMOOTH_TURN);
        }
    });

    it.each(CONCEPTS)(
        'keeps its width outside the tapers: %s',
        (_, concept) => {
            const tapers = [concept.left, concept.right].flatMap(getRealTapers);
            const start: number = Math.min(
                ...tapers.map((taper) => taper.start),
            );

            expect(getWidth(concept, start)).toBeCloseTo(2 * LANE);
            expect(getWidth(concept, -40)).toBeCloseTo(2 * LANE);
            for (const { length, start: taperStart } of tapers) {
                // Every taper ends in a part with a whole number of lanes.
                const lanes: number =
                    getWidth(concept, taperStart + length) / LANE;
                if (
                    tapers.every(
                        (other) =>
                            other.start >= taperStart + length ||
                            other.start + other.length <= taperStart + length,
                    )
                ) {
                    expect(lanes).toBeCloseTo(Math.round(lanes));
                }
            }
        },
    );

    it.each(CONCEPTS)(
        'keeps paint and drivers on the road: %s',
        (_, concept) => {
            const { lanePaths, lines, junction } = concept;
            const farEnd: number = junction?.station ?? 40;

            for (const { end, line, start } of lines) {
                for (const { x, z } of sampleLine(line, start, end)) {
                    expect(z).toBeLessThan(getConceptEdge(concept, 1, x));
                    expect(-z).toBeLessThan(getConceptEdge(concept, -1, x));
                }
            }
            for (const { end, line, start } of lanePaths) {
                for (const { x, z } of sampleLine(
                    line,
                    start,
                    Math.min(end, farEnd - 0.1),
                )) {
                    const margin: number = LANE / 2 - 0.001;
                    expect(z).toBeLessThan(
                        getConceptEdge(concept, 1, x) - margin,
                    );
                    expect(-z).toBeLessThan(
                        getConceptEdge(concept, -1, x) - margin,
                    );
                }
            }
        },
    );

    it.each(SHAPES)('keeps the left curb of asymmetric roads: %s', (shape) => {
        for (const { left } of [
            createLaneAddition(shape, false),
            createOneSidedWidening(shape),
            createRightTurnLane(shape),
        ]) {
            expect(left).toEqual({ offset: -LANE, tapers: [] });
        }
    });

    it.each(SHAPES)('starts a lane line at the full width: %s', (shape) => {
        for (const concept of [
            createLaneAddition(shape, false),
            createOneSidedWidening(shape),
        ]) {
            const opening =
                concept.right.tapers[concept.right.tapers.length - 1];
            const laneLine = concept.lines.find(
                ({ line, pattern }) =>
                    pattern === 'dashed' &&
                    line.offset > 0 &&
                    line.offset < getLineOffset(concept.right, 40),
            );
            const end: number = opening.start + opening.length;

            expect(laneLine?.start).toBeCloseTo(end);
            expect(
                concept.lines.find(({ pattern }) => pattern === 'dotted')?.end,
            ).toBeCloseTo(end);
        }
    });

    it.each(CONCEPTS)(
        'creates valid pavement and markings: %s',
        (_, concept) => {
            const { markings, pavement } = createWideningLayout(concept);
            const ids = markings.map(({ id }) => id);

            expect(new Set(ids).size).toBe(ids.length);
            for (const { points } of pavement) {
                const area: number = points.reduce((sum, point, index) => {
                    const next = points[(index + 1) % points.length];

                    return sum + (point.x * next.z - next.x * point.z) / 2;
                }, 0);
                expect(Math.abs(area)).toBeGreaterThan(0);
            }
        },
    );
});
