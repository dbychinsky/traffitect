import type { ReactElement } from 'react';
import { useEffect } from 'react';
import { BrandHeader } from '#/components/BrandHeader';
import { RoadToolPanel } from '#/components/RoadToolPanel';
import { CityScene } from '#/scene/CityScene';
import { installRoadEditorTestBridge } from '#/state/roadEditorDebug';
import styles from './App.module.css';

export default function App(): ReactElement {
    useEffect(() => {
        if (!import.meta.env.DEV) {
            return undefined;
        }
        return installRoadEditorTestBridge();
    }, []);

    return (
        <div className={styles.app}>
            <main className={styles.sceneArea} aria-label="Traffitect 3D scene">
                <CityScene />
            </main>
            <BrandHeader />
            <RoadToolPanel />
        </div>
    );
}
