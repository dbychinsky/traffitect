import type { BufferGeometry, Vector3Tuple } from 'three';
import { Color } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DetailLevel } from '#/scene/lod/detailLevels';
import {
    addText,
    createGlow,
    createLens,
    placeOnGround,
    type BeaconGeometries,
    type Panel,
} from '#/scene/vehicles/models/emergencyLivery';
import {
    VEHICLE_FINISHES,
    type VehicleFinish,
} from '#/scene/vehicles/models/vehicleBodyFinishes';
import {
    VEHICLE_GROUND_Y,
    createVehicleBodyGeometry,
    createVehicleBodyShell,
    type VehicleBodySize,
} from '#/scene/vehicles/models/vehicleBodyGeometry';
import type {
    VehicleBodyShell,
    VehicleDetailLevel,
} from '#/scene/vehicles/models/vehicleBodyShell';
import {
    POLICE_BODY_STYLES,
    type PoliceStyleId,
} from '#/scene/vehicles/models/vehicleBodyStyles';
import {
    addDisc,
    addLine,
    addPatch,
    createSurfaceBuilder,
    getOffsetPoint,
    getSteps,
    type SurfaceBuilder,
    type SurfacePoint,
} from '#/scene/vehicles/models/vehicleBodySurface';
import { sceneColors } from '#/shared/theme/colors';
import { VEHICLE_TYPES } from '#/traffic/vehicles/vehicleTypes';

/** Describes what differs between the two patrol cars. */
interface PoliceLivery {
    /** Position of the light bar as a share of the length. */
    readonly barX: number;
    readonly badge: {
        readonly finish: VehicleFinish;
        readonly position: SurfacePoint;
    };
    /** Lengthwise range of the white doors as shares, or null without them. */
    readonly doors: readonly [rear: number, front: number] | null;
    readonly text: {
        readonly finish: VehicleFinish;
        readonly low: number;
        readonly unit: number;
        readonly x: number;
    };
}

const WHITE: VehicleFinish = {
    color: sceneColors.policePanelWhite,
    gloss: 0.4,
};
const BLUE_LENS: VehicleFinish = {
    color: sceneColors.ambulanceEmblem,
    gloss: 0.6,
};
const RED_LENS: VehicleFinish = { color: sceneColors.roadSignRed, gloss: 0.6 };

const LIVERIES: Readonly<Record<PoliceStyleId, PoliceLivery>> = {
    'police-sedan': {
        badge: { finish: BLUE_LENS, position: [0.092, 0.082] },
        barX: -0.015,
        doors: [-0.218, 0.153],
        text: {
            finish: VEHICLE_FINISHES.glossBlack,
            low: 0.06,
            unit: 0.0092,
            x: -0.042,
        },
    },
    'police-suv': {
        badge: {
            finish: { color: sceneColors.policeBadge, gloss: 0.5 },
            position: [0.172, 0.118],
        },
        barX: 0.02,
        doors: null,
        text: {
            finish: { color: sceneColors.policeLettering, gloss: 0.5 },
            low: 0.078,
            unit: 0.0115,
            x: -0.025,
        },
    },
};

const BODY_LEVELS: Readonly<Record<DetailLevel, VehicleDetailLevel>> = {
    0: 'near',
    1: 'far',
    2: 'minimal',
};
/** The livery covers the seams of the ordinary body, and draws its own. */
const PANEL_LAYER: number = 0.003;
const DETAIL_LAYER: number = 0.0036;
const TEXT_LAYER: number = 0.0046;

const BAR_LENGTH: number = 0.05;
const BAR_HALF_WIDTH: number = 0.112;
const BAR_HEIGHT: number = 0.022;
/** Gap below the light bar, which stands on two feet. */
const BAR_GAP: number = 0.005;
const GLOW_RADIUS: number = 0.24;

/** Creates the body for the instanced vehicles of the traffic. */
export function createPoliceBodyGeometry(
    id: PoliceStyleId,
    level: DetailLevel,
): BufferGeometry {
    const size: VehicleBodySize = VEHICLE_TYPES[id];
    const shell: VehicleBodyShell = createPoliceShell(id);
    const livery: SurfaceBuilder = createSurfaceBuilder();
    addDoors(livery, shell, LIVERIES[id], level);
    addSigns(livery, shell, LIVERIES[id], level);
    addLightBar(livery, shell, LIVERIES[id], level);
    if (level < 2) addPushBumper(livery, shell);

    return mergeGeometries([
        paintBlack(
            createVehicleBodyGeometry(
                POLICE_BODY_STYLES[id],
                size,
                BODY_LEVELS[level],
            ),
        ),
        livery.build().translate(0, VEHICLE_GROUND_Y, 0),
    ]);
}

