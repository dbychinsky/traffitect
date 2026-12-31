import { getRoadMaximumPavementOffset, type RoadPoint } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import type { RoadRenderLayout } from '#/roads/roadGeometryTypes';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import { doesCircleIntersectRenderedPavement } from '#/roads/roadPavement';
import { getDepotLotPolygon, type RoadServiceDepot } from '#/roadService/depot';
import { resolveDepotDriveways } from '#/roadService/depotPlacement';
import { getFootprintPolygon, toMapPoint } from '#/roadService/mapPose';
import {
    doConvexShapesOverlap,
    getRoadLayout,
} from '#/roadService/roadsidePlacement';
import {
    SCENERY_KINDS,
    getSceneryFootprint,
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

type LandscapeItem = 'shrub' | 'street-lamp' | 'tree';

/** A lamp lights the street between groups of plants. */
const STREET_ITEMS: readonly LandscapeItem[] = [
    'tree',
    'shrub',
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
    'shrub',
];

/** Lawns and hedges are part of these sites, so the strips are narrow. */
const BUSINESS_STRIPS: readonly LandscapeStrip[] = [
    { depth: 1.35, items: STREET_ITEMS, side: 'front' },
    { depth: 0.8, items: GARDEN_ITEMS, side: 'left' },
    { depth: 0.8, items: GARDEN_ITEMS, side: 'right' },
];
const RESTAURANT_STRIPS: readonly LandscapeStrip[] = [
    {
        depth: 1.35,
        items: ['tree', 'shrub', 'shrub', 'street-lamp', 'tree'],
        side: 'front',
    },
    { depth: 0.8, items: ['tree', 'shrub', 'shrub'], side: 'left' },
    { depth: 0.8, items: ['tree', 'shrub', 'shrub'], side: 'right' },
];
const GROCERY_STRIPS: readonly LandscapeStrip[] = [
    {
        depth: 1.35,
        items: ['shrub', 'shrub', 'tree', 'shrub', 'tree', 'shrub'],
        side: 'front',
    },
    { depth: 0.8, items: ['shrub', 'tree', 'shrub', 'shrub'], side: 'left' },
    { depth: 0.8, items: ['tree', 'shrub', 'shrub'], side: 'right' },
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
    'family-restaurant': BUSINESS_STRIPS,
    'grocery-store': GROCERY_STRIPS,
    'hardware-store': BUSINESS_STRIPS,
    'local-shops': BUSINESS_STRIPS,
    pharmacy: BUSINESS_STRIPS,
};

const TREE_KINDS: readonly SceneryKind[] = [
    'round-tree',
    'maple-tree',
    'birch-tree',
];
/** Free radius around an item. The crown of a tree can hang over a path. */
const ITEM_RADII: Readonly<Record<LandscapeItem, number>> = {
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
/** Plants and lamps do not hide a crossing from drivers. */
const SIGHT_DISTANCE: number = 2;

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
 * free land around landscaped sites is filled. The same applies to the lot and
 * the driveways of a road service depot. All other objects are unchanged.
 */
export function resolveLandscape(
    scenery: readonly SceneryObject[],
    network: RoadNetwork,
    depots: readonly RoadServiceDepot[] = [],
): readonly SceneryObject[] {
    const layout: RoadRenderLayout = getRoadLayout(network);
    const depotAreas: readonly (readonly RoadPoint[])[] = depots.flatMap(
        (depot) => [
            getDepotLotPolygon(depot),
            ...resolveDepotDriveways(network, depot).map(
                ({ gate, roadLeft, roadRight }) => [
                    gate.left,
                    gate.right,
                    roadRight,
                    roadLeft,
                ],
            ),
        ],
    );
    const kept: readonly SceneryObject[] = scenery.filter(
        (object) =>
            !isRemovable(object.kind) ||
            (!doesCircleIntersectRenderedPavement(
                layout,
                object.position,
                SIDEWALK_WIDTH,
            ) &&
                !overlapsArea(
                    depotAreas,
                    getFootprintPolygon(
                        object,
                        SCENERY_KINDS[object.kind].footprint,
                    ),
                )),
    );
    const placed: PlacedItem[] = [];

    for (const site of kept) {
        const strips =
            site.kind === 'family-restaurant' && site.variant === 0
                ? RESTAURANT_STRIPS
                : (LANDSCAPED_SITES[site.kind] ?? []);
        for (const strip of strips) {
            placeStrip(site, strip, {
                depotAreas,
                kept,
                layout,
                network,
                placed,
            });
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

function overlapsArea(
    areas: readonly (readonly RoadPoint[])[],
    polygon: readonly RoadPoint[],
): boolean {
    return areas.some((area) => doConvexShapesOverlap(area, polygon));
}

interface Surroundings {
    readonly depotAreas: readonly (readonly RoadPoint[])[];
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
    const footprint = getSceneryFootprint(site);
    const centerZ: number = footprint.centerZ ?? 0;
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
                        ? ([along, centerZ - away] as const)
                        : ([
                              side === 'left' ? -away : away,
                              centerZ + along,
                          ] as const)),
                ),
                // A lamp looks at the building; plants can have any angle.
                rotationRadians:
                    item === 'street-lamp'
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
    { depotAreas, kept, layout, network, placed }: Surroundings,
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
        !overlapsArea(depotAreas, area) &&
        !isNearJunction(network, position) &&
        placed.every(
            (other) =>
                calculateDistance(other.object.position, position) >
                other.radius + radius + ITEM_GAP,
        ) &&
        kept.every((object) => {
            const { category } = SCENERY_KINDS[object.kind];
            const footprint = getSceneryFootprint(object);
            const reach: number =
                Math.hypot(footprint.width, footprint.depth) +
                Math.abs(footprint.centerZ ?? 0) +
                2 * radius;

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
