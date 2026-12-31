import { TWO_LANE_ROAD_WIDTH, type RoadProfile } from '#/roads/model';
import {
    createRoadNetwork,
    insertRoadSegment,
    type RoadNetwork,
} from '#/roads/network';
import {
    getLineOffset,
    moveLine,
    type OffsetLine,
    type Taper,
    type TaperShape,
} from '#/roads/widening/taperGeometry';

/**
 * Prototypes of road widening for a visual decision. The road network does not
 * use them. Every road follows the x axis, and its first direction drives
 * towards positive x, so its right side has positive offsets.
 */

/** Width of one lane, which stands for 12 ft. */
export const LANE: number = TWO_LANE_ROAD_WIDTH / 2;
/** Radius of the curbs at the junction of a concept, about 23 ft. */
export const CORNER_RADIUS: number = 1.2;
/** End of the shown roads. It lies far outside the picture. */
export const ROAD_END: number = 40;

const SPEED_LIMIT: number = 30;
/**
 * Length of a taper that moves or ends a lane, for each unit of its shift.
 * MUTCD uses L = W * S^2 / 60 below 45 mph.
 */
export const MERGE_TAPER_RATE: number = SPEED_LIMIT ** 2 / 60;
/** Length of a taper that opens a lane. AASHTO uses 8:1 up to 30 mph. */
export const OPENING_TAPER_RATE: number = 8;
/** Length of a turn lane behind its taper, about 90 ft. */
const STORAGE_LENGTH: number = 4.7;
/**
 * Distance between the end of a lane line and the taper that ends the lane.
 * MUTCD asks for much more, which does not fit between two junctions of a map.
 */
const LANE_END_NOTICE: number = 2.5;

/**
 * Part of a taper without a dotted line. The curb or the painted island is
 * still too close to the lane there.
 */
const UNMARKED_TAPER_SHARE: number = 1 / 3;

/** Describes how a line is painted. */
export type ConceptLinePattern =
    'dashed' | 'dotted' | 'double-solid' | 'hatched' | 'solid';

/** Describes one painted line between two stations. */
export interface ConceptLine {
    readonly color: 'white' | 'yellow';
    readonly end: number;
    readonly line: OffsetLine;
    readonly pattern: ConceptLinePattern;
    /** The other side of a hatched area. */
    readonly secondLine?: OffsetLine;
    readonly start: number;
}

export interface ConceptSymbol {
    readonly offset: number;
    readonly station: number;
    readonly symbol:
        | 'ONLY'
        | 'left'
        | 'right'
        | 'through'
        | 'through-left'
        | 'through-right';
}

/** Describes the way of a driver through the shown road. */
export interface LanePath {
    readonly end: number;
    readonly line: OffsetLine;
    readonly start: number;
}

/** Describes the junction at the end of a turn lane. */
export interface ConceptJunction {
    /** Repeats the lines of the approach on the opposite one. */
    readonly isMirrored: boolean;
    readonly station: number;
}

export interface WideningConcept {
    readonly junction: ConceptJunction | null;
    readonly lanePaths: readonly LanePath[];
    /** Left and right edge of the pavement. */
    readonly left: OffsetLine;
    readonly lines: readonly ConceptLine[];
    readonly right: OffsetLine;
    readonly symbols: readonly ConceptSymbol[];
}

/** Station where the wide road of most concepts starts. */
const FULL_WIDTH_STATION: number = 4;

const straightLine = (offset: number): OffsetLine => ({ offset, tapers: [] });

/** Creates a taper that ends at a station. */
function endTaper(
    end: number,
    shift: number,
    rate: number,
    shape: TaperShape,
): Taper {
    const length: number = Math.abs(shift) * rate;

    return { length, shape, shift, start: end - length };
}

/**
 * Adds one lane on the right, or on both sides.
 *
 * Both sides have their full width at the same station, but their lengths
 * differ. The right lane opens for its traffic, which needs a short taper. The
 * left lane ends for the opposite traffic, which has to merge.
 */
export function createLaneAddition(
    shape: TaperShape,
    isSymmetric: boolean,
): WideningConcept {
    const full: number = FULL_WIDTH_STATION;
    const opening: Taper = endTaper(full, LANE, OPENING_TAPER_RATE, shape);
    const ending: Taper = endTaper(full, -LANE, MERGE_TAPER_RATE, shape);
    const center: OffsetLine = straightLine(0);

    return {
        junction: null,
        lanePaths: [
            { end: ROAD_END, line: straightLine(LANE / 2), start: -ROAD_END },
            { end: ROAD_END, line: straightLine(-LANE / 2), start: -ROAD_END },
            {
                end: ROAD_END,
                line: { offset: LANE / 2, tapers: [opening] },
                start: opening.start,
            },
            ...(isSymmetric
                ? [
                      {
                          end: ROAD_END,
                          line: { offset: -LANE / 2, tapers: [ending] },
                          start: ending.start,
                      },
                  ]
                : []),
        ],
        left: { offset: -LANE, tapers: isSymmetric ? [ending] : [] },
        lines: [
            createCenterLine(center),
            ...createOpeningLaneLine(LANE, opening),
            ...(isSymmetric ? [createEndingLaneLine(-LANE, full)] : []),
        ],
        right: { offset: LANE, tapers: [opening] },
        symbols: [],
    };
}

