import type { RoadIconKind } from '#/components/RoadToolbar/RoadIcon';
import {
    getRoadProfileWithDirection,
    isOneWayRoadProfile,
    type RoadProfile,
} from '#/roads/model';
import type { HudToolCategory, HudToolId } from '#/state/hudStore';

/**
 * Describes a selectable editor tool in the shallow HUD catalogue.
 */
export interface HudToolDefinition {
    readonly category: HudToolCategory;
    readonly icon: RoadIconKind;
    readonly id: HudToolId;
    readonly label: string;
    /** Short caption shown on the catalogue card. */
    readonly shortLabel: string;
}

/**
 * Lists currently implemented editor tools by their top-level category.
 */
export const HUD_TOOLS: readonly HudToolDefinition[] = Object.freeze([
    {
        category: 'junctions',
        icon: 'yield-sign',
        id: 'approach-priority',
        label: 'Approach Priority',
        shortLabel: 'Priority',
    },
    {
        category: 'junctions',
        icon: 'arrow-right',
        id: 'lane-connector',
        label: 'Lane Connector',
        shortLabel: 'Connector',
    },
    {
        category: 'junctions',
        icon: 'traffic-light',
        id: 'traffic-lights',
        label: 'Traffic Lights',
        shortLabel: 'Signals',
    },
    {
        category: 'roads',
        icon: 'one-way',
        id: 'road-one-lane',
        label: 'One-lane road',
        shortLabel: 'One-lane',
    },
    {
        category: 'roads',
        icon: 'straight',
        id: 'road-two-lane',
        label: 'Two-lane road',
        shortLabel: 'Two-lane',
    },
    {
        category: 'roads',
        icon: 'straight-four',
        id: 'road-four-lane',
        label: 'Four-lane road',
        shortLabel: 'Four-lane',
    },
    {
        category: 'markings',
        icon: 'crosswalk',
        id: 'crosswalk',
        label: 'Crosswalk',
        shortLabel: 'Crosswalk',
    },
    {
        category: 'markings',
        icon: 'lane-lines',
        id: 'lane-lines',
        label: 'Lane lines',
        shortLabel: 'Lines',
    },
    {
        category: 'markings',
        icon: 'arrow-right',
        id: 'lane-arrows',
        label: 'Lane-use arrows',
        shortLabel: 'Arrows',
    },
    {
        category: 'markings',
        icon: 'markings',
        id: 'word-stop',
        label: 'STOP pavement word',
        shortLabel: 'STOP',
    },
    {
        category: 'markings',
        icon: 'markings',
        id: 'word-stop-ahead',
        label: 'STOP AHEAD pavement word',
        shortLabel: 'STOP AHEAD',
    },
    {
        category: 'markings',
        icon: 'markings',
        id: 'word-yield-ahead',
        label: 'YIELD AHEAD pavement word',
        shortLabel: 'YIELD AHEAD',
    },
    {
        category: 'markings',
        icon: 'markings',
        id: 'word-slow',
        label: 'SLOW pavement word',
        shortLabel: 'SLOW',
    },
    {
        category: 'markings',
        icon: 'markings',
        id: 'word-only',
        label: 'ONLY pavement word',
        shortLabel: 'ONLY',
    },
    {
        category: 'markings',
        icon: 'stop-line',
        id: 'stop-line',
        label: 'STOP line',
        shortLabel: 'STOP line',
    },
    {
        category: 'markings',
        icon: 'yield-line',
        id: 'yield-line',
        label: 'YIELD line',
        shortLabel: 'YIELD line',
    },
    {
        category: 'signs',
        icon: 'stop-sign',
        id: 'sign-stop',
        label: 'STOP sign',
        shortLabel: 'STOP',
    },
    {
        category: 'signs',
        icon: 'yield-sign',
        id: 'sign-yield',
        label: 'YIELD sign',
        shortLabel: 'YIELD',
    },
    {
        category: 'demolition',
        icon: 'remove',
        id: 'demolish-road',
        label: 'Remove road section',
        shortLabel: 'Road',
    },
]);

/**
 * Returns the display name of a HUD tool category.
 */
export function getHudCategoryLabel(category: HudToolCategory): string {
    switch (category) {
        case 'demolition':
            return 'Remove';
        case 'junctions':
            return 'Junctions';
        case 'markings':
            return 'Markings';
        case 'roads':
            return 'Roads';
        case 'signs':
            return 'Signs';
    }
}

/**
 * Returns tools available in a selected HUD category.
 */
export function getHudTools(
    category: HudToolCategory,
): readonly HudToolDefinition[] {
    return HUD_TOOLS.filter((tool) => tool.category === category);
}

/**
 * Narrows an editor tool to a STOP or YIELD marking tool.
 */
export function isHudTrafficControlMarkingTool(
    tool: HudToolId | undefined,
): tool is Extract<HudToolId, 'stop-line' | 'yield-line'> {
    return tool === 'stop-line' || tool === 'yield-line';
}

/**
 * Narrows an editor tool to a selectable road profile tool.
 */
export function isHudRoadTool(
    tool: HudToolId,
): tool is Extract<
    HudToolId,
    'road-four-lane' | 'road-one-lane' | 'road-two-lane'
> {
    return (
        tool === 'road-four-lane' ||
        tool === 'road-one-lane' ||
        tool === 'road-two-lane'
    );
}

/**
 * Resolves a selected road catalogue item while preserving its current direction.
 */
export function getRoadProfileForHudTool(
    selectedProfile: RoadProfile,
    tool: Extract<
        HudToolId,
        'road-four-lane' | 'road-one-lane' | 'road-two-lane'
    >,
): RoadProfile {
    return tool === 'road-one-lane'
        ? 'one-way-one-lane'
        : getRoadProfileWithDirection(
              tool === 'road-four-lane' ? 'four-lane' : 'two-lane',
              isOneWayRoadProfile(selectedProfile),
          );
}
