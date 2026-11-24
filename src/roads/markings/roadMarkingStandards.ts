import type { RoadProfile } from '#/roads/model';
import { VEHICLE_TYPES } from '#/traffic/vehicles/vehicleTypes';
import {
    markingFeetToScene,
    US_MARKING_DIMENSIONS,
} from '#/roads/markings/usMarkingReference';

/**
 * Identifies a registered road-marking standard.
 */
export type RoadMarkingStandardId = 'US';

/**
 * Identifies a paint colour used by a regional road-marking standard.
 */
export type RoadMarkingColor = 'white' | 'yellow';

/**
 * Identifies the painted pattern selected for a semantic line.
 */
export type RoadMarkingLinePattern = 'dashed' | 'double-solid';

/**
 * Identifies the traffic meaning of a road divider.
 */
export type RoadDividerRole = 'lane-divider' | 'opposing-direction-divider';

/**
 * Defines one divider selected by a regional profile presentation.
 */
export interface RoadDividerPresentation {
    readonly color: RoadMarkingColor;
    readonly offsetFactor: number;
    readonly pattern: RoadMarkingLinePattern;
    readonly role: RoadDividerRole;
}

/**
 * Defines the regional marking presentation of one road profile.
 */
export interface RoadProfileMarkingPresentation {
    readonly dividerPresentations: readonly RoadDividerPresentation[];
    readonly edgeColors: readonly [RoadMarkingColor, RoadMarkingColor];
}

/**
 * Defines the regional presentation of a road-width transition.
 */
export interface RoadProfileTransitionPresentation {
    readonly dividerColor: RoadMarkingColor;
    readonly narrowCentrePattern: 'solid';
    readonly transitionCentreColor: RoadMarkingColor;
    readonly wideCentrePattern: 'double-solid';
}

/**
 * Defines the regional presentation of automatic traffic-control markings.
 */
export interface TrafficControlMarkingPresentation {
    readonly stopLineWidth: number;
    readonly yieldTriangleBaseWidth: number;
    readonly yieldTriangleGap: number;
    readonly yieldTriangleHeight: number;
}

/**
 * Defines the regional presentation of automatic pedestrian crosswalks.
 */
export interface CrosswalkMarkingPresentation {
    readonly controlMarkingGap: number;
    readonly crossingDepth: number;
    readonly junctionClearance: number;
    readonly stripeGap: number;
    readonly stripeWidth: number;
    readonly minimumStripeCount: number;
}

/**
 * Defines the visual values used to generate and render road markings.
 */
export interface RoadMarkingStandard {
    readonly dashGap: number;
    readonly dashLength: number;
    readonly doubleSolidLineGap: number;
    readonly edgeInset: number;
    readonly id: RoadMarkingStandardId;
    readonly lineWidth: number;
    /** Length of the solid lane line on the approach to a junction. */
    readonly approachSolidLength: number;
    readonly directionalArrowColor: RoadMarkingColor;
    readonly profileMarkings: Readonly<
        Record<RoadProfile, RoadProfileMarkingPresentation>
    >;
    readonly profileTransition: RoadProfileTransitionPresentation;
    readonly shouldSuppressShortJunctionDash: boolean;
    readonly trafficControl: TrafficControlMarkingPresentation;
    readonly crosswalk: CrosswalkMarkingPresentation;
    readonly white: string;
    readonly yellow: string;
}

/**
 * Contains the road-marking standards available to the road-marking generator.
 */
export const ROAD_MARKING_STANDARDS: Readonly<
    Record<RoadMarkingStandardId, RoadMarkingStandard>
