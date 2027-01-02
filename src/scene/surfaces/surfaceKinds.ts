import { sceneColors } from '#/shared/theme/colors';

/** Names what the surface of a model part is made of. */
export type SurfaceKind = 'brick' | 'concrete' | 'plain' | 'roofing' | 'wood';

/** Values of the vertex attribute that tells the shader about the material. */
export const SURFACE_INDICES: Readonly<Record<SurfaceKind, number>> = {
    brick: 1,
    concrete: 3,
    plain: 0,
    roofing: 4,
    wood: 2,
};

const c = sceneColors;
const COLORS: Readonly<
    Record<Exclude<SurfaceKind, 'plain'>, readonly string[]>
> = {
    brick: [
        c.sceneryBrick,
        c.sceneryBrickBrown,
        c.sceneryBrickLight,
        c.sceneryHouseBrickRed,
    ],
    concrete: [
        c.sceneryConcrete,
        c.sceneryPlaster,
        c.sceneryStone,
        c.sceneryWalk,
        c.sceneryWalkLight,
        c.sceneryWalkShade,
    ],
    roofing: [
        c.sceneryRoof,
        c.sceneryRoofBrown,
        c.sceneryRoofGraphite,
        c.sceneryRoofGrey,
        c.sceneryRoofSlate,
        c.sceneryRoofTerracotta,
    ],
    wood: [c.sceneryWood, c.sceneryWoodDark],
};

/** Returns the material of a part. Its colour token already names it. */
export function getSurfaceKind(color: string): SurfaceKind {
    for (const kind of ['brick', 'concrete', 'roofing', 'wood'] as const) {
        if (COLORS[kind].includes(color)) return kind;
    }

    return 'plain';
}
