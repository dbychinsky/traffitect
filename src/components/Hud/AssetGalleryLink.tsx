import type { ReactElement } from 'react';
import { ASSET_GALLERY_URL } from '#/assetGallery/assetGalleryRoute';
import styles from './AssetGalleryLink.module.css';

/** Opens the catalogue of 3D models in a new tab, so the map stays open. */
export function AssetGalleryLink(): ReactElement {
    return (
        <a
            className={styles.link}
            href={ASSET_GALLERY_URL}
            rel="noopener"
            target="_blank"
        >
            Asset Gallery
        </a>
    );
}
