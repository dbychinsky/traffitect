import {
    useEffect,
    useId,
    useRef,
    useState,
    type KeyboardEvent,
    type ReactElement,
} from 'react';
import { AssetCard } from '#/assetGallery/components/AssetCard';
import { AssetControls } from '#/assetGallery/components/AssetControls';
import { CategoryNavigation } from '#/assetGallery/components/CategoryNavigation';
import {
    findAssets,
    type AssetFilter,
} from '#/assetGallery/registry/assetRegistry';
import type { Asset } from '#/assetGallery/registry/assetTypes';
import {
    AssetStage,
    type AssetCamera,
    type AssetView,
} from '#/assetGallery/stage/AssetStage';
import { getDefaultPreviewOptions } from '#/assetGallery/stage/assetPreviewOptions';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import styles from '#/assetGallery/components/AssetGallery.module.css';

/** Shows every 3D model of the game, without a map and without a simulation. */
export default function AssetGalleryPage(): ReactElement {
    const [filter, setFilter] = useState<AssetFilter>('all');
    const [search, setSearch] = useState<string>('');
    const [view, setView] = useState<AssetView | null>(null);
    const [triangleCount, setTriangleCount] = useState<number | null>(null);
    const camera = useRef<AssetCamera | null>(null);
    const viewer = useRef<HTMLDivElement>(null);
    const grid = useRef<HTMLDivElement>(null);
    const titleId: string = useId();
    const assets: readonly Asset[] = findAssets(filter, search);
    const isOpen: boolean = view !== null;

    useEffect(() => {
        document.title = 'Asset Gallery · Traffitect';
    }, []);
    useEffect(() => {
        if (isOpen) viewer.current?.focus();
    }, [isOpen]);

    function openAsset(asset: Asset): void {
        setTriangleCount(null);
        setView({
            asset,
            isWireframe: false,
            options: getDefaultPreviewOptions(asset),
        });
    }

    function changeView(next: AssetView): void {
        if (next.options !== view?.options) setTriangleCount(null);
        setView(next);
    }

    function closeViewer(): void {
        const assetId: string | undefined = view?.asset.id;
        setView(null);
        // The page is inert until React has closed the viewer.
        requestAnimationFrame(() =>
            grid.current
                ?.querySelector<HTMLElement>(`[data-asset-id="${assetId}"]`)
                ?.focus(),
        );
    }

    function closeWithEscape(event: KeyboardEvent<HTMLElement>): void {
        if (event.key === 'Escape' && isOpen) closeViewer();
    }

    return (
        <div className={styles.page}>
            <header className={styles.header} inert={isOpen}>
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
            </header>
            <div className={styles.body} inert={isOpen}>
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
                                Drag a picture to rotate the model. Select it
                                for details.
                            </p>
                            <div ref={grid} className={styles.grid}>
                                {assets.map((asset) => (
                                    <AssetCard
                                        key={asset.id}
                                        asset={asset}
                                        onOpen={openAsset}
                                    />
                                ))}
                            </div>
                        </>
                    )}
                </main>
            </div>
            {/* The stage stays mounted, so the page has one WebGL context. */}
            <div
                ref={viewer}
                aria-labelledby={isOpen ? titleId : undefined}
                aria-modal={isOpen ? true : undefined}
                className={isOpen ? styles.viewer : styles.hiddenStage}
                inert={!isOpen}
                role={isOpen ? 'dialog' : undefined}
                tabIndex={-1}
                onKeyDown={closeWithEscape}
            >
                {view === null ? null : (
                    <div className={styles.viewerHeader}>
                        <h2 id={titleId}>{view.asset.name}</h2>
                        <HudIconButton
                            ariaLabel="Close viewer"
                            icon="close"
                            onClick={closeViewer}
                        />
                    </div>
                )}
                <div key="stage" className={styles.stage}>
                    <AssetStage
                        cameraRef={camera}
                        view={view}
                        onTriangleCount={setTriangleCount}
                    />
                </div>
                {view === null ? null : (
                    <AssetControls
                        cameraRef={camera}
                        triangleCount={triangleCount}
                        view={view}
                        onChange={changeView}
                    />
                )}
            </div>
        </div>
    );
}
