import { getRoadMaximumPavementOffset, type RoadPoint } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import type { RoadRenderLayout } from '#/roads/roadGeometryTypes';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import { doesCircleIntersectRenderedPavement } from '#/roads/roadPavement';
import { getFootprintPolygon, toMapPoint } from '#/roadService/mapPose';
import {
    doConvexShapesOverlap,
    getRoadLayout,
} from '#/roadService/roadsidePlacement';
import {
    SCENERY_KINDS,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';
import { getSceneryRole, SIDEWALK_WIDTH } from '#/scenery/territory';

/*
 * The landscaping of a map is calculated from its objects and its roads. It is
 * not stored, so it always fits the current roads: undo, redo, and a loaded map
 * give the same result without own data.
 */

/** Side of a site, seen in its local coordinates with the front at negative z. */
type SiteSide = 'front' | 'left' | 'right';

/** Describes the land beside one side of a site. */
interface LandscapeStrip {
    readonly depth: number;
    readonly items: readonly LandscapeItem[];
    readonly side: SiteSide;
}

type LandscapeItem = 'bench' | 'flower-bed' | 'shrub' | 'street-lamp' | 'tree';

/** A place for rest with a bench and a lamp lies between groups of plants. */
const STREET_ITEMS: readonly LandscapeItem[] = [
    'tree',
    'shrub',
    'flower-bed',
    'bench',
    'street-lamp',
    'tree',
    'shrub',
    'shrub',
];
const GARDEN_ITEMS: readonly LandscapeItem[] = [
    'tree',
    'shrub',
    'shrub',
    'tree',
    'flower-bed',
    'shrub',
];

/** Sites with landscaping. Add a kind here to give it the same treatment. */
const LANDSCAPED_SITES: Partial<
    Record<SceneryKind, readonly LandscapeStrip[]>
> = {
    'department-store': [
        { depth: 1.35, items: STREET_ITEMS, side: 'front' },
        { depth: 1.45, items: GARDEN_ITEMS, side: 'left' },
        { depth: 1.2, items: GARDEN_ITEMS, side: 'right' },
    ],
};

const TREE_KINDS: readonly SceneryKind[] = [
    'round-tree',
    'maple-tree',
    'birch-tree',
];
/** Free radius around an item. The crown of a tree can hang over a path. */
const ITEM_RADII: Readonly<Record<LandscapeItem, number>> = {
    bench: 0.27,
    'flower-bed': 0.46,
    shrub: 0.24,
    'street-lamp': 0.12,
    tree: 0.3,
};
const ITEM_SPACING: number = 0.72;
const POSITION_JITTER: number = 0.14;
/** Distances from the edge of the site at which an item can stand. */
const OFFSET_STEP: number = 0.12;
const PATH_CLEARANCE: number = 0.08;
const ITEM_GAP: number = 0.06;
/** Tall items do not hide a crossing from drivers. */
const SIGHT_DISTANCE: number = 2;
const LOW_ITEMS: ReadonlySet<LandscapeItem> = new Set(['bench', 'flower-bed']);

/** Rotation of each side relative to the front. */
const SIDE_ROTATIONS: Readonly<Record<SiteSide, number>> = {
    front: 0,
    left: Math.PI / 2,
    right: -Math.PI / 2,
};

interface PlacedItem {
    readonly object: SceneryObject;
    readonly radius: number;
}

/**
 * Returns the objects of a map as they stand beside its current roads.
 *
 * Plants and street furniture on asphalt or on a sidewalk are left out, and the
 * free land around landscaped sites is filled. All other objects are unchanged.
 */
export function resolveLandscape(
    scenery: readonly SceneryObject[],
    network: RoadNetwork,
): readonly SceneryObject[] {
    const layout: RoadRenderLayout = getRoadLayout(network);
    const kept: readonly SceneryObject[] = scenery.filter(
        ({ kind, position }) =>
            !isRemovable(kind) ||
            !doesCircleIntersectRenderedPavement(
                layout,
                position,
                SIDEWALK_WIDTH,
            ),
    );
    const placed: PlacedItem[] = [];

    for (const site of kept) {
        for (const strip of LANDSCAPED_SITES[site.kind] ?? []) {
            placeStrip(site, strip, { kept, layout, network, placed });
        }
    }

    return placed.length === 0
        ? kept
        : [...kept, ...placed.map(({ object }) => object)];
}

/** A road simply covers flat ground, so only upright objects disappear. */
function isRemovable(kind: SceneryKind): boolean {
    return (
        getSceneryRole(kind) === 'adaptable' &&
        SCENERY_KINDS[kind].category !== 'ground'
    );
}

interface Surroundings {
    readonly kept: readonly SceneryObject[];
    readonly layout: RoadRenderLayout;
    readonly network: RoadNetwork;
    /** Receives the new items. */
    readonly placed: PlacedItem[];
}

/**
 * Adds the items of one strip. A place that is not free stays empty, and the
 * item moves on to the next one.
 */
function placeStrip(
    site: SceneryObject,
    { depth, items, side }: LandscapeStrip,
    surroundings: Surroundings,
): void {
    const { footprint } = SCENERY_KINDS[site.kind];
    const isFront: boolean = side === 'front';
    const length: number = isFront ? footprint.width : footprint.depth;
    const edge: number = (isFront ? footprint.depth : footprint.width) / 2;
    const count: number = Math.floor(length / ITEM_SPACING);
    let itemIndex: number = Math.floor(
        getNoise(`${site.id}:${side}`) * items.length,
    );

    for (let index: number = 0; index < count; index += 1) {
        const id: string = `${site.id}:${side}:${index}`;
        const item: LandscapeItem = items[itemIndex % items.length];
        const radius: number = ITEM_RADII[item];
        const along: number =
            (index + 0.5 - count / 2) * (length / count) +
            (getNoise(`${id}:along`) - 0.5) * 2 * POSITION_JITTER;
        const kind: SceneryKind = getItemKind(item, id);
        const steps: number =
            Math.floor((depth - 2 * radius) / OFFSET_STEP) + 1;
        const firstStep: number = Math.floor(getNoise(`${id}:offset`) * steps);

        for (let step: number = 0; step < steps; step += 1) {
            const away: number =
                edge + radius + ((firstStep + step) % steps) * OFFSET_STEP;
            const object: SceneryObject = {
                id,
                kind,
                position: toMapPoint(
                    site,
                    ...(isFront
                        ? ([along, -away] as const)
                        : ([side === 'left' ? -away : away, along] as const)),
                ),
                // Furniture looks at the building; plants can have any angle.
                rotationRadians:
                    item === 'bench' || item === 'street-lamp'
                        ? site.rotationRadians + SIDE_ROTATIONS[side]
                        : getNoise(`${id}:angle`) * 2 * Math.PI,
                variant: Math.floor(
                    getNoise(`${id}:variant`) *
                        SCENERY_KINDS[kind].variantCount,
                ),
            };

            if (isFree(object, item, surroundings)) {
                surroundings.placed.push({ object, radius });
                itemIndex += 1;
                break;
            }
        }
    }
}

function getItemKind(item: LandscapeItem, id: string): SceneryKind {
    return item === 'tree'
        ? TREE_KINDS[Math.floor(getNoise(`${id}:tree`) * TREE_KINDS.length)]
        : item;
}

function isFree(
    { position }: SceneryObject,
    item: LandscapeItem,
    { kept, layout, network, placed }: Surroundings,
): boolean {
    const radius: number = ITEM_RADII[item];
    const area = getFootprintPolygon(
        { position, rotationRadians: 0 },
        {
            depth: 2 * (radius + PATH_CLEARANCE),
            width: 2 * (radius + PATH_CLEARANCE),
        },
    );

    return (
        !doesCircleIntersectRenderedPavement(
            layout,
            position,
            radius + SIDEWALK_WIDTH,
        ) &&
        (LOW_ITEMS.has(item) || !isNearJunction(network, position)) &&
        placed.every(
            (other) =>
                calculateDistance(other.object.position, position) >
                other.radius + radius + ITEM_GAP,
        ) &&
        kept.every((object) => {
            const { category, footprint } = SCENERY_KINDS[object.kind];
            const reach: number =
                Math.hypot(footprint.width, footprint.depth) + 2 * radius;

            return (
                calculateDistance(object.position, position) > reach ||
                // The site itself: the strip begins at its edge.
                (LANDSCAPED_SITES[object.kind] !== undefined &&
                    category === 'building') ||
                !doConvexShapesOverlap(
                    getFootprintPolygon(object, footprint),
                    area,
                )
            );
        })
    );
}

function isNearJunction(network: RoadNetwork, position: RoadPoint): boolean {
    return network.nodes.some(({ id, point }) => {
        const distance: number = calculateDistance(point, position);
        if (distance > SIGHT_DISTANCE + 3) return false;
        const roads = network.segments.filter(
            ({ endNodeId, startNodeId }) =>
                startNodeId === id || endNodeId === id,
        );

        return (
            roads.length > 2 &&
            distance <
                SIGHT_DISTANCE +
                    Math.max(
                        ...roads.map(({ profile }) =>
                            getRoadMaximumPavementOffset(profile),
                        ),
                    )
        );
    });
}

/** Returns a number from zero to one that only depends on the text. */
function getNoise(text: string): number {
    let hash: number = 2166136261;
    for (let index: number = 0; index < text.length; index += 1) {
        hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
    }
    // Mixes the last characters into all bits.
    hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
    hash = Math.imul(hash ^ (hash >>> 13), 3266489909);

    return ((hash ^ (hash >>> 16)) >>> 0) / 2 ** 32;
}
