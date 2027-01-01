import {
    getBaseRoadProfile,
    getRoadProfileDescriptor,
    isTurnLaneRoadProfile,
    type BaseRoadProfile,
    type RoadProfile,
} from '#/roads/model';
import { VEHICLE_TYPES } from '#/traffic/vehicles/vehicleTypes';
import {
    markingFeetToScene,
    US_MARKING_DIMENSIONS,
} from '#/roads/markings/usMarkingReference';
import type { LaneUseArrowId } from '#/roads/markings/pavementSymbolGeometry';
import type { LaneMovementType } from '#/traffic/lanes/laneGraph';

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
 * Identifies the traffic meaning of an editable longitudinal marking line.
 */
export type LongitudinalMarkingRole =
    'lane-divider' | 'opposing-direction-divider' | 'road-edge';

/**
 * Identifies a configurable longitudinal marking pattern.
 *
 * `solid-dashed` is asymmetric: one side of the line is solid, the other
 * dashed.
 */
export type LongitudinalMarkingPattern =
    'dashed' | 'disabled' | 'double-solid' | 'solid' | 'solid-dashed';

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
    /** Colours of the left and the right edge line. */
    readonly edgeColors: readonly [
        left: RoadMarkingColor,
        right: RoadMarkingColor,
    ];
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
    /**
     * Largest distance between the junction mouth and the junction-side edge
     * of a manually placed STOP or YIELD marking.
     */
    readonly maximumJunctionSetback: number;
    /**
     * Smallest distance between the junction mouth and the junction-side edge
     * of a manually placed STOP or YIELD marking.
     */
    readonly minimumJunctionSetback: number;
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
 * Defines the regional visual presentation for one lane-use combination.
 */
export interface LaneUseArrowPresentation {
    readonly arrow: LaneUseArrowId;
    readonly movements: readonly LaneMovementType[];
}

/**
 * Defines regional visual and clearance policy for lane-use arrows.
 */
export interface LaneUseArrowMarkingPresentation {
    readonly approachClearance: number;
    readonly presentations: readonly LaneUseArrowPresentation[];
}

/**
 * Defines the visual values used to generate and render road markings.
 */
export interface RoadMarkingStandard {
    readonly dashGap: number;
    readonly dashLength: number;
    /** Dotted lines lead traffic along a lane where another lane opens. */
    readonly dotGap: number;
    readonly dotLength: number;
    readonly doubleSolidLineGap: number;
    readonly edgeInset: number;
    readonly id: RoadMarkingStandardId;
    readonly laneUseArrows: LaneUseArrowMarkingPresentation;
    readonly lineWidth: number;
    /** Length of the solid lane line on the approach to a junction. */
    readonly approachSolidLength: number;
    readonly directionalArrowColor: RoadMarkingColor;
    /**
     * Longitudinal patterns the regional standard permits for each line role.
     */
    readonly longitudinalPatterns: Readonly<
        Record<LongitudinalMarkingRole, readonly LongitudinalMarkingPattern[]>
    >;
    readonly profileMarkings: Readonly<
        Record<BaseRoadProfile, RoadProfileMarkingPresentation>
    >;
    readonly profileTransition: RoadProfileTransitionPresentation;
    readonly shouldSuppressShortJunctionDash: boolean;
    readonly trafficControl: TrafficControlMarkingPresentation;
    readonly crosswalk: CrosswalkMarkingPresentation;
    readonly white: string;
    readonly yellow: string;
}

