import { create } from 'zustand';

/** Describes the only card that shows its model live. */
export interface LivePicture {
    readonly assetId: string;
    /** Receives a copy of every frame of the stage. */
    readonly canvas: HTMLCanvasElement | null;
    /** Turns false when the user stops, before the last picture is ready. */
    readonly isHeld: boolean;
}

interface ThumbnailState {
    /** Rotation of the models around the vertical axis, in radians. */
    readonly angles: ReadonlyMap<string, number>;
    /** Finished pictures by asset id. */
    readonly images: ReadonlyMap<string, string>;
    readonly live: LivePicture | null;
    /** Assets whose cards are visible, in the order of their requests. */
    readonly queue: readonly string[];
    readonly attachCanvas: (canvas: HTMLCanvasElement | null) => void;
    readonly cancel: (assetId: string) => void;
    readonly complete: (assetId: string, image: string) => void;
    /** Ends the rotation. The stage then draws the last picture. */
    readonly release: (assetId: string) => void;
    readonly request: (assetId: string) => void;
    /** Rotates a model and shows it live until `release`. */
    readonly rotate: (assetId: string, angle: number) => void;
}

/**
 * Connects the cards with the stage that draws their pictures.
 *
 * One stage draws one picture after another, so all cards together need a
 * single WebGL context and no frame time after they are finished.
 */
export const useThumbnailStore = create<ThumbnailState>((set, get) => ({
    angles: new Map(),
    images: new Map(),
    live: null,
    queue: [],
    attachCanvas: (canvas) =>
        set(({ live }) => ({ live: live && { ...live, canvas } })),
    cancel: (assetId) => {
        if (!get().queue.includes(assetId)) return;

        set(({ queue }) => ({ queue: queue.filter((id) => id !== assetId) }));
    },
    complete: (assetId, image) =>
        set(({ images, live, queue }) => ({
            images: new Map(images).set(assetId, image),
            live: live?.assetId === assetId && !live.isHeld ? null : live,
            queue: queue.filter((id) => id !== assetId),
        })),
    release: (assetId) => {
        const { live } = get();
        if (live?.assetId !== assetId || !live.isHeld) return;

        set({ live: { ...live, isHeld: false } });
    },
    request: (assetId) => {
        const { images, queue } = get();
        if (images.has(assetId) || queue.includes(assetId)) return;

        set({ queue: [...queue, assetId] });
    },
    rotate: (assetId, angle) =>
        set(({ angles, live, queue }) => {
            const isSame: boolean = live?.assetId === assetId;

            return {
                angles: new Map(angles).set(assetId, angle),
                live:
                    isSame && live?.isHeld
                        ? live
                        : {
                              assetId,
                              canvas: isSame ? (live?.canvas ?? null) : null,
                              isHeld: true,
                          },
                // The previous card still needs its last picture.
                queue:
                    live === null || isSame
                        ? queue
                        : [
                              live.assetId,
                              ...queue.filter((id) => id !== live.assetId),
                          ],
            };
        }),
}));
