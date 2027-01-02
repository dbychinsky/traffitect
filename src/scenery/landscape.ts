import { getRoadMaximumPavementOffset, type RoadPoint } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import type { RoadRenderLayout } from '#/roads/roadGeometryTypes';
import { calculateDistance } from '#/roads/roadNetworkPrimitives';
import { isRoadsideNear } from '#/roads/roadsideClearance';
import { getDepotLotPolygon, type RoadServiceDepot } from '#/roadService/depot';
import { resolveDepotDriveways } from '#/roadService/depotPlacement';
import { getFootprintPolygon } from '#/roadService/mapPose';
import {
    doConvexShapesOverlap,
    getRoadLayout,
} from '#/roadService/roadsidePlacement';
import {
    SCENERY_KINDS,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';
import {
    ITEM_RADII,
    plantBlocks,
    plantStreets,
    type GreeneryItem,
    type PlaceItem,
} from '#/scenery/greenery';
import { createFrontCheck, plantLawns, plantRows } from '#/scenery/streetRows';
import { getSceneryRole } from '#/scenery/territory';
import { createUsedLand, type UsedLand } from '#/scenery/usedLand';

/*
 * The landscaping of a map is calculated from its objects and its roads. It is
 * not stored, so it always fits the current roads: undo, redo, and a loaded map
 * give the same result without own data.
 */

const PATH_CLEARANCE: number = 0.05;
const ITEM_GAP: number = 0.04;
/** Plants and lamps do not hide a crossing from drivers. */
const SIGHT_DISTANCE: number = 2;
/** Side of the cells that hold placed items; no two items need more space. */
const PLACED_CELL_SIZE: number = 1;

interface PlacedItem {
    readonly position: RoadPoint;
    readonly radius: number;
}

/**
 * Returns the objects of a map as they stand beside its current roads.
 *
 * Plants and street furniture on asphalt or on a sidewalk are left out, and
 * greenery grows on the open land of the town. The same applies to the lot and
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
            (!isRoadsideNear(layout, object.position, 0) &&
                !overlapsArea(
                    depotAreas,
                    getFootprintPolygon(
                        object,
                        SCENERY_KINDS[object.kind].footprint,
                    ),
                )),
    );
    const land: UsedLand = createUsedLand(kept);
    if (land.cells.length === 0) return kept;

    const added: SceneryObject[] = [];
    const placed = createPlacedItems(kept);
    const junctions: readonly PlacedItem[] = getSightAreas(network);
    const place: PlaceItem = (object, item) => {
        const { position } = object;
        const radius: number = ITEM_RADII[item];
        if (
            !land.isOpen(position, radius + PATH_CLEARANCE) ||
            !placed.hasRoom(position, radius) ||
            junctions.some(
                (junction) =>
                    calculateDistance(junction.position, position) <
                    junction.radius,
            ) ||
            isRoadsideNear(layout, position, radius) ||
            (depotAreas.length > 0 &&
                overlapsArea(
                    depotAreas,
                    getFootprintPolygon(
                        { position, rotationRadians: 0 },
                        { depth: 2 * radius, width: 2 * radius },
                    ),
                ))
        ) {
            return false;
        }
        placed.add({ position, radius });
        added.push(object);

        return true;
    };
    const isInRow = plantRows(kept, place);
    const isBeforeFront = createFrontCheck(kept);
    plantStreets(
        layout,
        land,
        (object, item) =>
            !(item === 'tree' && isBeforeFront(object.position)) &&
            place(object, item),
        isInRow,
    );
    plantLawns(kept, place);
    // The greenery of a block leaves the fronts of the newer houses open.
    const isBeforeHouse = createFrontCheck(
        kept.filter(({ kind }) => kind === 'detached-house'),
    );
    plantBlocks(
        land,
        (object, item) =>
            !(item === 'tree' && isBeforeHouse(object.position)) &&
            place(object, item),
        isInRow,
    );

    return [...kept, ...added];
}

/** A road simply covers flat ground, so only upright objects disappear. */
function isRemovable(kind: SceneryKind): boolean {
    return getSceneryRole(kind) === 'adaptable';
}

function overlapsArea(
    areas: readonly (readonly RoadPoint[])[],
    polygon: readonly RoadPoint[],
): boolean {
    return areas.some((area) => doConvexShapesOverlap(area, polygon));
}

interface PlacedItems {
    add(item: PlacedItem): void;
    hasRoom(position: RoadPoint, radius: number): boolean;
}

/** Remembers where plants stand, starting with those of the map. */
function createPlacedItems(scenery: readonly SceneryObject[]): PlacedItems {
    const cells: Map<string, PlacedItem[]> = new Map();
    const toCell = (value: number): number =>
        Math.floor(value / PLACED_CELL_SIZE);
    const add = (item: PlacedItem): void => {
        const key: string = `${toCell(item.position.x)}:${toCell(item.position.z)}`;
        const items: PlacedItem[] | undefined = cells.get(key);
        if (items === undefined) cells.set(key, [item]);
        else items.push(item);
    };

    for (const { kind, position } of scenery) {
        const { category } = SCENERY_KINDS[kind];
        if (category === 'plant' || category === 'furniture') {
            add({
                position,
                radius: ITEM_RADII[getItem(kind)],
            });
        }
    }

    return {
        add,
        hasRoom: (position, radius) => {
            const column: number = toCell(position.x);
            const row: number = toCell(position.z);

            return [-1, 0, 1].every((dx) =>
                [-1, 0, 1].every((dz) =>
                    (cells.get(`${column + dx}:${row + dz}`) ?? []).every(
                        (other) =>
                            calculateDistance(other.position, position) >
                            other.radius + radius + ITEM_GAP,
                    ),
                ),
            );
        },
    };
}

function getItem(kind: SceneryKind): GreeneryItem {
    if (kind === 'hedge' || kind === 'shrub') return kind;

    return SCENERY_KINDS[kind].category === 'plant' ? 'tree' : 'shrub';
}

/** Returns the area at each junction that drivers need to see. */
function getSightAreas(network: RoadNetwork): readonly PlacedItem[] {
    const offsets: Map<string, number[]> = new Map();
    for (const { endNodeId, profile, startNodeId } of network.segments) {
        for (const id of [startNodeId, endNodeId]) {
            offsets.set(id, [
                ...(offsets.get(id) ?? []),
                getRoadMaximumPavementOffset(profile),
            ]);
        }
    }

    return network.nodes.flatMap(({ id, point }) => {
        const roads: readonly number[] = offsets.get(id) ?? [];

        return roads.length > 2
            ? [{ position: point, radius: SIGHT_DISTANCE + Math.max(...roads) }]
            : [];
    });
}
