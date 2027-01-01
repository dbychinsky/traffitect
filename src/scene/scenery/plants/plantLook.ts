import { Color, Vector3 } from 'three';
import { getNoise } from '#/scenery/landNoise';
import type { SceneryKind } from '#/scenery/scenery';
import { sceneColors } from '#/shared/theme/colors';

/** Names the kinds of scenery that `plantMaterial` draws. */
export const PLANT_KINDS = [
    'birch-tree',
    'hedge',
    'maple-tree',
    'pine-tree',
    'round-tree',
    'shrub',
] as const satisfies readonly SceneryKind[];
export type PlantKind = (typeof PLANT_KINDS)[number];

export const PLANT_SEASONS = ['summer', 'autumn'] as const;
export type PlantSeason = (typeof PLANT_SEASONS)[number];

/** Contains what makes one plant differ from the others of its model. */
export interface PlantLook {
    /** Width and height relative to the model. */
    readonly scale: Vector3;
    readonly tone: Color;
}

const c = sceneColors;
/** Tones of the leaves. Evergreen plants keep theirs in autumn. */
const TONES: Readonly<
    Record<PlantKind, Partial<Record<PlantSeason, readonly string[]>>>
> = {
    'birch-tree': {
        autumn: [c.leafAutumnGold, c.leafAutumnOlive],
        summer: [c.leafBirch, c.leafFresh],
    },
    hedge: { summer: [c.leafHedge] },
    'maple-tree': {
        autumn: [c.leafAutumnRust, c.leafAutumnRed, c.leafAutumnGold],
        summer: [c.leafMaple, c.leafOak],
    },
    'pine-tree': { summer: [c.leafSpruce, c.leafFir, c.leafPine] },
    'round-tree': {
        autumn: [c.leafAutumnOlive, c.leafAutumnOchre],
        summer: [c.leafLinden, c.leafOak, c.leafFresh],
    },
    shrub: {
        autumn: [c.leafAutumnRust, c.leafAutumnOlive],
        summer: [c.leafShrub, c.leafShrubLight],
    },
};

/**
 * Share of the plants on a map that have already turned. Maps show the end of
 * summer, when maples are the first.
 */
const TURNED_SHARES: Partial<Record<PlantKind, number>> = {
    'birch-tree': 0.12,
    'maple-tree': 0.6,
    'round-tree': 0.05,
};
/** No plant is wider than its model, which fits into its footprint. */
const MINIMUM_WIDTH: number = 0.85;
const HEIGHT_RANGE: readonly [minimum: number, maximum: number] = [0.88, 1.14];
const BRIGHTNESS_RANGE: number = 0.2;

export function isPlantKind(kind: SceneryKind): kind is PlantKind {
    return PLANT_KINDS.some((plant) => plant === kind);
}

/** Returns the seasons in which a kind has different leaves. */
export function getPlantSeasons(kind: PlantKind): readonly PlantSeason[] {
    return PLANT_SEASONS.filter((season) => TONES[kind][season] !== undefined);
}

/** Returns one of the tones of a kind in a season. */
export function getPlantTone(
    kind: PlantKind,
    season: PlantSeason,
    index: number,
): Color {
    const tones: readonly string[] =
        TONES[kind][season] ?? TONES[kind].summer ?? [];

    return new Color(tones[index % tones.length]);
}

/**
 * Returns the proportions and the tone of a plant on a map.
 *
 * They depend only on the id, so a plant looks the same every time. The pieces
 * of a hedge stay equal, because they form one object for the player.
 */
export function getPlantLook(id: string, kind: PlantKind): PlantLook {
    if (kind === 'hedge') {
        return {
            scale: new Vector3(1, 1, 1),
            tone: getPlantTone(kind, 'summer', 0),
        };
    }
    const pick = (name: string): number => getNoise(`${id}:${name}`);
    const width: number = MINIMUM_WIDTH + (1 - MINIMUM_WIDTH) * pick('width');
    const [minimum, maximum] = HEIGHT_RANGE;
    const season: PlantSeason =
        pick('season') < (TURNED_SHARES[kind] ?? 0) ? 'autumn' : 'summer';

    return {
        scale: new Vector3(
            width,
            minimum + (maximum - minimum) * pick('height'),
            width,
        ),
        tone: getPlantTone(
            kind,
            season,
            Math.floor(pick('tone') * 6),
        ).multiplyScalar(1 + (pick('brightness') - 0.5) * BRIGHTNESS_RANGE),
    };
}
