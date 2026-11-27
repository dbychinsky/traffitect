import {
    buildRoadCrosswalks,
    createRoadCrosswalkId,
    type BuildCrosswalksOptions,
    type RoadCrosswalk,
} from '#/roads/markings/crosswalkMarkings';
import {
    getCrosswalkMarkingOverride,
    type RoadMarkingConfigurationNetwork,
} from '#/roads/markings/roadMarkingConfiguration';
import type { RoadRenderLayout } from '#/roads/roadGeometry';
import type { LaneGraph } from '#/traffic/lanes/laneGraph';

/**
 * Resolves generated crosswalks together with persistent player overrides.
 *
 * Automatic generation remains the source of geometry and regional
 * presentation constraints. A custom override uses that same eligible layout,
 * while a disabled override suppresses its effective result.
 */
export function resolveRoadCrosswalks(
    network: RoadMarkingConfigurationNetwork,
    layout: RoadRenderLayout,
    laneGraph: LaneGraph,
    options: BuildCrosswalksOptions,
): readonly RoadCrosswalk[] {
    return Object.freeze(
        buildRoadCrosswalks(layout, laneGraph, options).filter(
            (crosswalk) =>
                getCrosswalkMarkingOverride(network, crosswalk.approach)
                    ?.mode !== 'disabled',
        ),
    );
}

/**
 * Returns the valid automatically generated crosswalk for an approach.
 */
export function findEligibleRoadCrosswalk(
    layout: RoadRenderLayout,
    laneGraph: LaneGraph,
    options: BuildCrosswalksOptions,
    approach: { readonly nodeId: string; readonly segmentId: string },
): RoadCrosswalk | null {
    const crosswalkId: string = createRoadCrosswalkId(approach);

    return (
        buildRoadCrosswalks(layout, laneGraph, options).find(
            (crosswalk) => crosswalk.id === crosswalkId,
        ) ?? null
    );
}