/**
 * Widens a two-lane road to four lanes on its right side only. The left curb
 * stays, and the centre line moves by one lane.
 */
export function createOneSidedWidening(shape: TaperShape): WideningConcept {
    const shiftLength: number = LANE * MERGE_TAPER_RATE;
    const openingLength: number = LANE * OPENING_TAPER_RATE;
    const shiftEnd: number = FULL_WIDTH_STATION + 2.5 - openingLength;
    const shift: Taper = {
        length: shiftLength,
        shape,
        shift: LANE,
        start: shiftEnd - shiftLength,
    };
    const opening: Taper = {
        length: openingLength,
        shape,
        shift: LANE,
        start: shiftEnd,
    };
    const center: OffsetLine = { offset: 0, tapers: [shift] };

    return {
        junction: null,
        lanePaths: [
            {
                end: ROAD_END,
                line: moveLine(center, LANE / 2),
                start: -ROAD_END,
            },
            { end: ROAD_END, line: straightLine(-LANE / 2), start: -ROAD_END },
            {
                end: ROAD_END,
                line: { offset: LANE / 2, tapers: [shift, opening] },
                start: opening.start,
            },
            // The left lane of the opposite traffic ends.
            {
                end: ROAD_END,
                line: moveLine(center, -LANE / 2),
                start: shift.start,
            },
        ],
        left: straightLine(-LANE),
        lines: [
            createCenterLine(center),
            ...createOpeningLaneLine(2 * LANE, opening),
            createEndingLaneLine(0, shiftEnd),
        ],
        right: { offset: LANE, tapers: [shift, opening] },
        symbols: [],
    };
}

const JUNCTION_STATION: number = 5.5;

/** Distance between the middle of a junction and the start of its curbs. */
export function getMouthDistance(edgeOffset: number): number {
    return Math.abs(edgeOffset) + CORNER_RADIUS;
}

/** Room for the crosswalk and the stop line in front of a junction. */
export const STOP_LINE_SETBACK: number = 0.62;

const STOP_STATION: number =
    JUNCTION_STATION - getMouthDistance(LANE) - STOP_LINE_SETBACK;

/** Adds a right-turn lane in front of a junction. */
export function createRightTurnLane(shape: TaperShape): WideningConcept {
    const full: number = STOP_STATION - STORAGE_LENGTH;
    const opening: Taper = endTaper(full, LANE, OPENING_TAPER_RATE, shape);

    return {
        junction: { isMirrored: false, station: JUNCTION_STATION },
        lanePaths: [
            { end: ROAD_END, line: straightLine(LANE / 2), start: -ROAD_END },
            { end: ROAD_END, line: straightLine(-LANE / 2), start: -ROAD_END },
            {
                end: STOP_STATION,
                line: { offset: LANE / 2, tapers: [opening] },
                start: opening.start,
            },
        ],
        left: straightLine(-LANE),
        lines: [
            createCenterLine(straightLine(0), STOP_STATION),
            ...createTurnLaneLines(LANE, opening.start, full),
        ],
        right: {
            offset: LANE,
            // The road behind the junction has its old width.
            tapers: [
                opening,
                { length: 0, shape, shift: -LANE, start: JUNCTION_STATION },
            ],
        },
        symbols: [
            ...createTurnLaneSymbols('right', 1.5 * LANE, full),
            {
                offset: LANE / 2,
                station: STOP_STATION - 0.5,
                symbol: 'through-left',
            },
        ],
    };
}

/**
 * Adds a left-turn lane in the middle of a road. Both curbs move by half a
 * lane, and a painted island leads the traffic around the new lane.
 */
