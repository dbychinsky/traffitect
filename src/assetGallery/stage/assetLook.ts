import { MathUtils, Object3D, Vector3 } from 'three';
import type { Asset } from '#/assetGallery/registry/assetTypes';
import type { AssetPreviewOptions } from '#/assetGallery/stage/assetPreviewOptions';
import { VEHICLE_LAMPS_OFF } from '#/scene/vehicles/models/vehicleSignalLamps';

const DEFAULT_VIEW: readonly [number, number, number] = [1, 0.75, 1];
/** Angles above the ground, in radians. The camera never looks straight down. */
const ELEVATION_LIMITS = { maximum: 1.4, minimum: 0.05 } as const;
/** Shares of the distance at which the whole model just fits. */
const ZOOM_LIMITS = { maximum: 2.2, minimum: 0.3 } as const;

/** Describes everything that a user can change on one card. */
export interface AssetLook {
    /** Rotation of the model around the vertical axis, in radians. */
    readonly angle: number;
    /** Angle of the camera above the ground, in radians. */
    readonly elevation: number;
    readonly isWireframe: boolean;
    readonly options: AssetPreviewOptions;
    /** Camera distance. At one, the whole model just fits. */
    readonly zoom: number;
}

const firstLooks: WeakMap<Asset, AssetLook> = new WeakMap();

/** Returns the first look of a card, always as the same object. */
export function getFirstLook(asset: Asset): AssetLook {
    let look: AssetLook | undefined = firstLooks.get(asset);
    if (look === undefined) {
        look = {
            angle: 0,
            elevation: Math.asin(getFirstDirection(asset).y),
            isWireframe: false,
            options: {
                lamps: VEHICLE_LAMPS_OFF,
                level: 0,
                paintIndex: asset.defaultPaintIndex ?? 0,
                variant: 0,
            },
            zoom: 1,
        };
        firstLooks.set(asset, look);
    }

    return look;
}

/** Moves the camera of a card inside its limits. */
export function moveLook(
    look: AssetLook,
    {
        angle = look.angle,
        elevation = look.elevation,
        zoom = look.zoom,
    }: Partial<Pick<AssetLook, 'angle' | 'elevation' | 'zoom'>>,
): AssetLook {
    return {
        ...look,
        angle,
        elevation: MathUtils.clamp(
            elevation,
            ELEVATION_LIMITS.minimum,
            ELEVATION_LIMITS.maximum,
        ),
        zoom: MathUtils.clamp(zoom, ZOOM_LIMITS.minimum, ZOOM_LIMITS.maximum),
    };
}

/** Returns whether two looks differ at most in their camera. */
export function hasSameModel(first: AssetLook, second: AssetLook): boolean {
    return (
        first.isWireframe === second.isWireframe &&
        first.options === second.options
    );
}

/**
 * Returns the direction from the model to the camera. The camera moves against
 * the angle, so the model follows the pointer.
 */
export function getCameraDirection(
    asset: Asset,
    { angle, elevation }: AssetLook,
): Vector3 {
    const direction: Vector3 = getFirstDirection(asset).setY(0).normalize();

    return direction
        .multiplyScalar(Math.cos(elevation))
        .setY(Math.sin(elevation))
        .applyAxisAngle(Object3D.DEFAULT_UP, -angle);
}

/** Returns whether a look contains lamps that blink in traffic. */
export function isBlinking({
    options: {
        lamps: { beaconLeft, headlightFlash, left, right },
    },
}: AssetLook): boolean {
    return beaconLeft || headlightFlash || left || right;
}

function getFirstDirection({ viewDirection = DEFAULT_VIEW }: Asset): Vector3 {
    return new Vector3(...viewDirection).normalize();
}