> = Object.freeze({
    US: Object.freeze({
        dashGap: markingFeetToScene(US_MARKING_DIMENSIONS.brokenLineGap),
        dashLength: markingFeetToScene(US_MARKING_DIMENSIONS.brokenLineLength),
        // Centre-to-centre spacing; the clear gap is one normal line width.
        doubleSolidLineGap: markingFeetToScene(
            US_MARKING_DIMENSIONS.normalLineWidth * 2,
        ),
        // Application value: MUTCD leaves the approach length to engineering
        // judgment. One and a half sedan lengths.
        approachSolidLength: VEHICLE_TYPES.sedan.length * 1.5,
        directionalArrowColor: 'white',
        edgeInset: 0.07,
        id: 'US',
        lineWidth: markingFeetToScene(US_MARKING_DIMENSIONS.normalLineWidth),
        profileMarkings: Object.freeze({
            'four-lane': Object.freeze({
                dividerPresentations: Object.freeze([
                    Object.freeze({
                        color: 'white',
                        offsetFactor: -0.25,
                        pattern: 'dashed',
                        role: 'lane-divider',
                    }),
                    Object.freeze({
                        color: 'white',
                        offsetFactor: 0.25,
                        pattern: 'dashed',
                        role: 'lane-divider',
                    }),
                    Object.freeze({
                        color: 'yellow',
                        offsetFactor: 0,
                        pattern: 'double-solid',
                        role: 'opposing-direction-divider',
                    }),
                ]),
                edgeColors: Object.freeze(['white', 'white'] as const),
            }),
            'one-way-four-lane': Object.freeze({
                dividerPresentations: Object.freeze([
                    Object.freeze({
                        color: 'white',
                        offsetFactor: -0.25,
                        pattern: 'dashed',
                        role: 'lane-divider',
                    }),
                    Object.freeze({
                        color: 'white',
                        offsetFactor: 0,
                        pattern: 'dashed',
                        role: 'lane-divider',
                    }),
                    Object.freeze({
                        color: 'white',
                        offsetFactor: 0.25,
                        pattern: 'dashed',
                        role: 'lane-divider',
                    }),
                ]),
                edgeColors: Object.freeze(['white', 'yellow'] as const),
            }),
            'one-way-one-lane': Object.freeze({
                dividerPresentations: Object.freeze([]),
                edgeColors: Object.freeze(['white', 'yellow'] as const),
            }),
            'one-way-two-lane': Object.freeze({
                dividerPresentations: Object.freeze([
                    Object.freeze({
                        color: 'white',
                        offsetFactor: 0,
                        pattern: 'dashed',
                        role: 'lane-divider',
                    }),
                ]),
                edgeColors: Object.freeze(['white', 'yellow'] as const),
            }),
            'two-lane': Object.freeze({
                dividerPresentations: Object.freeze([
                    Object.freeze({
                        color: 'yellow',
                        offsetFactor: 0,
                        pattern: 'dashed',
                        role: 'opposing-direction-divider',
                    }),
                ]),
                edgeColors: Object.freeze(['white', 'white'] as const),
            }),
        }),
        profileTransition: Object.freeze({
            dividerColor: 'white',
            narrowCentrePattern: 'solid',
            transitionCentreColor: 'yellow',
            wideCentrePattern: 'double-solid',
        }),
        shouldSuppressShortJunctionDash: true,
        trafficControl: Object.freeze({
            stopLineWidth: markingFeetToScene(
                US_MARKING_DIMENSIONS.stopLineWidth,
            ),
            yieldTriangleBaseWidth: markingFeetToScene(
                US_MARKING_DIMENSIONS.yieldTriangleBase,
            ),
            yieldTriangleGap: markingFeetToScene(
                US_MARKING_DIMENSIONS.yieldTriangleGap,
            ),
            yieldTriangleHeight: markingFeetToScene(
                US_MARKING_DIMENSIONS.yieldTriangleHeight,
            ),
        }),
        crosswalk: Object.freeze({
            controlMarkingGap: markingFeetToScene(
                US_MARKING_DIMENSIONS.controlCrosswalkGap,
            ),
            crossingDepth: markingFeetToScene(
                US_MARKING_DIMENSIONS.crosswalkDepth,
            ),
            junctionClearance: 0.02,
            stripeGap: markingFeetToScene(
                US_MARKING_DIMENSIONS.crosswalkBarGap,
            ),
            stripeWidth: markingFeetToScene(
                US_MARKING_DIMENSIONS.crosswalkBarWidth,
            ),
            minimumStripeCount: 3,
        }),
        white: '#F3F2EB',
        yellow: '#F2C400',
    }),
});

/**
 * Provides the standard used when no explicit road-marking standard is
 * selected.
 */
export const DEFAULT_ROAD_MARKING_STANDARD: RoadMarkingStandard =
    ROAD_MARKING_STANDARDS.US;

/**
 * Resolves one implemented road-marking standard by its registered ID.
 */
export function getRoadMarkingStandard(
    standardId: RoadMarkingStandardId,
): RoadMarkingStandard {
    return ROAD_MARKING_STANDARDS[standardId];
}
