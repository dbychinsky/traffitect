import { getRoadMaximumPavementOffset, type RoadPoint } from '#/roads/model';
import type { RoadRenderLayout } from '#/roads/roadGeometryTypes';
import { getLandNoise, getNoise, smoothBetween } from '#/scenery/landNoise';
import {
    SCENERY_KINDS,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';
import { SIDEWALK_WIDTH } from '#/scenery/territory';
import {
    getCellCenter,
    TOWN_REACH,
    type TownCell,
    type UsedLand,
} from '#/scenery/usedLand';

/*
 * The greenery of a town. It belongs to the streets and the blocks rather than
 * to single buildings: every place on the map has its own fixed pattern, and
 * the edges of the sites play no role in it. Roads and buildings only decide
 * which plants have room.
 */

/** An item with the free radius around it. A crown can hang over a path. */
export type GreeneryItem =
    'hedge' | 'lawn-tree' | 'shrub' | 'street-lamp' | 'tree';

export const ITEM_RADII: Readonly<Record<GreeneryItem, number>> = {
    hedge: 0.2,
    // It fits between two driveways, and its crown hangs over their edges.
    'lawn-tree': 0.21,
    shrub: 0.16,
    'street-lamp': 0.12,
    tree: 0.32,
};

/** Adds an object unless its place is taken, and returns whether it did. */
export type PlaceItem = (object: SceneryObject, item: GreeneryItem) => boolean;

/** Average distance between two items along a street. */
const STREET_STEP: number = 2;
/** Trees do not stand in one line, and gaps of different length divide them. */
const STREET_JITTER: number = 0.65;
const STREET_SETBACKS: readonly [nearest: number, farthest: number] = [
    0.42, 0.85,
];
const STREET_GAP_SHARE: number = 0.22;
/** Every so many places of a street have a lamp in a shopping area. */
const LAMP_INTERVAL: number = 4;
/** Streets farther from the last building have no trees of their own. */
const STREET_TREE_REACH: number = 5;

/** Kinds of homes, whose streets have no decorated lamps. */
const UNLIT_KINDS: ReadonlySet<SceneryKind> = new Set([
    'bungalow',
    'cottage',
    'family-house',
    // The store lights its own front.
    'grocery-store',
]);

/** Sizes of the patches with more and with less greenery. */
const PATCH_SIZE: number = 6.5;
const SPECIES_SIZE: number = 11;
/** Within this distance the land belongs to a block of the town. */
const BLOCK_REACH: number = 3.5;
const PLACE_ATTEMPTS: number = 5;
/** Share of the shrubs that are missing in their groups. */
const SHRUB_GAP_SHARE: number = 0.4;

type GroupMember = readonly [item: GreeneryItem, x: number, z: number];

/** A single tree with room around it. */
const SINGLE_TREE: readonly GroupMember[] = [['tree', 0, 0]];
const TREE_WITH_SHRUBS: readonly GroupMember[] = [
    ['tree', 0, 0],
    ['shrub', 0.54, 0.1],
    ['shrub', 0.36, 0.44],
];
const SHRUBS: readonly GroupMember[] = [
    ['shrub', 0, 0],
    ['shrub', 0.36, 0.1],
    ['shrub', 0.1, 0.38],
    ['shrub', 0.44, 0.44],
];
const COPSE: readonly GroupMember[] = [
    ['tree', 0, 0],
    ['tree', 0.86, 0.3],
    ['tree', 0.12, 0.98],
    ['shrub', 0.44, 0.52],
    ['shrub', 0.5, -0.26],
];

/** Lines the streets of the town with informal groups of trees and lamps. */
export function plantStreets(
    layout: RoadRenderLayout,
    land: UsedLand,
    place: PlaceItem,
    isClaimed: (point: RoadPoint) => boolean = () => false,
): void {
    const visited: Set<string> = new Set();
    for (const { pathPoints, profile } of layout.sections) {
        const edge: number =
            getRoadMaximumPavementOffset(profile) + SIDEWALK_WIDTH;

        for (let index: number = 1; index < pathPoints.length; index += 1) {
            const start: RoadPoint = pathPoints[index - 1];
            const end: RoadPoint = pathPoints[index];
            for (const slot of getStreetSlots(start, end)) {
                for (const side of [-1, 1] as const) {
                    const id: string = `street:${slot.id}:${side}`;
                    if (visited.has(id)) continue;
                    visited.add(id);
                    plantStreetSlot(
                        { ...slot, edge, id, side },
                        land,
                        place,
                        isClaimed,
                    );
                }
            }
        }
    }
}

interface StreetSlot {
    /** Unit vector along the street. */
    readonly direction: RoadPoint;
    readonly id: string;
    /** Number of the place along the street. */
    readonly number: number;
    readonly point: RoadPoint;
}

/**
 * Divides a part of a street into places on a fixed grid of the map. They stay
 * where they are when a junction splits the street or a side becomes longer.
 */
function getStreetSlots(
    start: RoadPoint,
    end: RoadPoint,
): readonly StreetSlot[] {
    const dx: number = end.x - start.x;
    const dz: number = end.z - start.z;
    const length: number = Math.hypot(dx, dz);
    if (length === 0) return [];
    const isAlongX: boolean = Math.abs(dx) >= Math.abs(dz);
    const from: number = isAlongX ? start.x : start.z;
    const run: number = isAlongX ? dx : dz;
    // The two sides keep their names in both directions of a street.
    const sign: number = Math.sign(run);
    const direction: RoadPoint = {
        x: (sign * dx) / length,
        z: (sign * dz) / length,
    };
    const step: number = (STREET_STEP * Math.abs(run)) / length;
    const first: number = Math.ceil(Math.min(from, from + run) / step);
    const last: number = Math.floor(Math.max(from, from + run) / step);

    return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => {
        const number: number = first + index;
        const share: number = (number * step - from) / run;
        const point: RoadPoint = {
            x: start.x + dx * share,
            z: start.z + dz * share,
        };
        const lane: number = Math.round((isAlongX ? point.z : point.x) / 3);

        return {
            direction,
            id: `${isAlongX ? 'x' : 'z'}:${number}:${lane}`,
            number,
            point,
        };
    });
}

