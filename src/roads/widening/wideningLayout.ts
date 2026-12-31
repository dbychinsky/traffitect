import type { RoadPoint } from '#/roads/model';
import type { RoadPavementJunction } from '#/roads/roadGeometry';
import {
    calculateRoadPathLength,
    offsetPoint,
} from '#/roads/roadNetworkPrimitives';
import { offsetRoadPath } from '#/roads/markings/roadMarkingPathGeometry';
import {
    createLaneUseArrowPolygons,
    type LaneUseArrowId,
} from '#/roads/markings/pavementSymbolGeometry';
import {
    layoutPavementWords,
    placePavementWords,
} from '#/roads/markings/pavementWordGeometry';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import type {
    RoadMarking,
    RoadMarkingParent,
    RoadMarkingPath,
} from '#/roads/markings/roadMarkings';
import {
    markingFeetToScene,
    METRES_PER_FOOT,
    US_MARKING_DIMENSIONS,
} from '#/roads/markings/usMarkingReference';
import {
    getLineOffset,
    getTaperStations,
    moveLine,
    sampleLine,
    type OffsetLine,
} from '#/roads/widening/taperGeometry';
import {
    CORNER_RADIUS,
    getConceptEdge,
    getMouthDistance,
    LANE,
    ROAD_END,
    STOP_LINE_SETBACK,
    type ConceptLine,
    type ConceptSymbol,
    type WideningConcept,
} from '#/roads/widening/wideningConcepts';

/** Contains everything that the renderer of roads needs for one concept. */
export interface WideningLayout {
    readonly markings: readonly RoadMarking[];
    readonly pavement: readonly RoadPavementJunction[];
}

type Move = (point: RoadPoint) => RoadPoint;
type LineStyle = Omit<ConceptLine, 'end' | 'line' | 'secondLine' | 'start'>;

const STANDARD = DEFAULT_ROAD_MARKING_STANDARD;
const PARENT: RoadMarkingParent = { id: 'widening', type: 'section' };
/** A dotted line has 3 ft of paint and gaps of 9 ft (MUTCD 3A.04). */
const DOT_LENGTH: number = markingFeetToScene(3);
const DOT_GAP: number = markingFeetToScene(9);
const HATCH_WIDTH: number = markingFeetToScene(
    US_MARKING_DIMENSIONS.crosshatchLineWidth,
);
const HATCH_SPACING: number = markingFeetToScene(
    US_MARKING_DIMENSIONS.crosshatchSpacing,
);
/** A narrower part of a painted island has no hatching. */
const HATCH_MINIMUM_WIDTH: number = 0.14;
const CORNER_SEGMENTS: number = 12;
const CROSSWALK_DEPTH: number = markingFeetToScene(
    US_MARKING_DIMENSIONS.crosswalkDepth,
);
const CROSSWALK_BAR: number = markingFeetToScene(
    US_MARKING_DIMENSIONS.crosswalkBarWidth,
);
const CROSSWALK_STEP: number =
    CROSSWALK_BAR + markingFeetToScene(US_MARKING_DIMENSIONS.crosswalkBarGap);

const keepPlace: Move = (point) => point;

/** Turns a point around the middle of a junction on the x axis. */
function turnAround(station: number, quarters: 1 | 2 | 3): Move {
    const [cosine, sine] = (
        [
            [0, 1],
            [-1, 0],
            [0, -1],
        ] as const
    )[quarters - 1];

    return ({ x, z }) => ({
        x: station + (x - station) * cosine - z * sine,
        z: (x - station) * sine + z * cosine,
    });
}

/** Creates the pavement and the markings of a concept. */
export function createWideningLayout(concept: WideningConcept): WideningLayout {
    return {
        markings: createMarkings(concept),
        pavement: createPavement(concept).map((points) => ({
            pathPoints: null,
            pathProfiles: null,
            points,
        })),
    };
}

