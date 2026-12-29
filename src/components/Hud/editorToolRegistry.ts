import type { RoadIconKind } from '#/components/RoadToolbar/RoadIcon';
import {
    getRoadProfileLaneCount,
    isAsymmetricRoadProfile,
    isHighwayProfile,
    getRoadProfileWithDirection,
    isOneWayRoadProfile,
    type AsymmetricRoadProfile,
    type RoadProfile,
} from '#/roads/model';
import { isAsymmetricRoadToolsEnabled } from '#/config/asymmetricRoadFeature';
import type { HudToolCategory, HudToolId } from '#/state/hudStore';
import type { PavementWordEditorMode } from '#/state/roadEditorStore';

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
 * Describes one top-level entry of the tool dock.
 */
export interface HudToolCategoryDefinition {
    readonly icon: RoadIconKind;
    readonly id: HudToolCategory;
}

/**
 * Lists tool categories in dock order. The position is also the number key.
 */
export const HUD_TOOL_CATEGORIES: readonly HudToolCategoryDefinition[] =
    Object.freeze([
        { icon: 'straight', id: 'roads' },
        { icon: 'traffic-light', id: 'junctions' },
        { icon: 'stop-sign', id: 'signs' },
        { icon: 'markings', id: 'markings' },
        { icon: 'remove', id: 'demolition' },
        { icon: 'depot', id: 'service' },
    ]);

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
        category: 'roads',
        icon: 'highway',
        id: 'road-highway',
        label: 'Highway',
        shortLabel: 'Highway',
    },
    {
        category: 'roads',
        icon: 'asymmetric-1-2',
        id: 'road-asymmetric-three-lane',
        label: 'Three-lane road 1+2',
        shortLabel: 'Three-lane 1+2',
    },
    {
        category: 'roads',
        icon: 'asymmetric-2-3',
        id: 'road-asymmetric-five-lane',
        label: 'Five-lane road 2+3',
        shortLabel: 'Five-lane 2+3',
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
        category: 'signs',
        icon: 'speed-limit',
        id: 'sign-speed-limit',
        label: 'Speed limit',
        shortLabel: 'Limit',
    },
    {
        category: 'demolition',
        icon: 'remove',
        id: 'demolish-road',
        label: 'Remove road section',
        shortLabel: 'Road',
    },
    {
        category: 'demolition',
        icon: 'depot',
        id: 'demolish-depot',
        label: 'Remove depot',
        shortLabel: 'Depot',
    },
    {
        category: 'service',
        icon: 'depot',
        id: 'place-depot',
        label: 'Road service depot',
        shortLabel: 'Depot',
    },
    {
        category: 'service',
        icon: 'work-zone',
        id: 'work-zone',
        label: 'Work zone',
        shortLabel: 'Work zone',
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
        case 'service':
            return 'Service';
        case 'signs':
            return 'Signs';
    }
}

/**
 * Narrows an editor tool to one of the asymmetric road families.
 */
export function isHudAsymmetricRoadTool(
    tool: HudToolId,
): tool is Extract<
    HudToolId,
    'road-asymmetric-five-lane' | 'road-asymmetric-three-lane'
> {
    return (
        tool === 'road-asymmetric-five-lane' ||
        tool === 'road-asymmetric-three-lane'
    );
}

/**
 * Returns tools available in a selected HUD category.
 *
 * Asymmetric road families are hidden when the development acceptance tools
 * are not enabled.
 */
export function getHudTools(
    category: HudToolCategory,
): readonly HudToolDefinition[] {
    const areAsymmetricRoadsEnabled: boolean = isAsymmetricRoadToolsEnabled();

    return HUD_TOOLS.filter(
        (tool) =>
            tool.category === category &&
            (areAsymmetricRoadsEnabled || !isHudAsymmetricRoadTool(tool.id)),
    );
}
/**
 * Narrows an editor tool to a STOP or YIELD marking tool.
 */
export function isHudTrafficControlMarkingTool(
    tool: HudToolId | undefined,
): tool is Extract<HudToolId, 'stop-line' | 'yield-line'> {
    return tool === 'stop-line' || tool === 'yield-line';
}

type HudPavementWordToolId = Extract<
    HudToolId,
    | 'word-only'
    | 'word-slow'
    | 'word-stop'
    | 'word-stop-ahead'
    | 'word-yield-ahead'
>;

const PAVEMENT_WORD_TEMPLATE_IDS: Readonly<
    Record<HudPavementWordToolId, PavementWordEditorMode['templateId']>
> = Object.freeze({
    'word-only': 'ONLY',
    'word-slow': 'SLOW',
    'word-stop': 'STOP',
    'word-stop-ahead': 'STOP_AHEAD',
    'word-yield-ahead': 'YIELD_AHEAD',
});

/**
 * Narrows an editor tool to a pavement-word tool.
 */
