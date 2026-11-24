import { lazy, Suspense, useState, type ReactElement } from 'react';
import { BrandHeader } from '#/components/BrandHeader';
import { LaneOverlayToggle } from '#/components/LaneOverlayToggle';
import { NetworkExportButton } from '#/components/NetworkExportButton';
import { NetworkImportButton } from '#/components/NetworkImportButton';
import { RoadToolbar } from '#/components/RoadToolbar';
import { RouteControls } from '#/components/RouteControls';
import styles from './App.module.css';

const CityScene = lazy(() =>
    import('#/scene/CityScene').then(({ CityScene: scene }) => ({
        default: scene,
    })),
);

/**
 * Renders the application shell with the city scene and its controls.
 */
export default function App(): ReactElement {
    const [isLaneOverlayVisible, setLaneOverlayVisible] = useState(false);

    return (
        <div className={styles.app}>
            <main className={styles.sceneArea} aria-label="Traffitect 3D scene">
                <Suspense
                    fallback={
                        <div className={styles.sceneLoading} role="status">
                            Loading scene…
                        </div>
                    }
                >
                    <CityScene isLaneOverlayVisible={isLaneOverlayVisible} />
                </Suspense>
            </main>
            <BrandHeader />
            <div className={styles.leftControls}>
                <RouteControls />
                <RoadToolbar />
            </div>
            {import.meta.env.DEV ? (
                <>
                    <LaneOverlayToggle
                        isEnabled={isLaneOverlayVisible}
                        onToggle={() =>
                            setLaneOverlayVisible(!isLaneOverlayVisible)
                        }
                    />
                    <NetworkExportButton />
                    <NetworkImportButton />
                </>
            ) : null}
        </div>
    );
}