/** Splits the pavement into small convex parts. */
function createPavement(
    concept: WideningConcept,
): readonly (readonly RoadPoint[])[] {
    const { junction, left, right } = concept;
    const road = createStrip(left, right);
    if (junction === null) return road;

    const { station } = junction;
    const corners = ([-1, 1] as const).flatMap((sideX) =>
        ([-1, 1] as const).flatMap((sideZ) =>
            createCorner(
                {
                    x: station + sideX * LANE,
                    z:
                        sideZ *
                        getConceptEdge(concept, sideZ, station + sideX * 0.01),
                },
                sideX,
                sideZ,
            ),
        ),
    );

    return [
        ...road,
        [
            { x: station - LANE, z: -ROAD_END },
            { x: station + LANE, z: -ROAD_END },
            { x: station + LANE, z: ROAD_END },
            { x: station - LANE, z: ROAD_END },
        ],
        ...corners,
    ];
}

function createStrip(
    left: OffsetLine,
    right: OffsetLine,
): readonly (readonly RoadPoint[])[] {
    const stations = getTaperStations([left, right], -ROAD_END, ROAD_END);
    const steps: ReadonlySet<number> = new Set(
        [...left.tapers, ...right.tapers]
            .filter(({ length }) => length === 0)
            .map(({ start }) => start),
    );

    return stations.slice(1).map((end, index) => {
        const start: number = stations[index];
        // A step belongs to the part behind it.
        const last: number = steps.has(end) ? end - 0.0001 : end;

        return [
            { x: start, z: getLineOffset(left, start) },
            { x: end, z: getLineOffset(left, last) },
            { x: end, z: getLineOffset(right, last) },
            { x: start, z: getLineOffset(right, start) },
        ];
    });
}

/** Paves the inside of a rounded curb between two roads. */
function createCorner(
    corner: RoadPoint,
    sideX: -1 | 1,
    sideZ: -1 | 1,
): readonly (readonly RoadPoint[])[] {
    const arc = Array.from({ length: CORNER_SEGMENTS + 1 }, (_, index) => {
        const angle: number = (index / CORNER_SEGMENTS) * (Math.PI / 2);

        return {
            x: corner.x + sideX * CORNER_RADIUS * (1 - Math.sin(angle)),
            z: corner.z + sideZ * CORNER_RADIUS * (1 - Math.cos(angle)),
        };
    });

    return arc.slice(1).map((end, index) => [corner, arc[index], end]);
}

function createMarkings(concept: WideningConcept): readonly RoadMarking[] {
    const { junction, left, lines, right, symbols } = concept;
    const edges: readonly OffsetLine[] = [
        moveLine(left, STANDARD.edgeInset),
        moveLine(right, -STANDARD.edgeInset),
    ];
    if (junction === null) {
        return [
            ...edges.flatMap((line, index) =>
                createEdgeLine(`edge-${index}`, line, -ROAD_END, ROAD_END),
            ),
            ...lines.flatMap((line, index) =>
                createLine(`line-${index}`, line, keepPlace),
            ),
        ];
    }

    const { isMirrored, station } = junction;
    const mouth: number = getMouthDistance(LANE);
    const across: number = Math.max(
        ...([-1, 1] as const).flatMap((side) =>
            [-0.01, 0.01].map((shift) =>
                getConceptEdge(concept, side, station + shift),
            ),
        ),
    );
    const createApproach = (id: string, move: Move): readonly RoadMarking[] => [
        ...lines.flatMap((line, index) =>
            createLine(`${id}-line-${index}`, line, move),
        ),
        ...symbols.map((symbol, index) =>
            createSymbol(`${id}-symbol-${index}`, symbol, move),
        ),
    ];
    const createStop = (
        id: string,
        distance: number,
        edgeLeft: number,
        edgeRight: number,
        center: number,
        move: Move,
    ): readonly RoadMarking[] =>
        createStopLineAndCrosswalk(
            id,
            station - distance,
            [edgeLeft, edgeRight],
            center,
            move,
        );
    const nearRight: number = getConceptEdge(concept, 1, station - 0.01);
    const nearLeft: number = getConceptEdge(concept, -1, station - 0.01);
    const farRight: number = getConceptEdge(concept, 1, station + 0.01);
    const farLeft: number = getConceptEdge(concept, -1, station + 0.01);
    const center: number = isMirrored ? -LANE / 2 : 0;
    const opposite: Move = turnAround(station, 2);

    return [
        ...edges.flatMap((line, index) => [
            ...createEdgeLine(
                `edge-${index}-near`,
                line,
                -ROAD_END,
                station - mouth,
            ),
            ...createEdgeLine(
                `edge-${index}-far`,
                line,
                station + mouth,
                ROAD_END,
            ),
        ]),
        ...createApproach('near', keepPlace),
        ...createStop('near', mouth, nearLeft, nearRight, center, keepPlace),
        ...(isMirrored
            ? createApproach('far', opposite)
            : createPlainApproach('far', station, mouth, opposite)),
        ...createStop('far', mouth, farRight, farLeft, center, opposite),
        ...([1, 3] as const).flatMap((quarters) => {
            const move: Move = turnAround(station, quarters);
            const id: string = `cross-${quarters}`;
            const distance: number = across + CORNER_RADIUS;

            return [
                ...createPlainApproach(id, station, distance, move),
                ...[-1, 1].flatMap((side) =>
                    createEdgeLine(
                        `${id}-edge-${side}`,
                        {
                            offset: side * (LANE - STANDARD.edgeInset),
                            tapers: [],
                        },
                        station - ROAD_END,
                        station - distance,
                        move,
                    ),
                ),
                ...createStop(id, distance, LANE, LANE, 0, move),
            ];
        }),
    ];
}

