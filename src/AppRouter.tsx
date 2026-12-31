import { lazy, Suspense, type ReactElement } from 'react';
import App from '#/App';
import { isAssetGalleryPath } from '#/assetGallery/assetGalleryRoute';
import styles from './App.module.css';

const AssetGalleryPage = lazy(() => import('#/assetGallery/AssetGalleryPage'));

/** Shows the game or, at its own address, the asset gallery. */
export function AppRouter(): ReactElement {
    if (!isAssetGalleryPath(window.location.pathname)) return <App />;

    return (
        <Suspense
            fallback={
                <div className={styles.sceneLoading} role="status">
                    <span className={styles.spinner} aria-hidden="true" />
                    Loading assets…
                </div>
            }
        >
            <AssetGalleryPage />
        </Suspense>
    );
}
