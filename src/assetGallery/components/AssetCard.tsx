import { memo, useEffect, useId, useRef, type ReactElement } from 'react';
import { AssetControls } from '#/assetGallery/components/AssetControls';
import { useCardRotation } from '#/assetGallery/components/useCardRotation';
import { getAssetCategory } from '#/assetGallery/registry/assetRegistry';
import type { Asset } from '#/assetGallery/registry/assetTypes';
import {
    getLook,
    useThumbnailStore,
    type AssetPicture,
} from '#/assetGallery/stage/thumbnailStore';
import styles from '#/assetGallery/components/AssetGallery.module.css';

/** Distance below the screen at which a card already needs its picture. */
const PRELOAD_MARGIN: string = '200px';

interface AssetCardProps {
    readonly asset: Asset;
}

/** Shows one model that can be rotated in place, together with its controls. */
export const AssetCard = memo(function AssetCard({
    asset,
}: AssetCardProps): ReactElement {
    const { id, name } = asset;
    const nameId: string = useId();
    const frame = useRef<HTMLDivElement>(null);
    const picture: AssetPicture | undefined = useThumbnailStore((state) =>
        state.pictures.get(id),
    );
    const isCurrent: boolean = useThumbnailStore(
        (state) => state.pictures.get(id)?.look === getLook(state, asset),
    );
    const isLive: boolean = useThumbnailStore(
        (state) => state.live?.assetId === id,
    );
    const triangleCount: number | undefined = useThumbnailStore((state) =>
        state.triangleCounts.get(id),
    );
    const attachCanvas = useThumbnailStore((state) => state.attachCanvas);
    const rotation = useCardRotation(asset);

    useEffect(() => {
        if (isCurrent || isLive || frame.current === null) return;

        const { cancel, request } = useThumbnailStore.getState();
        const observer: IntersectionObserver = new IntersectionObserver(
            ([entry]) => (entry.isIntersecting ? request(id) : cancel(id)),
            { rootMargin: PRELOAD_MARGIN },
        );
        observer.observe(frame.current);

        return () => {
            observer.disconnect();
            cancel(id);
        };
    }, [id, isCurrent, isLive]);

    return (
        <article aria-labelledby={nameId} className={styles.card}>
            <div ref={frame} className={styles.picture} {...rotation}>
                {picture === undefined ? null : (
                    <img
                        alt=""
                        decoding="sync"
                        draggable={false}
                        src={picture.image}
                    />
                )}
                {picture === undefined || picture.unlitImage === null ? null : (
                    <img
                        ref={synchronizeBlinking}
                        alt=""
                        className={styles.unlit}
                        decoding="sync"
                        draggable={false}
                        src={picture.unlitImage}
                    />
                )}
                {isLive ? <canvas ref={attachCanvas} /> : null}
            </div>
            <header className={styles.cardHeader}>
                <h2 id={nameId}>{name}</h2>
                <p>{getSubcategoryLabel(asset)}</p>
                <p className={styles.triangles}>
                    {triangleCount === undefined
                        ? 'Loading…'
                        : `${triangleCount.toLocaleString('en-US')} triangles`}
                </p>
            </header>
            <AssetControls asset={asset} />
        </article>
    );
});

/** Lets the lamps of all cards blink together. */
function synchronizeBlinking(image: HTMLImageElement | null): void {
    if (image === null || !('getAnimations' in image)) return;

    for (const animation of image.getAnimations()) animation.startTime = 0;
}

function getSubcategoryLabel({ subcategory }: Asset): string {
    const { label, subcategories } = getAssetCategory(subcategory);

    return subcategories.find(({ id }) => id === subcategory)?.label ?? label;
}