/** Marks a road of two lanes in front of a junction. */
function createPlainApproach(
    id: string,
    station: number,
    distance: number,
    move: Move,
): readonly RoadMarking[] {
    return createLine(
        `${id}-center`,
        {
            color: 'yellow',
            end: station - distance - STOP_LINE_SETBACK,
            line: { offset: 0, tapers: [] },
            pattern: 'double-solid',
            start: station - ROAD_END,
        },
        move,
    );
}

function createEdgeLine(
    id: string,
    line: OffsetLine,
    start: number,
    end: number,
    move: Move = keepPlace,
): readonly RoadMarking[] {
    return createLine(
        id,
        { color: 'white', end, line, pattern: 'solid', start },
        move,
    );
}

function createLine(
    id: string,
    { end, line, secondLine, start, ...style }: ConceptLine,
    move: Move,
): readonly RoadMarking[] {
    if (style.pattern === 'hatched') {
        return secondLine === undefined
            ? []
            : createHatching(id, line, secondLine, start, end, move);
    }

    return [createPaint(id, sampleLine(line, start, end).map(move), style)];
}

function createPaint(
    id: string,
    points: readonly RoadPoint[],
    { color, pattern }: LineStyle,
    width: number = STANDARD.lineWidth,
): RoadMarking {
    const base = {
        color,
        id,
        parent: PARENT,
        role: 'profile-transition',
        width,
    } as const;

    switch (pattern) {
        case 'double-solid': {
            const lineGap: number = STANDARD.doubleSolidLineGap;

            return {
                ...base,
                kind: 'double-solid-line',
                lineGap,
                paths: [
                    createPath(offsetRoadPath(points, -lineGap / 2)),
                    createPath(offsetRoadPath(points, lineGap / 2)),
                ],
            };
        }
        case 'dashed':
        case 'dotted':
            return {
                ...base,
                dashLength:
                    pattern === 'dotted' ? DOT_LENGTH : STANDARD.dashLength,
                gapLength: pattern === 'dotted' ? DOT_GAP : STANDARD.dashGap,
                kind: 'dashed-line',
                path: createPath(points),
                shouldSuppressShortDash: false,
            };
        default:
            return { ...base, kind: 'solid-line', path: createPath(points) };
    }
}

function createPath(points: readonly RoadPoint[]): RoadMarkingPath {
    return {
        endDistance: calculateRoadPathLength(points),
        points,
        startDistance: 0,
    };
}

