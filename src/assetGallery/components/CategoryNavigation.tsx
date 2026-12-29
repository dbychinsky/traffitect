import type { ReactElement } from 'react';
import {
    findAssets,
    type AssetFilter,
} from '#/assetGallery/registry/assetRegistry';
import { ASSET_CATEGORIES } from '#/assetGallery/registry/assetTypes';
import styles from '#/assetGallery/components/AssetGallery.module.css';

interface CategoryNavigationProps {
    readonly filter: AssetFilter;
    readonly onSelect: (filter: AssetFilter) => void;
}

/** Lists the categories and their parts with the number of models. */
export function CategoryNavigation({
    filter,
    onSelect,
}: CategoryNavigationProps): ReactElement {
    const renderItem = (
        id: AssetFilter,
        label: string,
        className: string,
    ): ReactElement => (
        <button
            aria-current={filter === id ? 'true' : undefined}
            className={className}
            type="button"
            onClick={() => onSelect(id)}
        >
            <span>{label}</span>
            <span className={styles.count}>{findAssets(id).length}</span>
        </button>
    );

    return (
        <nav aria-label="Asset categories" className={styles.navigation}>
            <ul>
                <li>{renderItem('all', 'All assets', styles.category)}</li>
                {ASSET_CATEGORIES.map(({ id, label, subcategories }) => (
                    <li key={id}>
                        {renderItem(id, label, styles.category)}
                        {subcategories.length > 1 ? (
                            <ul>
                                {subcategories.map((subcategory) => (
                                    <li key={subcategory.id}>
                                        {renderItem(
                                            subcategory.id,
                                            subcategory.label,
                                            styles.subcategory,
                                        )}
                                    </li>
                                ))}
                            </ul>
                        ) : null}
                    </li>
                ))}
            </ul>
        </nav>
    );
}
