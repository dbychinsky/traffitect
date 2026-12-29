import { create } from 'zustand';
import type { Asset } from '#/assetGallery/registry/assetTypes';
import { getFirstLook, type AssetLook } from '#/assetGallery/stage/assetLook';

/** Contains the finished pictures of one look. */
export interface AssetPicture {
    readonly image: string;
    readonly look: AssetLook;
    /** The same picture with dark turn signals. Null without blinking lamps. */
    readonly unlitImage: string | null;
}

/** Describes the only card that shows its model live. */
export interface LivePicture {
    readonly assetId: string;
    /** Receives a copy of every frame of the stage. */
    readonly canvas: HTMLCanvasElement | null;
    /** Tells whether the user is dragging the model. */
    readonly isHeld: boolean;
}

interface ThumbnailState {
    readonly live: LivePicture | null;
    /** Looks of the cards that the user has changed. */
    readonly looks: ReadonlyMap<string, AssetLook>;
    readonly pictures: ReadonlyMap<string, AssetPicture>;
    /** Assets that wait for a picture, in the order of their requests. */
    readonly queue: readonly string[];
    readonly triangleCounts: ReadonlyMap<string, number>;
    readonly attachCanvas: (canvas: HTMLCanvasElement | null) => void;
    readonly cancel: (assetId: string) => void;
    /** Changes a card and shows it live until its new picture is finished. */
    readonly change: (
        assetId: string,
        look: AssetLook,
        isHeld?: boolean,
    ) => void;
    readonly complete: (asset: Asset, picture: AssetPicture) => void;
    readonly countTriangles: (assetId: string, count: number) => void;
    /** Ends a drag. The stage then draws the last picture. */
    readonly release: (assetId: string) => void;
    readonly request: (assetId: string) => void;
}

/**
 * Connects the cards with the stage that draws their pictures.
 *
 * One stage draws one picture after another, so all cards together need a
 * single WebGL context and no frame time after they are finished.
 */
export const useThumbnailStore = create<ThumbnailState>((set, get) => ({
    live: null,
    looks: new Map(),
    pictures: new Map(),
    queue: [],
    triangleCounts: new Map(),
    attachCanvas: (canvas) =>
        set(({ live }) => ({ live: live && { ...live, canvas } })),
    cancel: (assetId) => {
        if (!get().queue.includes(assetId)) return;

        set(({ queue }) => ({ queue: queue.filter((id) => id !== assetId) }));
    },
    change: (assetId, look, isHeld = false) =>
        set(({ live, looks }) => ({
            live: {
                assetId,
                canvas: live?.assetId === assetId ? live.canvas : null,
                isHeld,
            },
            looks: new Map(looks).set(assetId, look),
        })),
    complete: (asset, picture) =>
        set((state) => {
            const { live, pictures, queue } = state;
            // The user can change a card while its picture is being stored.
            const isCurrent: boolean = getLook(state, asset) === picture.look;

            return {
                live:
                    isCurrent && live?.assetId === asset.id && !live.isHeld
                        ? null
                        : live,
                pictures: new Map(pictures).set(asset.id, picture),
                queue: isCurrent
                    ? queue.filter((id) => id !== asset.id)
                    : queue,
            };
        }),
    countTriangles: (assetId, count) =>
        set(({ triangleCounts }) => ({
            triangleCounts: new Map(triangleCounts).set(assetId, count),
        })),
    release: (assetId) => {
        const { live } = get();
        if (live?.assetId !== assetId || !live.isHeld) return;

        set({ live: { ...live, isHeld: false } });
    },
    request: (assetId) => {
        const { queue } = get();
        if (!queue.includes(assetId)) set({ queue: [...queue, assetId] });
    },
}));

/** Returns the asset that the stage draws next. A changed card comes first. */
export function getNextAssetId({
    live,
    queue,
}: Pick<ThumbnailState, 'live' | 'queue'>): string | undefined {
    return live?.assetId ?? queue[0];
}

/**
 * Returns the look of a card.
 *
 * It is the same object until the user changes the card. A picture is therefore
 * outdated exactly when its look is another object.
 */
export function getLook(
    { looks }: Pick<ThumbnailState, 'looks'>,
    asset: Asset,
): AssetLook {
    return looks.get(asset.id) ?? getFirstLook(asset);
}
