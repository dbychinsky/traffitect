import {
    METRES_PER_FOOT,
    US_MARKING_DIMENSIONS,
    US_MARKING_SOURCES,
    US_WORD_LINE_GAP_IN_HEIGHTS,
} from '#/roads/markings/usMarkingReference';

/**
 * How far a marking is implemented.
 * `implemented`: generated on the road network.
 * `geometry-ready`: a geometry builder exists, but no rule places it yet.
 * `reference-only`: only the standard reference is recorded.
 */
export type PavementMarkingStatus =
    'implemented' | 'geometry-ready' | 'reference-only';

/** Research-backed entry for an implemented or future pavement marking. */
export interface PavementMarkingCatalogEntry {
    readonly name: string;
    readonly status: PavementMarkingStatus;
    readonly section: string;
    readonly drawing: string | null;
    readonly placement: string;
}

/**
 * Future word-message specification, independent of rendering.
 * Words are ordered from the approaching driver towards the intersection.
 */
export interface PavementWordTemplate {
    readonly wordsInTravelOrder: readonly string[];
    readonly color: 'white';
    readonly minimumHeightMetres: number;
    readonly selectedHeightMetres: number;
    /**
     * `approximate-stroke-font`: drawn with the prototype stroke alphabet in
     * `pavementWordGeometry.ts`, not with traced SHS contours.
     */
    readonly outlineStatus: 'approximate-stroke-font';
    readonly alphabetSource: string;
    readonly minimumLineGapInCharacterHeights: number;
    readonly maximumLineGapInCharacterHeights: number;
    readonly placement: string;
}

/** Catalog IDs are application identifiers, not invented federal sign codes. */
export const PAVEMENT_MARKING_CATALOG = Object.freeze({
    longitudinalLines: {
        name: 'Longitudinal Lines',
        status: 'implemented',
        section: '3A.03, 3A.04, 3B.01, 3B.06, 3B.09',
        drawing: null,
        placement:
            'White separates same-direction lanes; yellow separates opposing traffic and marks the left edge of one-way roads.',
    },
    stopLine: {
        name: 'Stop Line',
        status: 'implemented',
        section: '3B.19',
        drawing: null,
        placement:
            'Across incoming lanes at STOP control; at least 4 ft before the crosswalk.',
    },
    yieldLine: {
        name: "Yield Line / Shark's Teeth",
        status: 'implemented',
        section: '3B.19',
        drawing: 'SHS 10-19',
        placement:
            'Requires yield control; triangle tips point towards approaching vehicles.',
    },
    longitudinalBarCrosswalk: {
        name: 'Longitudinal Bar Crosswalk',
        status: 'implemented',
        section: '3C.03, 3C.05, 3C.06',
        drawing: 'Figure 3C-1',
        placement:
            'Bars parallel to approaching traffic; at least three bars; connected to sidewalks.',
    },
    throughArrow: {
        name: 'Through Lane-Use Arrow',
        status: 'implemented',
        section: '3B.20, 3B.23',
        drawing: 'SHS 10-10',
        placement:
            'Prototype one-way direction guidance; lane movement restrictions are not inferred from paint.',
    },
    turnArrows: {
        name: 'Turn and Combined Lane-Use Arrows',
        status: 'geometry-ready',
        section: '3B.23',
        drawing: 'SHS 10-8, 10-10, 10-11',
        placement:
            'Requires explicit permitted lane movements. The current outlines are approximate and reuse the traced through-arrow head.',
    },
    wordMessages: {
        name: 'Word Markings',
        status: 'implemented',
        section: '3B.20, 3B.21',
        drawing: 'SHS pavement alphabet',
        placement:
            'Elongated white letters read from the bottom up. The current alphabet is an approximate stroke font.',
    },
    chevronCrosshatch: {
        name: 'Chevron Crosshatch Markings',
        status: 'geometry-ready',
        section: 'Chapter 3B, Chevron and Diagonal Crosshatch Markings',
        drawing: null,
        placement:
            'White chevrons between flows in the same direction, points facing approaching traffic; 30–45 degrees to the longitudinal lines.',
    },
    diagonalCrosshatch: {
        name: 'Diagonal Crosshatch Markings',
        status: 'geometry-ready',
        section: 'Chapter 3B, Chevron and Diagonal Crosshatch Markings',
        drawing: null,
        placement:
            'Yellow diagonals between opposing flows, slanting away from traffic in the adjacent lanes; 30–45 degrees.',
    },
    channelizingLine: {
        name: 'Channelizing Line',
        status: 'geometry-ready',
        // Section numbers were not verified against the 11th edition.
        section: 'Chapter 3A (line widths); Chapter 3B (channelizing lines)',
        drawing: null,
        placement:
            'Wide solid white line, at least twice the normal width, around a flush island or gore.',
    },
    transverseCrosswalk: {
        name: 'Transverse Line Crosswalk',
        status: 'reference-only',
        section: '3C.03, 3C.04',
        drawing: 'Figure 3C-1',
        placement:
            'Two white lines 6–24 in wide; minimum crossing width 6 ft; normally controlled approaches.',
    },
    ladderCrosswalk: {
        name: 'Ladder Crosswalk',
        status: 'reference-only',
        section: '3C.07',
        drawing: 'Figure 3C-1',
        placement: 'Longitudinal bars between two 6–24 in transverse lines.',
    },
    barPairCrosswalk: {
        name: 'Bar Pair Crosswalk',
        status: 'reference-only',
        section: '3C.08',
        drawing: 'Figure 3C-1',
        placement:
            'Paired 8–12 in bars with a one-bar internal gap; no transverse lines; at least three pairs.',
    },
    laneReductionArrow: {
        name: 'Lane-Reduction Arrow',
        status: 'reference-only',
        section: '3B.12; Figure 3B-21',
        drawing: 'SHS 10-9',
        placement:
            'Before a lane reduction; not a substitute for a turn arrow.',
    },
    yieldAhead: {
        name: 'Yield Ahead Triangle Symbol',
        status: 'reference-only',
        section: '3B.22',
        drawing: 'Figure 3B-20; SHS 10-20',
        placement:
            'Requires a downstream YIELD sign; 6 ft wide, 13 ft long below 45 mph or 20 ft at 45 mph and above.',
    },
    preferentialLane: {
        name: 'Preferential Lane Diamond',
        status: 'reference-only',
        section: '3E.03',
        drawing: 'SHS 10-12',
        placement: 'Requires an actual preferential lane designation.',
    },
    railroadCrossing: {
        name: 'Railroad Crossing Symbol',
        status: 'reference-only',
        section: 'Part 8',
        drawing: 'SHS 10-14, 10-15',
        placement:
            'Requires a grade crossing; not a decorative X or ordinary text.',
    },
    bicycle: {
        name: 'Bicycle Symbol',
        status: 'reference-only',
        section: 'Part 9',
        drawing: 'SHS 10-16',
        placement:
            'Requires a bicycle facility and the applicable Part 9 configuration.',
    },
    accessibility: {
        name: 'International Symbol of Accessibility',
        status: 'reference-only',
        section: '3B.22',
        drawing: 'SHS 10-22',
        placement:
            'Designated accessible parking; white symbol, optional blue background and white border.',
    },
} satisfies Readonly<Record<string, PavementMarkingCatalogEntry>>);