export function isHudPavementWordTool(
    tool: HudToolId | undefined,
): tool is HudPavementWordToolId {
    return (
        tool !== undefined && Object.hasOwn(PAVEMENT_WORD_TEMPLATE_IDS, tool)
    );
}

/**
 * Returns the pavement-word template placed by a pavement-word tool.
 */
export function getPavementWordTemplateId(
    tool: HudPavementWordToolId,
): PavementWordEditorMode['templateId'] {
    return PAVEMENT_WORD_TEMPLATE_IDS[tool];
}

/**
 * Narrows an editor tool to a selectable road profile tool.
 */
export function isHudRoadTool(
    tool: HudToolId,
): tool is Extract<
    HudToolId,
    | 'road-asymmetric-five-lane'
    | 'road-asymmetric-three-lane'
    | 'road-four-lane'
    | 'road-highway'
    | 'road-one-lane'
    | 'road-two-lane'
> {
    return (
        isHudAsymmetricRoadTool(tool) ||
        tool === 'road-four-lane' ||
        tool === 'road-highway' ||
        tool === 'road-one-lane' ||
        tool === 'road-two-lane'
    );
}

/**
 * Names the two orientations of each asymmetric road family.
 *
 * The orientation is read along the construction direction, from the start
 * node to the end node.
 */
const ASYMMETRIC_FAMILY_PROFILES: Readonly<
    Record<
        'road-asymmetric-five-lane' | 'road-asymmetric-three-lane',
        {
            readonly forwardHeavy: AsymmetricRoadProfile;
            readonly forwardLight: AsymmetricRoadProfile;
        }
    >
> = {
    'road-asymmetric-five-lane': {
        forwardHeavy: 'asymmetric-3-forward-2-backward',
        forwardLight: 'asymmetric-2-forward-3-backward',
    },
    'road-asymmetric-three-lane': {
        forwardHeavy: 'asymmetric-2-forward-1-backward',
        forwardLight: 'asymmetric-1-forward-2-backward',
    },
};

/**
 * Resolves a selected road catalogue item while preserving its current direction.
 *
 * An asymmetric family keeps the orientation of the current asymmetric
 * profile, so the choice survives a switch between the two families.
 */
export function getRoadProfileForHudTool(
    selectedProfile: RoadProfile,
    tool: Extract<
        HudToolId,
        | 'road-asymmetric-five-lane'
        | 'road-asymmetric-three-lane'
        | 'road-four-lane'
        | 'road-highway'
        | 'road-one-lane'
        | 'road-two-lane'
    >,
): RoadProfile {
    if (isHudAsymmetricRoadTool(tool)) {
        const family = ASYMMETRIC_FAMILY_PROFILES[tool];

        return isAsymmetricRoadProfile(selectedProfile) &&
            getRoadProfileLaneCount(selectedProfile, 'forward') >
                getRoadProfileLaneCount(selectedProfile, 'backward')
            ? family.forwardHeavy
            : family.forwardLight;
    }

    if (tool === 'road-highway') return 'highway';

    return tool === 'road-one-lane'
        ? 'one-way-one-lane'
        : getRoadProfileWithDirection(
              tool === 'road-four-lane' ? 'four-lane' : 'two-lane',
              // A highway is always one-way, so it is no choice to preserve.
              isOneWayRoadProfile(selectedProfile) &&
                  !isHighwayProfile(selectedProfile),
          );
}

const ASYMMETRIC_ROAD_ICONS: Readonly<
    Record<AsymmetricRoadProfile, RoadIconKind>
> = {
    'asymmetric-1-forward-2-backward': 'asymmetric-1-2',
    'asymmetric-2-forward-1-backward': 'asymmetric-2-1',
    'asymmetric-2-forward-3-backward': 'asymmetric-2-3',
    'asymmetric-3-forward-2-backward': 'asymmetric-3-2',
};

/**
 * Returns the icon that shows the directional lane counts of a profile.
 *
 * The first count is the number of forward lanes, read along the construction
 * direction.
 */
export function getAsymmetricRoadIconKind(
    profile: AsymmetricRoadProfile,
): RoadIconKind {
    return ASYMMETRIC_ROAD_ICONS[profile];
}

/**
 * Returns the icon of a catalogue card, following the selected orientation of
 * the asymmetric road families.
 */
export function getHudToolIcon(
    tool: HudToolDefinition,
    selectedProfile: RoadProfile,
): RoadIconKind {
    if (!isHudAsymmetricRoadTool(tool.id)) {
        return tool.icon;
    }

    const profile: RoadProfile = getRoadProfileForHudTool(
        selectedProfile,
        tool.id,
    );

    return isAsymmetricRoadProfile(profile)
        ? getAsymmetricRoadIconKind(profile)
        : tool.icon;
}