/** Fills a painted island with diagonal lines that lead back to the lane. */
function createHatching(
    id: string,
    left: OffsetLine,
    right: OffsetLine,
    start: number,
    end: number,
    move: Move,
): readonly RoadMarking[] {
    const count: number = Math.floor((end - start) / HATCH_SPACING);

    return Array.from({ length: count }, (_, index) => {
        const station: number = start + (index + 1) * HATCH_SPACING;
        const width: number =
            getLineOffset(right, station) - getLineOffset(left, station);
        if (width < HATCH_MINIMUM_WIDTH) return null;

        const points: readonly RoadPoint[] = [
            { x: station - width / 2, z: getLineOffset(left, station) },
            { x: station + width / 2, z: getLineOffset(right, station) },
        ];

        return createPaint(
            `${id}-${index}`,
            points.map(move),
            { color: 'yellow', pattern: 'solid' },
            HATCH_WIDTH,
        );
    }).filter((marking) => marking !== null);
}

function createSymbol(
    id: string,
    { offset, station, symbol }: ConceptSymbol,
    move: Move,
): RoadMarking {
    const center: RoadPoint = move({ x: station, z: offset });
    const ahead: RoadPoint = move({ x: station + 1, z: offset });
    const pose = {
        center,
        direction: { x: ahead.x - center.x, z: ahead.z - center.z },
    };
    const base = {
        color: 'white',
        id,
        kind: 'pavement-symbol',
        parent: PARENT,
    } as const;
    if (symbol !== 'ONLY') {
        const arrow: LaneUseArrowId = symbol;

        return {
            ...base,
            polygons: createLaneUseArrowPolygons(arrow, pose),
            role: 'directional-guidance',
            symbol: { arrow, type: 'lane-use-arrow' },
        };
    }

    const word = layoutPavementWords([symbol], {
        maximumWidth: 8 * METRES_PER_FOOT,
    });
    if (word === null) throw new Error(`Cannot paint the word ${symbol}.`);

    return {
        ...base,
        polygons: placePavementWords(word, pose),
        role: 'pavement-message',
        symbol: { type: 'word-message', words: [symbol] },
    };
}

/** Marks the end of an approach that drives towards positive x. */
function createStopLineAndCrosswalk(
    id: string,
    mouth: number,
    [left, right]: readonly [left: number, right: number],
    center: number,
    move: Move,
): readonly RoadMarking[] {
    const bars: number = Math.floor((left + right - 0.1) / CROSSWALK_STEP);
    const crosswalkStart: number = mouth - CROSSWALK_DEPTH;
    const firstBar: number = (right - left - (bars - 1) * CROSSWALK_STEP) / 2;
    const stop: number = mouth - STOP_LINE_SETBACK;
    const stopPoints: readonly RoadPoint[] = [
        { x: stop, z: center + 0.04 },
        { x: stop, z: right - STANDARD.edgeInset },
    ];

    return [
        {
            color: 'white',
            id: `${id}-stop`,
            kind: 'stop-line',
            parent: PARENT,
            path: createPath(stopPoints.map(move)),
            role: 'traffic-control',
            width: STANDARD.trafficControl.stopLineWidth,
        },
        {
            color: 'white',
            id: `${id}-crosswalk`,
            kind: 'pavement-symbol',
            parent: PARENT,
            polygons: Array.from({ length: bars }, (_, index) => {
                const z: number = firstBar + index * CROSSWALK_STEP;
                const corner: RoadPoint = {
                    x: crosswalkStart,
                    z: z - CROSSWALK_BAR / 2,
                };

                return [
                    corner,
                    offsetPoint(corner, { x: 1, z: 0 }, CROSSWALK_DEPTH),
                    {
                        x: crosswalkStart + CROSSWALK_DEPTH,
                        z: z + CROSSWALK_BAR / 2,
                    },
                    { x: crosswalkStart, z: z + CROSSWALK_BAR / 2 },
                ].map(move);
            }),
            role: 'channelizing',
            symbol: { type: 'island-outline' },
        },
    ];
}