/** Returns the lines of a road, with those beside its turn lanes. */
export function getProfileMarkingPresentation(
    standard: RoadMarkingStandard,
    profile: RoadProfile,
): RoadProfileMarkingPresentation {
    if (!isTurnLaneRoadProfile(profile)) {
        return standard.profileMarkings[profile];
    }
    const { backwardLaneCount, totalLaneCount } =
        getRoadProfileDescriptor(profile);

    return {
        dividerPresentations: Array.from(
            { length: totalLaneCount - 1 },
            (_, index): RoadDividerPresentation =>
                index === backwardLaneCount - 1
                    ? {
                          color: 'yellow',
                          offsetFactor: 0,
                          pattern: 'double-solid',
                          role: 'opposing-direction-divider',
                      }
                    : {
                          color: 'white',
                          offsetFactor: 0,
                          pattern: 'dashed',
                          role: 'lane-divider',
                      },
        ),
        edgeColors:
            standard.profileMarkings[getBaseRoadProfile(profile)].edgeColors,
    };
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
        dotGap: markingFeetToScene(US_MARKING_DIMENSIONS.dottedLineGap),
        dotLength: markingFeetToScene(US_MARKING_DIMENSIONS.dottedLineLength),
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
        laneUseArrows: Object.freeze({
            approachClearance: markingFeetToScene(4),
            presentations: Object.freeze([
                Object.freeze({ arrow: 'left', movements: ['left'] as const }),
                Object.freeze({
                    arrow: 'through',
                    movements: ['straight'] as const,
                }),
                Object.freeze({
                    arrow: 'right',
                    movements: ['right'] as const,
                }),
                Object.freeze({
                    arrow: 'through-left',
                    movements: ['left', 'straight'] as const,
                }),
                Object.freeze({
                    arrow: 'through-right',
                    movements: ['straight', 'right'] as const,
                }),
                Object.freeze({
                    arrow: 'left-right',
                    movements: ['left', 'right'] as const,
                }),
                Object.freeze({
                    arrow: 'through-left-right',
                    movements: ['left', 'straight', 'right'] as const,
                }),
            ]),
        }),
        lineWidth: markingFeetToScene(US_MARKING_DIMENSIONS.normalLineWidth),
        // MUTCD Part 3: a yellow centre line is broken, solid and broken, or
        // double solid. A white lane line is broken, solid (lane change
        // discouraged), or double solid (prohibited). Edge lines are solid.
        longitudinalPatterns: Object.freeze({
            'lane-divider': Object.freeze([
                'dashed',
                'solid',
                'double-solid',
                'disabled',
            ] as const),
            'opposing-direction-divider': Object.freeze([
                'dashed',
                'solid-dashed',
                'double-solid',
                'disabled',
            ] as const),
            'road-edge': Object.freeze(['solid', 'disabled'] as const),
        }),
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
            'asymmetric-1-forward-2-backward': Object.freeze({
                dividerPresentations: Object.freeze([
                    Object.freeze({
                        color: 'white',
                        offsetFactor: 0,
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
            'asymmetric-2-forward-1-backward': Object.freeze({
                dividerPresentations: Object.freeze([
                    Object.freeze({
                        color: 'white',
                        offsetFactor: 0,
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
            'asymmetric-2-forward-3-backward': Object.freeze({
                dividerPresentations: Object.freeze([
                    Object.freeze({
                        color: 'white',
                        offsetFactor: 0,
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
                        color: 'yellow',
                        offsetFactor: 0,
                        pattern: 'double-solid',
                        role: 'opposing-direction-divider',
                    }),
                    Object.freeze({
                        color: 'white',
                        offsetFactor: 0,
                        pattern: 'dashed',
                        role: 'lane-divider',
                    }),
                ]),
                edgeColors: Object.freeze(['white', 'white'] as const),
            }),
            'asymmetric-3-forward-2-backward': Object.freeze({
                dividerPresentations: Object.freeze([
                    Object.freeze({
                        color: 'white',
                        offsetFactor: 0,
                        pattern: 'dashed',
                        role: 'lane-divider',
                    }),
                    Object.freeze({
                        color: 'yellow',
                        offsetFactor: 0,
                        pattern: 'double-solid',
                        role: 'opposing-direction-divider',
                    }),
                    Object.freeze({
                        color: 'white',
                        offsetFactor: 0,
                        pattern: 'dashed',
                        role: 'lane-divider',
                    }),
                    Object.freeze({
                        color: 'white',
                        offsetFactor: 0,
                        pattern: 'dashed',
                        role: 'lane-divider',
                    }),
                ]),
                edgeColors: Object.freeze(['white', 'white'] as const),
            }),
            highway: Object.freeze({
                dividerPresentations: Object.freeze([
                    Object.freeze({
                        color: 'white',
                        offsetFactor: 0,
                        pattern: 'dashed',
                        role: 'lane-divider',
                    }),
                ]),
                edgeColors: Object.freeze(['yellow', 'white'] as const),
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
                edgeColors: Object.freeze(['yellow', 'white'] as const),
            }),
            'one-way-one-lane': Object.freeze({
                dividerPresentations: Object.freeze([]),
                edgeColors: Object.freeze(['yellow', 'white'] as const),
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
                edgeColors: Object.freeze(['yellow', 'white'] as const),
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
            maximumJunctionSetback: markingFeetToScene(
                US_MARKING_DIMENSIONS.controlLineMaximumSetback,
            ),
            minimumJunctionSetback: markingFeetToScene(
                US_MARKING_DIMENSIONS.controlLineMinimumSetback,
            ),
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
