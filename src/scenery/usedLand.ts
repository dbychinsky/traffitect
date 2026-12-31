import type { RoadPoint } from '#/roads/model';
import { getFootprintPolygon, toMapPoint } from '#/roadService/mapPose';
import {
    getSceneryFootprint,
    isBuilding,
    SCENERY_KINDS,
    type SceneryKind,
    type SceneryObject,
} from '#/scenery/scenery';
import type { SiteArea } from '#/scenery/siteArea';
import { getUsedAreas } from '#/scenery/siteGround';

/** Side of one cell of the town in scene units. */
export const TOWN_CELL_SIZE: number = 2;
/** The greenery of a town ends at this distance from its last building. */
export const TOWN_REACH: number = 13;

/** Describes a cell of the land in and around a town. */
export interface TownCell {
    readonly column: number;
    readonly row: number;
    /** Distance from the middle of the cell to the nearest building site. */
    readonly distance: number;
    readonly nearestKind: SceneryKind;
}

/** Answers questions about the land between the objects of a map. */
export interface UsedLand {
    /** Every cell near a building. A map without buildings has none. */
    readonly cells: readonly TownCell[];
    getCell(point: RoadPoint): TownCell | undefined;
    /** Returns whether a circle touches no building, asphalt, or walk. */
    isOpen(point: RoadPoint, radius: number): boolean;
}

interface PlacedArea {
    readonly area: SiteArea;
    readonly cosine: number;
    readonly object: SceneryObject;
    readonly sine: number;
}

/** Larger circles than this are not supported. */
const MAXIMUM_RADIUS: number = 1;

/**
 * Indexes the land that objects use. Plants and street furniture do not count,
 * because they can stand close together.
 */
export function createUsedLand(scenery: readonly SceneryObject[]): UsedLand {
    const areas: Map<string, PlacedArea[]> = new Map();
    const cells: Map<string, TownCell> = new Map();

    for (const object of scenery) {
        const { category } = SCENERY_KINDS[object.kind];
        if (category === 'plant' || category === 'furniture') continue;
        const placement = {
            cosine: Math.cos(object.rotationRadians),
            object,
            sine: Math.sin(object.rotationRadians),
        };

        for (const area of getUsedAreas(object)) {
            const placed: PlacedArea = { ...placement, area };
            forEachCell(getCorners(object, area), MAXIMUM_RADIUS, (key) => {
                const list: PlacedArea[] | undefined = areas.get(key);
                if (list === undefined) areas.set(key, [placed]);
                else list.push(placed);
            });
        }
        if (isBuilding(object)) addTownCells(cells, object, placement);
    }

    return {
        cells: [...cells.values()],
        getCell: ({ x, z }) => cells.get(getCellKey(toCell(x), toCell(z))),
        isOpen: (point, radius) =>
            (
                areas.get(getCellKey(toCell(point.x), toCell(point.z))) ?? []
            ).every((placed) => getDistance(placed, point) >= radius),
    };
}

function addTownCells(
    cells: Map<string, TownCell>,
    object: SceneryObject,
    placement: Omit<PlacedArea, 'area'>,
): void {
    const footprint = getSceneryFootprint(object);
    const { centerZ = 0, depth, width } = footprint;
    const site: PlacedArea = {
        ...placement,
        area: {
            back: centerZ + depth / 2,
            front: centerZ - depth / 2,
            left: -width / 2,
            right: width / 2,
        },
    };

    forEachCell(
        getFootprintPolygon(object, footprint),
        TOWN_REACH,
        (key, column, row) => {
            const distance: number = getDistance(
                site,
                getCellCenter({ column, row }),
            );
            if (distance > TOWN_REACH) return;
            const known: TownCell | undefined = cells.get(key);
            if (known !== undefined && known.distance <= distance) return;
            cells.set(key, { column, distance, nearestKind: object.kind, row });
        },
    );
}

/** Returns the middle of a cell on the map. */
export function getCellCenter({
    column,
    row,
}: Pick<TownCell, 'column' | 'row'>): RoadPoint {
    return {
        x: (column + 0.5) * TOWN_CELL_SIZE,
        z: (row + 0.5) * TOWN_CELL_SIZE,
    };
}

/** Returns the distance to an area, which is zero inside of it. */
function getDistance(
    { area, cosine, object: { position }, sine }: PlacedArea,
    point: RoadPoint,
): number {
    const dx: number = point.x - position.x;
    const dz: number = point.z - position.z;
    const x: number = dx * cosine - dz * sine;
    const z: number = dx * sine + dz * cosine;

    return Math.hypot(
        Math.max(area.left - x, 0, x - area.right),
        Math.max(area.front - z, 0, z - area.back),
    );
}

function getCorners(
    object: SceneryObject,
    { back, front, left, right }: SiteArea,
): readonly RoadPoint[] {
    return [
        toMapPoint(object, left, front),
        toMapPoint(object, right, front),
        toMapPoint(object, right, back),
        toMapPoint(object, left, back),
    ];
}

function forEachCell(
    corners: readonly RoadPoint[],
    margin: number,
    visit: (key: string, column: number, row: number) => void,
): void {
    const xs: readonly number[] = corners.map(({ x }) => x);
    const zs: readonly number[] = corners.map(({ z }) => z);
    const lastColumn: number = toCell(Math.max(...xs) + margin);
    const lastRow: number = toCell(Math.max(...zs) + margin);

    for (
        let column: number = toCell(Math.min(...xs) - margin);
        column <= lastColumn;
        column += 1
    ) {
        for (
            let row: number = toCell(Math.min(...zs) - margin);
            row <= lastRow;
            row += 1
        ) {
            visit(getCellKey(column, row), column, row);
        }
    }
}

function toCell(coordinate: number): number {
    return Math.floor(coordinate / TOWN_CELL_SIZE);
}

function getCellKey(column: number, row: number): string {
    return `${column}:${row}`;
}
