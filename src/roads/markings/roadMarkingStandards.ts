/**
 * Identifies a registered road-marking standard.
 */
export type RoadMarkingStandardId = 'US';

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
        dashGap: 1.5,
        dashLength: 0.5,
        doubleSolidLineGap: 0.11,
        edgeInset: 0.07,
        id: 'US',
        lineWidth: 0.02,
        white: '#F4F4F0',
        yellow: '#F7C84B',
    }),
});

/**
 * Provides the standard used when no explicit road-marking standard is
 * selected.
 */
export const DEFAULT_ROAD_MARKING_STANDARD: RoadMarkingStandard =
    ROAD_MARKING_STANDARDS.US;
