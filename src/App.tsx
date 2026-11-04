import type { ReactElement } from 'react';
import { BrandHeader } from '#/components/BrandHeader';
import { RoadToolbar } from '#/components/RoadToolbar';
import { CityScene } from '#/scene/CityScene';
import styles from './App.module.css';

export default function App(): ReactElement {
    return (
        <div className={styles.app}>
            <main className={styles.sceneArea} aria-label="Traffitect 3D scene">
                <CityScene />
            </main>
            <BrandHeader />
            <RoadToolbar />
        </div>
    );
}
