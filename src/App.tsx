import { lazy, Suspense, useState, type ReactElement } from 'react';
import { BrandHeader } from '#/components/BrandHeader';
import {
    EditorHud,
    GlobalSettingsPanel,
    HudRightColumn,
    TrafficWindow,
} from '#/components/Hud';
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
            <div className={styles.hud}>
                <BrandHeader isCompact />
                <EditorHud />
                <HudRightColumn>
                    <GlobalSettingsPanel
                        isDiagnosticsAvailable={import.meta.env.DEV}
                        isLaneOverlayVisible={isLaneOverlayVisible}
                        onToggleLaneOverlay={() =>
                            setLaneOverlayVisible(!isLaneOverlayVisible)
                        }
                    />
                    <TrafficWindow />
                </HudRightColumn>
            </div>
        </div>
    );
}