/** Creates the lit light bar: red on the left and blue on the right. */
export function createPoliceBeaconGeometries(
    id: PoliceStyleId,
): BeaconGeometries {
    const [x, y] = getBarPosition(createPoliceShell(id), LIVERIES[id]);
    const createSide = (side: number, color: string): BufferGeometry =>
        placeOnGround([
            createLens(
                color,
                [BAR_LENGTH + 0.004, BAR_HEIGHT + 0.004, 0.08],
                [x, y, side * 0.068],
            ),
            createGlow(color, [x, y + 0.02, side * 0.09], GLOW_RADIUS),
        ]);

    return {
        left: createSide(-1, sceneColors.vehicleBrakeLight),
        right: createSide(1, sceneColors.policeBeaconBlue),
        white: placeOnGround([
            createLens(
                sceneColors.vehicleHeadlightFlash,
                [BAR_LENGTH + 0.005, BAR_HEIGHT + 0.002, 0.04],
                [x, y, 0],
            ),
            createGlow(
                sceneColors.vehicleHeadlightFlash,
                [x, y + 0.024, 0],
                GLOW_RADIUS * 0.6,
            ),
        ]),
    };
}

function createPoliceShell(id: PoliceStyleId): VehicleBodyShell {
    return createVehicleBodyShell(POLICE_BODY_STYLES[id], VEHICLE_TYPES[id]);
}

/** Gives the painted surfaces their fixed colour. */
function paintBlack(geometry: BufferGeometry): BufferGeometry {
    const paint: Color = new Color(sceneColors.policeBodyBlack);
    const colors = geometry.getAttribute('color');
    const finishes = geometry.getAttribute('finish');
    for (let index: number = 0; index < colors.count; index += 1) {
        if (finishes.getX(index) === 0) continue;
        colors.setXYZ(
            index,
            colors.getX(index) * paint.r,
            colors.getY(index) * paint.g,
            colors.getZ(index) * paint.b,
        );
    }

    return geometry;
}

/** Adds the white doors of the sedan with their seams and handles. */
function addDoors(
    surface: SurfaceBuilder,
    shell: VehicleBodyShell,
    { doors }: PoliceLivery,
    level: DetailLevel,
): void {
    if (doors === null) return;

    const { getSection, getSideHeights, length, side, style } = shell;
    const [rear, front] = doors;
    const getLow = (): number => style.sill + 0.012;
    const getHigh = (x: number): number => getSection(x).belt - 0.002;
    addPatch(surface, side, {
        finish: WHITE,
        folds: (x) => getSideHeights(x, getLow(), getHigh(x)).slice(1, -1),
        high: getHigh,
        low: getLow,
        offset: PANEL_LAYER,
        stations: getSteps(rear * length, front * length, level === 2 ? 1 : 8),
    });
    if (level > 0) return;

    const middle: number = style.doors.edges[1] * length;
    addLine(surface, side, {
        finish: VEHICLE_FINISHES.glossBlack,
        offset: DETAIL_LAYER,
        points: getSideHeights(middle, getLow(), getHigh(middle)).map(
            (y): SurfacePoint => [middle, y],
        ),
        width: 0.0022,
    });
    for (const handle of style.doors.handles) {
        const x: number = handle * length;
        const y: number = getHigh(x) - 0.014;
        addPatch(surface, side, {
            finish: VEHICLE_FINISHES.glossBlack,
            high: () => y + 0.0035,
            low: () => y - 0.0035,
            offset: DETAIL_LAYER,
            stations: [x - 0.018, x + 0.018],
        });
    }
}

