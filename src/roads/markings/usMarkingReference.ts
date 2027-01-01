import { TWO_LANE_ROAD_WIDTH } from '#/roads/model';

/** Official publications used by the US marking profile. */
export const US_MARKING_SOURCES = Object.freeze({
    mutcd: 'https://mutcd.fhwa.dot.gov/pdfs/11th_Editionr1/part3r1.pdf',
    pavementDesigns: 'https://mutcd.fhwa.dot.gov/SHSe/Pavement.pdf',
    publicationStatus: 'https://mutcd.fhwa.dot.gov/ser-shs_millennium.htm',
});

/** Exact international foot conversion, independent of scene scale. */
export const METRES_PER_FOOT: number = 0.3048;

/**
 * Maps a chosen 12-foot reference lane to the existing prototype lane width.
 * The reference lane width is an application convention, not a MUTCD rule.
 */
export const MARKING_SCENE_UNITS_PER_METRE: number =
    TWO_LANE_ROAD_WIDTH / 2 / (12 * METRES_PER_FOOT);

/** Converts physical feet to the shared road-marking scene scale. */
export function markingFeetToScene(feet: number): number {
    return feet * METRES_PER_FOOT * MARKING_SCENE_UNITS_PER_METRE;
}

/**
 * Selected physical dimensions in feet.
 * Ranges and requirement levels are documented in
 * docs/features/road-markings.md.
 */
export const US_MARKING_DIMENSIONS = Object.freeze({
    normalLineWidth: 4 / 12,
    brokenLineLength: 10,
    brokenLineGap: 30,
    dottedLineLength: 3,
    dottedLineGap: 9,
    stopLineWidth: 12 / 12,
    yieldTriangleBase: 18 / 12,
    yieldTriangleHeight: 27 / 12,
    yieldTriangleGap: 6 / 12,
    controlCrosswalkGap: 4,
    /**
     * Without a marked crosswalk, MUTCD places stop and yield lines 4 to 30 ft
     * from the nearest edge of the intersecting traveled way.
     */
    controlLineMinimumSetback: 4,
    controlLineMaximumSetback: 30,
    crosswalkDepth: 6,
    crosswalkBarWidth: 18 / 12,
    crosswalkBarGap: 24 / 12,
    wordMinimumHeight: 6,
    wordDefaultHeight: 8,
    throughArrowLength: 9.5,
    /** A wide line is at least twice the normal line width. */
    channelizingLineWidth: 8 / 12,
    /** Crosshatch line width below 45 mph; 12 in at 45 mph and above. */
    crosshatchLineWidth: 8 / 12,
    crosshatchHighSpeedLineWidth: 12 / 12,
    /**
     * Longitudinal crosshatch spacing.
     * MUTCD leaves it to engineering judgment; this is an application default.
     */
    crosshatchSpacing: 10,
});

/**
 * Longitudinal space between the lines of a word message, as multiples of the
 * character height.
 */
export const US_WORD_LINE_GAP_IN_HEIGHTS = Object.freeze({
    minimum: 4,
    maximum: 10,
});

/**
 * Angle range in degrees between chevron or diagonal crosshatch lines and the
 * longitudinal lines that they meet.
 */
export const US_CROSSHATCH_ANGLE_DEGREES = Object.freeze({
    minimum: 30,
    maximum: 45,
});