function plantStreetSlot(
    {
        direction,
        edge,
        id,
        number,
        point,
        side,
    }: StreetSlot & { readonly edge: number; readonly side: -1 | 1 },
    land: UsedLand,
    place: PlaceItem,
    isClaimed: (point: RoadPoint) => boolean,
): void {
    const cell: TownCell | undefined = land.getCell(point);
    if (cell === undefined || cell.distance > STREET_TREE_REACH) return;
    const isLamp: boolean =
        (((number + (side === 1 ? 2 : 0)) % LAMP_INTERVAL) + LAMP_INTERVAL) %
            LAMP_INTERVAL ===
            0 && !UNLIT_KINDS.has(cell.nearestKind);
    if (!isLamp && getNoise(`${id}:gap`) < STREET_GAP_SHARE) return;

    const [nearest, farthest] = STREET_SETBACKS;
    const getPosition = (attempt: number, setback: number): RoadPoint => {
        const along: number =
            (getNoise(`${id}:along:${attempt}`) - 0.5) * 2 * STREET_JITTER;
        const across: number = side * (edge + setback);

        return {
            x: point.x + direction.x * along - direction.z * across,
            z: point.z + direction.z * along + direction.x * across,
        };
    };

    if (isLamp) {
        // The front of a lamp looks at the street.
        const rotationRadians: number =
            Math.atan2(-direction.z, direction.x) + (side === 1 ? 0 : Math.PI);
        tryPlaces((attempt) =>
            place(
                createObject(
                    id,
                    'street-lamp',
                    getPosition(attempt, 0.2),
                    rotationRadians,
                ),
                'street-lamp',
            ),
        );
        return;
    }

    // A composed row has no scattered shrubs, so a tree takes their place.
    const item: GreeneryItem =
        getNoise(`${id}:item`) < 0.72 || isClaimed(getPosition(0, farthest))
            ? 'tree'
            : 'shrub';
    const kind: SceneryKind =
        item === 'tree' ? getTreeKind(id, point, 0) : 'shrub';
    tryPlaces((attempt) => {
        const setback: number =
            nearest +
            getNoise(`${id}:setback:${attempt}`) * (farthest - nearest);

        return place(
            createObject(id, kind, getPosition(attempt, setback)),
            item,
        );
    });
}