export function createLeftTurnLane(shape: TaperShape): WideningConcept {
    const full: number = STOP_STATION - STORAGE_LENGTH;
    const openingLength: number = LANE * OPENING_TAPER_RATE;
    const openingStart: number = full - openingLength;
    const approach: Taper = endTaper(
        openingStart,
        LANE / 2,
        MERGE_TAPER_RATE,
        shape,
    );
    const mirroredStart: number =
        2 * JUNCTION_STATION - approach.start - approach.length;
    /** Moves a line outwards before the junction and back behind it. */
    const widenAround = (offset: number, side: -1 | 1): OffsetLine => ({
        offset: side * offset,
        tapers: [
            { ...approach, shift: (side * LANE) / 2 },
            {
                ...approach,
                shift: (-side * LANE) / 2,
                start: mirroredStart,
            },
        ],
    });
    const islandLeft: OffsetLine = {
        offset: 0,
        tapers: [{ ...approach, shift: -LANE / 2 }],
    };
    const islandRight: OffsetLine = {
        offset: 0,
        tapers: [
            approach,
            {
                length: openingLength,
                shape,
                shift: -LANE,
                start: openingStart,
            },
        ],
    };

    return {
        junction: { isMirrored: true, station: JUNCTION_STATION },
        lanePaths: [
            { end: ROAD_END, line: widenAround(LANE / 2, 1), start: -ROAD_END },
            {
                end: ROAD_END,
                line: widenAround(LANE / 2, -1),
                start: -ROAD_END,
            },
            {
                end: STOP_STATION,
                line: {
                    offset: LANE / 2,
                    tapers: [
                        approach,
                        {
                            length: openingLength,
                            shape,
                            shift: -LANE,
                            start: openingStart,
                        },
                    ],
                },
                start: openingStart,
            },
        ],
        left: widenAround(LANE, -1),
        lines: [
            createCenterLine(islandLeft, STOP_STATION),
            {
                color: 'yellow',
                end: full,
                line: islandRight,
                pattern: 'double-solid',
                start: approach.start,
            },
            {
                color: 'yellow',
                end: full,
                line: islandLeft,
                pattern: 'hatched',
                secondLine: islandRight,
                start: approach.start,
            },
            ...createTurnLaneLines(LANE / 2, openingStart, full),
        ],
        right: widenAround(LANE, 1),
        symbols: [
            ...createTurnLaneSymbols('left', 0, full),
            {
                offset: LANE,
                station: STOP_STATION - 0.5,
                symbol: 'through-right',
            },
        ],
    };
}

function createCenterLine(
    line: OffsetLine,
    end: number = ROAD_END,
): ConceptLine {
    return {
        color: 'yellow',
        end,
        line,
        pattern: 'double-solid',
        start: -ROAD_END,
    };
}

/**
 * Marks a lane that opens. A dotted line guides the traffic that stays in its
 * lane, and the lane line starts where the new lane has its full width.
 */
function createOpeningLaneLine(
    offset: number,
    { length, start }: Taper,
): readonly ConceptLine[] {
    return [
        {
            color: 'white',
            end: start + length,
            line: straightLine(offset),
            pattern: 'dotted',
            start: start + length * UNMARKED_TAPER_SHARE,
        },
        {
            color: 'white',
            end: ROAD_END,
            line: straightLine(offset),
            pattern: 'dashed',
            start: start + length,
        },
    ];
}

/** Marks a lane that ends. Its line stops before the taper of the curb. */
function createEndingLaneLine(offset: number, taper: number): ConceptLine {
    return {
        color: 'white',
        end: ROAD_END,
        line: straightLine(offset),
        pattern: 'dashed',
        start: taper + LANE_END_NOTICE,
    };
}

/** Separates a turn lane: dotted beside the taper, solid beside the queue. */
function createTurnLaneLines(
    offset: number,
    taperStart: number,
    full: number,
): readonly ConceptLine[] {
    const line: OffsetLine = straightLine(offset);

    return [
        {
            color: 'white',
            end: full,
            line,
            pattern: 'dotted',
            start: taperStart + (full - taperStart) * UNMARKED_TAPER_SHARE,
        },
        {
            color: 'white',
            end: STOP_STATION,
            line,
            pattern: 'solid',
            start: full,
        },
    ];
}

function createTurnLaneSymbols(
    symbol: 'left' | 'right',
    offset: number,
    full: number,
): readonly ConceptSymbol[] {
    return [
        { offset, station: full + 0.7, symbol },
        { offset, station: (full + STOP_STATION) / 2, symbol: 'ONLY' },
        { offset, station: STOP_STATION - 0.5, symbol },
    ];
}

/** Half of the length of the transition that the road network has now. */
const CURRENT_TRANSITION_HALF_LENGTH: number = 3;

/** Creates the transition of the current road network for comparison. */
export function createCurrentTransition(): RoadNetwork {
    const node: number = FULL_WIDTH_STATION - CURRENT_TRANSITION_HALF_LENGTH;
    const roads: readonly (readonly [number, number, RoadProfile])[] = [
        [-ROAD_END, node, 'two-lane'],
        [node, ROAD_END, 'four-lane'],
    ];

    return roads.reduce<RoadNetwork>((network, [start, end, profile]) => {
        const findNode = (x: number): string | null =>
            network.nodes.find(({ point }) => point.x === x)?.id ?? null;
        const result = insertRoadSegment(
            network,
            findNode(start),
            { x: start, z: 0 },
            findNode(end),
            { x: end, z: 0 },
            profile,
        );
        if (!result.success) throw new Error(result.error);

        return result.network;
    }, createRoadNetwork());
}

/** Returns the edge of the current transition at a station. */
export function getCurrentEdgeOffset(station: number): number {
    const start: number =
        FULL_WIDTH_STATION - 2 * CURRENT_TRANSITION_HALF_LENGTH;
    const progress: number =
        (station - start) / (2 * CURRENT_TRANSITION_HALF_LENGTH);

    return LANE * (1 + Math.min(1, Math.max(0, progress)));
}

/** Returns the distance between the reference path and a curb of a concept. */
export function getConceptEdge(
    { left, right }: WideningConcept,
    side: -1 | 1,
    station: number,
): number {
    return Math.abs(getLineOffset(side === 1 ? right : left, station));
}
