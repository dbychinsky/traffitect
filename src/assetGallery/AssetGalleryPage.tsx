import { useEffect, useState, type ReactElement } from 'react';
import { AssetCard } from '#/assetGallery/components/AssetCard';
import { CardsPerRowSwitch } from '#/assetGallery/components/CardsPerRowSwitch';
import { CategoryNavigation } from '#/assetGallery/components/CategoryNavigation';
import { useCardsPerRow } from '#/assetGallery/components/useCardsPerRow';
import {
    findAssets,
    type AssetFilter,
} from '#/assetGallery/registry/assetRegistry';
import type { Asset } from '#/assetGallery/registry/assetTypes';
import { AssetStage } from '#/assetGallery/stage/AssetStage';
import styles from '#/assetGallery/components/AssetGallery.module.css';

/** Shows every 3D model of the game, without a map and without a simulation. */
export default function AssetGalleryPage(): ReactElement {
    const [filter, setFilter] = useState<AssetFilter>('all');
    const [search, setSearch] = useState<string>('');
    const [cardsPerRow, chooseCardsPerRow] = useCardsPerRow();
    const assets: readonly Asset[] = findAssets(filter, search);

    useEffect(() => {
        document.title = 'Asset Gallery · Traffitect';
    }, []);

    return (
        <div className={styles.page}>
            <header className={styles.header}>
                <h1>Asset Gallery</h1>
                <input
                    aria-label="Search assets by name"
                    className={styles.search}
                    placeholder="Search by name"
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.currentTarget.value)}
                />
                <p className={styles.total} role="status">
                    {assets.length === 1
                        ? '1 asset'
                        : `${assets.length} assets`}
                </p>
                <CardsPerRowSwitch
                    cardsPerRow={cardsPerRow}
                    onChoose={chooseCardsPerRow}
                />
            </header>
            <div className={styles.body}>
                <CategoryNavigation filter={filter} onSelect={setFilter} />
                <main className={styles.content}>
                    {assets.length === 0 ? (
                        <div className={styles.empty}>
                            <p>No asset matches this search.</p>
                            <button
                                className={styles.option}
                                type="button"
                                onClick={() => {
                                    setFilter('all');
                                    setSearch('');
                                }}
                            >
                                Show all assets
                            </button>
                        </div>
                    ) : (
                        <>
                            <p className={styles.hint}>
                                Drag a picture to rotate the model.
                            </p>
                            <div
                                className={styles.grid}
                                data-columns={cardsPerRow}
                            >
                                {assets.map((asset) => (
                                    <AssetCard key={asset.id} asset={asset} />
                                ))}
                            </div>
                        </>
                    )}
                </main>
            </div>
            <div className={styles.stage} inert>
                <AssetStage />
            </div>
        </div>
    );
}