/** Fills the blocks between the streets with groups of plants. */
export function plantBlocks(
    land: UsedLand,
    place: PlaceItem,
    isClaimed: (point: RoadPoint) => boolean = () => false,
): void {
    for (const cell of land.cells) {
        const id: string = `block:${cell.column}:${cell.row}`;
        const center: RoadPoint = getCellCenter(cell);
        if (isClaimed(center)) continue;
        const richness: number = getLandNoise(
            'greenery',
            center.x,
            center.z,
            PATCH_SIZE,
        );
        if (getNoise(id) >= getGroupChance(cell.distance, richness)) continue;
        const angle: number = getNoise(`${id}:turn`) * 2 * Math.PI;
        const middle: RoadPoint = {
            x: center.x + (getNoise(`${id}:x`) - 0.5) * 1.6,
            z: center.z + (getNoise(`${id}:z`) - 0.5) * 1.6,
        };

        getGroup(id, richness, cell.distance).forEach(([item, x, z], index) => {
            const memberId: string = `${id}:${index}`;
            // No two groups have the same shape.
            if (
                index > 0 &&
                item === 'shrub' &&
                getNoise(`${memberId}:left-out`) < SHRUB_GAP_SHARE
            ) {
                return;
            }
            tryPlaces((attempt) => {
                // A member without room moves to a free place nearby.
                const reach: number = 0.12 + attempt * 0.28;
                const position: RoadPoint = {
                    x:
                        middle.x +
                        x * Math.cos(angle) +
                        z * Math.sin(angle) +
                        (getNoise(`${memberId}:x:${attempt}`) - 0.5) *
                            2 *
                            reach,
                    z:
                        middle.z -
                        x * Math.sin(angle) +
                        z * Math.cos(angle) +
                        (getNoise(`${memberId}:z:${attempt}`) - 0.5) *
                            2 *
                            reach,
                };
                const kind: SceneryKind =
                    item === 'tree'
                        ? getTreeKind(memberId, center, cell.distance)
                        : 'shrub';

                return place(createObject(memberId, kind, position), item);
            });
        });
    }
}

/**
 * Returns how likely a cell has a group of plants. Blocks of the town have
 * groups and clearings; outside, only the richest patches continue as groves
 * that become rare in the open meadow.
 */
export function getGroupChance(distance: number, richness: number): number {
    // The narrow land between two sites always looks planted.
    const base: number = 0.44 - 0.3 * smoothBetween(0.5, 2.5, distance);
    const inTown: number =
        base + (0.8 - base) * smoothBetween(0.25, 0.7, richness);
    const outside: number = 0.02 + 0.6 * smoothBetween(0.55, 0.8, richness);
    const share: number = smoothBetween(BLOCK_REACH, BLOCK_REACH + 3, distance);
    const fade: number =
        1 - smoothBetween(TOWN_REACH * 0.6, TOWN_REACH, distance);

    return (inTown * (1 - share) + outside * share) * fade;
}

function getGroup(
    id: string,
    richness: number,
    distance: number,
): readonly GroupMember[] {
    const choice: number = getNoise(`${id}:group`);
    // Groves of the open meadow consist of trees rather than of low plants.
    if (distance > BLOCK_REACH) {
        return choice < 0.62
            ? COPSE
            : choice < 0.84
              ? SINGLE_TREE
              : TREE_WITH_SHRUBS;
    }
    // Large groups need the open land behind the buildings.
    if (richness > 0.55 && distance > 1 && choice < 0.35) return COPSE;
    if (choice < 0.3) return SINGLE_TREE;

    return choice < 0.72 ? TREE_WITH_SHRUBS : SHRUBS;
}

/** Neighbouring trees often have the same kind. Conifers grow outside. */
export function getTreeKind(
    id: string,
    { x, z }: RoadPoint,
    distance: number,
): SceneryKind {
    const choice: number =
        getNoise(`${id}:kind`) < 0.62
            ? getLandNoise('species', x, z, SPECIES_SIZE)
            : getNoise(`${id}:other`);
    if (distance > BLOCK_REACH && choice > 0.6) return 'pine-tree';
    if (choice < 0.46) return 'round-tree';

    return choice < 0.68 ? 'birch-tree' : 'maple-tree';
}

export function tryPlaces(placeAttempt: (attempt: number) => boolean): void {
    for (let attempt: number = 0; attempt < PLACE_ATTEMPTS; attempt += 1) {
        if (placeAttempt(attempt)) return;
    }
}

export function createObject(
    id: string,
    kind: SceneryKind,
    position: RoadPoint,
    rotationRadians: number = getNoise(`${id}:angle`) * 2 * Math.PI,
): SceneryObject {
    return {
        id,
        kind,
        position,
        rotationRadians,
        variant: Math.floor(
            getNoise(`${id}:variant`) * SCENERY_KINDS[kind].variantCount,
        ),
    };
}
