import { useEffect, useRef, type ReactElement } from 'react';
import type { Asset } from '#/assetGallery/registry/assetTypes';
import { getAssetCategory } from '#/assetGallery/registry/assetRegistry';
import { useCardRotation } from '#/assetGallery/components/useCardRotation';
import { useThumbnailStore } from '#/assetGallery/stage/thumbnailStore';
import styles from '#/assetGallery/components/AssetGallery.module.css';

/** Distance below the screen at which a card already needs its picture. */
const PRELOAD_MARGIN: string = '200px';

interface AssetCardProps {
    readonly asset: Asset;
    readonly onOpen: (asset: Asset) => void;
}

/** Shows a picture of one model, rotates it, and opens it in the viewer. */
export function AssetCard({ asset, onOpen }: AssetCardProps): ReactElement {
    const card = useRef<HTMLButtonElement>(null);
    const image: string | undefined = useThumbnailStore((state) =>
        state.images.get(asset.id),
    );
    const isLive: boolean = useThumbnailStore(
        (state) => state.live?.assetId === asset.id,
    );
    const attachCanvas = useThumbnailStore((state) => state.attachCanvas);
    const { cardHandlers, pictureHandlers } = useCardRotation(asset.id, () =>
        onOpen(asset),
    );
    const isMissing: boolean = image === undefined;

    useEffect(() => {
        if (!isMissing || card.current === null) return;

        const { cancel, request } = useThumbnailStore.getState();
        const observer: IntersectionObserver = new IntersectionObserver(
            ([entry]) =>
                entry.isIntersecting ? request(asset.id) : cancel(asset.id),
            { rootMargin: PRELOAD_MARGIN },
        );
        observer.observe(card.current);

        return () => {
            observer.disconnect();
            cancel(asset.id);
        };
    }, [asset.id, isMissing]);

    return (
        <button
            ref={card}
            aria-keyshortcuts="ArrowLeft ArrowRight"
            className={styles.card}
            data-asset-id={asset.id}
            type="button"
            {...cardHandlers}
        >
            <span className={styles.picture} {...pictureHandlers}>
                {isMissing ? null : (
                    <img alt="" decoding="sync" draggable={false} src={image} />
                )}
                {isLive ? <canvas ref={attachCanvas} /> : null}
            </span>
            <span className={styles.cardName}>{asset.name}</span>
            <span className={styles.cardCategory}>
                {getSubcategoryLabel(asset)}
            </span>
        </button>
    );
}

function getSubcategoryLabel({ subcategory }: Asset): string {
    const { label, subcategories } = getAssetCategory(subcategory);

    return subcategories.find(({ id }) => id === subcategory)?.label ?? label;
}
