import type { ReactElement } from 'react';
import { BrandHeader } from '#/components/BrandHeader';
import { RoadToolbar } from '#/components/RoadToolbar';
import { RoadGeometryExperiment } from '#/experiments/road-geometry';
import { CityScene } from '#/scene/CityScene';
import { VariableCornerPreviewStatus } from '#/scene/roads/VariableCornerPreviewStatus';
import styles from './App.module.css';

export default function App(): ReactElement {
    const searchParams: URLSearchParams = new URLSearchParams(
        window.location.search,
    );

    if (searchParams.has('roadGeometryExperiment')) {
        return <RoadGeometryExperiment />;
    }

    const useVariableCorners: boolean =
        searchParams.get('roadCorners') === 'variable';

    return (
        <div className={styles.app}>
            <main className={styles.sceneArea} aria-label="Traffitect 3D scene">
                <CityScene useVariableCorners={useVariableCorners} />
            </main>
            <BrandHeader />
            <RoadToolbar />
            {useVariableCorners ? <VariableCornerPreviewStatus /> : null}
        </div>
    );
}