/** Adds the word and the badge on both sides. */
function addSigns(
    surface: SurfaceBuilder,
    { side: sideSurface }: VehicleBodyShell,
    { badge, text }: PoliceLivery,
    level: DetailLevel,
): void {
    if (level === 2) return;

    for (const side of [-1, 1]) {
        const panel: Panel = (along, y, offset) => {
            const [x, height, z] = getOffsetPoint(
                sideSurface,
                [along * side, y],
                offset,
            );

            return [x, height, z * side];
        };
        addText(
            surface,
            text.finish,
            panel,
            'POLICE',
            [text.x * side, text.low],
            {
                offset: TEXT_LAYER,
                strokeWidth: text.unit * 0.95,
                unit: text.unit,
            },
        );
    }
    if (level === 1) return;

    addDisc(surface, sideSurface, badge.position, [0.017, 0.019], {
        finish: badge.finish,
        offset: DETAIL_LAYER,
        segments: 12,
    });
    addDisc(surface, sideSurface, badge.position, [0.008, 0.009], {
        finish: WHITE,
        offset: TEXT_LAYER,
        segments: 8,
    });
}

function addLightBar(
    surface: SurfaceBuilder,
    shell: VehicleBodyShell,
    livery: PoliceLivery,
    level: DetailLevel,
): void {
    const { chrome, glossBlack } = VEHICLE_FINISHES;
    const [x, y] = getBarPosition(shell, livery);
    const half: number = BAR_LENGTH / 2;
    const low: number = y - BAR_HEIGHT / 2;
    const high: number = y + BAR_HEIGHT / 2;
    addBox(surface, RED_LENS, [
        [x - half, low, -BAR_HALF_WIDTH],
        [x + half, high, -0.022],
    ]);
    addBox(surface, BLUE_LENS, [
        [x - half, low, 0.022],
        [x + half, high, BAR_HALF_WIDTH],
    ]);
    addBox(surface, level === 0 ? chrome : glossBlack, [
        [x - half, low, -0.022],
        [x + half, high, 0.022],
    ]);
    if (level > 0) return;

    addBox(surface, glossBlack, [
        [x - half - 0.002, low - 0.003, -BAR_HALF_WIDTH - 0.002],
        [x + half + 0.002, low + 0.004, BAR_HALF_WIDTH + 0.002],
    ]);
    for (const side of [-1, 1]) {
        addBox(surface, glossBlack, [
            [x - 0.012, low - 0.014, side * 0.085 - 0.006],
            [x + 0.012, low, side * 0.085 + 0.006],
        ]);
    }
}

/** Returns the lengthwise position and the height of the bar. */
function getBarPosition(
    { length, top }: VehicleBodyShell,
    { barX }: PoliceLivery,
): readonly [x: number, y: number] {
    const x: number = barX * length;
    const [, roof] = top.at(x, 0);

    return [x, roof + BAR_GAP + BAR_HEIGHT / 2];
}

/** Adds the black guard in front of the grille. */
function addPushBumper(
    surface: SurfaceBuilder,
    { length }: VehicleBodyShell,
): void {
    const { plastic } = VEHICLE_FINISHES;
    const front: number = length / 2;
    const back: number = front - 0.016;
    for (const side of [-1, 1]) {
        addBox(surface, plastic, [
            [back, 0.04, side * 0.062 - 0.008],
            [front, 0.128, side * 0.062 + 0.008],
        ]);
    }
    for (const y of [0.062, 0.108]) {
        addBox(surface, plastic, [
            [back + 0.002, y - 0.007, -0.058],
            [front - 0.002, y + 0.007, 0.058],
        ]);
    }
}

/** Adds a box between its lowest and its highest corner. */
function addBox(
    surface: SurfaceBuilder,
    finish: VehicleFinish,
    [low, high]: readonly [low: Vector3Tuple, high: Vector3Tuple],
): void {
    for (const axis of [0, 1, 2]) {
        const first: number = (axis + 1) % 3;
        const second: number = (axis + 2) % 3;
        for (const [value, isHigh] of [
            [high[axis], true],
            [low[axis], false],
        ] as const) {
            const corners = (
                [
                    [low, low],
                    [high, low],
                    [high, high],
                    [low, high],
                ] as const
            ).map(([a, b]): Vector3Tuple => {
                const corner: Vector3Tuple = [0, 0, 0];
                corner[axis] = value;
                corner[first] = a[first];
                corner[second] = b[second];

                return corner;
            });
            surface.addQuad(finish, isHigh ? corners : corners.reverse());
        }
    }
}
