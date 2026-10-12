import type { ReactElement } from 'react';
import { useViewStore } from '#/state/viewStore';
import styles from './BrandHeader.module.css';

export function BrandHeader(): ReactElement {
    const sceneStatus = useViewStore((state) => state.sceneStatus);
    const statusText: string =
        sceneStatus === 'ready' ? 'Scene ready' : 'Preparing scene';

    return (
        <header className={styles.root}>
            <h1 className={styles.title}>Traffitect</h1>
            <p className={styles.status} role="status">
                {statusText}
            </p>
        </header>
    );
}