/**
 * Word messages prepared for future placement rules.
 * Each one can be laid out with `layoutPavementWords`.
 */
export const PAVEMENT_WORD_TEMPLATES: Readonly<
    Record<string, PavementWordTemplate>
> = Object.freeze({
    STOP: createWordTemplate(
        ['STOP'],
        '3B.21: only where every vehicle must stop at all times.',
    ),
    SLOW: createWordTemplate(
        ['SLOW'],
        '3B.20: supplemental warning selected by engineering judgment.',
    ),
    SCHOOL: createWordTemplate(
        ['SCHOOL'],
        '7C.02: school approach; two-lane version requires a separate 10 ft or taller layout.',
    ),
    ONLY: createWordTemplate(
        ['ONLY'],
        '3B.21: exclusive single-movement lane; never a shared-movement lane.',
    ),
    STOP_AHEAD: createWordTemplate(
        ['STOP', 'AHEAD'],
        '3B.20: advance warning of downstream STOP control.',
    ),
    YIELD_AHEAD: createWordTemplate(
        ['YIELD', 'AHEAD'],
        '3B.22: downstream YIELD sign required.',
    ),
    BUMP: createWordTemplate(
        ['BUMP'],
        '3B.30: advance warning of a speed bump.',
    ),
    HUMP: createWordTemplate(
        ['HUMP'],
        '3B.30: advance warning of a speed hump.',
    ),
});

/**
 * Identifies the word messages supported by the current prototype.
 *
 * SCHOOL, BUMP, and HUMP remain prepared catalog entries, but their required
 * infrastructure and gameplay semantics are not implemented.
 */
export const SUPPORTED_PAVEMENT_WORD_TEMPLATE_IDS = Object.freeze([
    'STOP',
    'STOP_AHEAD',
    'YIELD_AHEAD',
    'SLOW',
    'ONLY',
] as const);

/**
 * Identifies a player-placeable pavement word template.
 */
export type SupportedPavementWordTemplateId =
    (typeof SUPPORTED_PAVEMENT_WORD_TEMPLATE_IDS)[number];

/**
 * Returns whether a catalog ID is currently placeable by the player.
 */
export function isSupportedPavementWordTemplateId(
    templateId: string,
): templateId is SupportedPavementWordTemplateId {
    return SUPPORTED_PAVEMENT_WORD_TEMPLATE_IDS.includes(
        templateId as SupportedPavementWordTemplateId,
    );
}

function createWordTemplate(
    words: readonly string[],
    placement: string,
): PavementWordTemplate {
    return Object.freeze({
        wordsInTravelOrder: Object.freeze(words),
        color: 'white',
        minimumHeightMetres:
            US_MARKING_DIMENSIONS.wordMinimumHeight * METRES_PER_FOOT,
        selectedHeightMetres:
            US_MARKING_DIMENSIONS.wordDefaultHeight * METRES_PER_FOOT,
        outlineStatus: 'approximate-stroke-font',
        alphabetSource: `${US_MARKING_SOURCES.pavementDesigns}#page=1`,
        minimumLineGapInCharacterHeights: US_WORD_LINE_GAP_IN_HEIGHTS.minimum,
        maximumLineGapInCharacterHeights: US_WORD_LINE_GAP_IN_HEIGHTS.maximum,
        placement,
    });
}
