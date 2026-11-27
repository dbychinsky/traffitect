import {
    findLongitudinalMarkingBoundary,
    getLongitudinalMarkingSideLines,
    isLongitudinalMarkingPatternAllowed,
    type LongitudinalMarkingBoundaryId,
    type LongitudinalMarkingSideLines,
} from '#/roads/markings/longitudinalMarkingBoundaries';
import {
    getLongitudinalMarkingOverrides,
    type LongitudinalMarkingOverride,
    type RoadMarkingConfigurationNetwork,
} from '#/roads/markings/roadMarkingConfiguration';
import {
    createSegmentPath,
    distanceToPathPoint,
} from '#/roads/markings/roadMarkingResolution';
import type { SectionLongitudinalOverride } from '#/roads/markings/roadMarkings';
import type { RoadMarkingStandard } from '#/roads/markings/roadMarkingStandards';
import { resolveRoadSegmentPoints, type RoadSegment } from '#/roads/network';
import type { RoadRenderLayout, RoadRenderSection } from '#/roads/roadGeometry';

/**
 * Converts persisted longitudinal overrides into rendered section intervals.
 *
 * Persisted distances are measured along the segment from its start node. A
 * rendered section starts where the junction trims the segment, so the section
 * start distance is subtracted.
 * An override is skipped, and the line stays automatic, when its segment has
 * no section, its line does not exist on the current profile, or the regional
 * standard does not permit its pattern for the line role.
 */
export function resolveSectionLongitudinalOverrides(
    network: RoadMarkingConfigurationNetwork,
    layout: RoadRenderLayout,
    standard: RoadMarkingStandard,
): readonly SectionLongitudinalOverride[] {
    const overrides: readonly LongitudinalMarkingOverride[] =
        getLongitudinalMarkingOverrides(network);

    if (overrides.length === 0) {
        return [];
    }

    const sectionsById: ReadonlyMap<string, RoadRenderSection> = new Map(
        layout.sections.map((section) => [section.id, section]),
    );
    const sectionStarts: Map<string, number | null> = new Map();

    return overrides.flatMap((override) => {
        const segment: RoadSegment | undefined = network.segments.find(
            (candidate) => candidate.id === override.segmentId,
        );
        const section: RoadRenderSection | undefined = sectionsById.get(
            override.segmentId,
        );

        if (
            segment === undefined ||
            section === undefined ||
            findLongitudinalMarkingBoundary(
                segment.profile,
                standard.edgeInset,
                override.boundary,
                override.role,
            ) === null ||
            !isLongitudinalMarkingPatternAllowed(
                standard,
                override.role,
                override.pattern,
            )
        ) {
            return [];
        }

        if (!sectionStarts.has(segment.id)) {
            const endpoints = resolveRoadSegmentPoints(network, segment);

            sectionStarts.set(
                segment.id,
                endpoints === null
                    ? null
                    : distanceToPathPoint(
                          createSegmentPath(segment, endpoints),
                          section.startPoint,
                      ),
            );
        }

        const sectionStart: number | null | undefined = sectionStarts.get(
            segment.id,
        );

        return sectionStart === null || sectionStart === undefined
            ? []
            : [
                  Object.freeze({
                      boundary: override.boundary,
                      endDistance: override.endDistance - sectionStart,
                      pattern: override.pattern,
                      sectionId: section.id,
                      ...(override.solidSide === undefined
                          ? {}
                          : { solidSide: override.solidSide }),
                      startDistance: override.startDistance - sectionStart,
                  }),
              ];
    });
}

/**
 * Describes the configured crossing semantics of one interval of a line.
 */
export interface LongitudinalCrossingInterval {
    readonly endDistance: number;
    readonly sideLines: LongitudinalMarkingSideLines;
    readonly startDistance: number;
}

/**
 * Returns the player-configured intervals of one line with the line seen from
 * each side, in segment distances.
 *
 * This is the integration point for future lane changing. Distances without
 * an interval keep the automatic pattern, which the regional standard
 * defines. A future lane-change rule interprets the side lines through the
 * regional traffic policy. The current simulation does not read it.
 */
export function getLongitudinalCrossingIntervals(
    network: RoadMarkingConfigurationNetwork,
    segmentId: string,
    boundary: LongitudinalMarkingBoundaryId,
): readonly LongitudinalCrossingInterval[] {
    return getLongitudinalMarkingOverrides(network)
        .filter(
            (override) =>
                override.segmentId === segmentId &&
                override.boundary === boundary,
        )
        .map((override) =>
            Object.freeze({
                endDistance: override.endDistance,
                sideLines: getLongitudinalMarkingSideLines(
                    override.pattern,
                    override.solidSide,
                ),
                startDistance: override.startDistance,
            }),
        );
}
