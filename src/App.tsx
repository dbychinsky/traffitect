import { lazy, Suspense, useState, type ReactElement } from 'react';
import { BrandHeader } from '#/components/BrandHeader';
import {
    EditorHud,
    GlobalSettingsPanel,
    HudRightColumn,
    MobileHud,
    TrafficWindow,
    TrafficDemandPanel,
} from '#/components/Hud';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import { GameModePanel } from '#/components/Hud/GameModePanel';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import styles from './App.module.css';

const CityScene = lazy(() =>
    import('#/scene/CityScene').then(({ CityScene: scene }) => ({
        default: scene,
    })),
);
const DevAsymmetricGeometryFixturePage = import.meta.env.DEV
    ? lazy(() => import('#/scene/dev/AsymmetricGeometryFixturePage'))
    : null;
const DEV_ASYMMETRIC_GEOMETRY_PATH: string = '/dev/asymmetric-geometry';
const DevLaneChangeFixturePage = import.meta.env.DEV
    ? lazy(() => import('#/scene/dev/LaneChangeFixturePage'))
    : null;

/**
 * Renders the application shell with the city scene and its controls.
 */
export default function App(): ReactElement {
    const [isLaneOverlayVisible, setLaneOverlayVisible] = useState(false);
    const isTrafficLocationsVisible = useGameModeStore(
        (state) => state.isTrafficLocationsVisible,
    );
    const toggleTrafficLocations = useGameModeStore(
        (state) => state.toggleTrafficLocations,
    );
    const interfaceLayout = useInterfaceLayout();

    if (
        import.meta.env.DEV &&
        window.location.pathname === '/dev/lane-change' &&
        DevLaneChangeFixturePage !== null
    ) {
        return (
            <Suspense
                fallback={
                    <div className={styles.sceneLoading} role="status">
                        Loading lane change fixture…
                    </div>
                }
            >
                <DevLaneChangeFixturePage />
            </Suspense>
        );
    }

    if (
        import.meta.env.DEV &&
        window.location.pathname === DEV_ASYMMETRIC_GEOMETRY_PATH &&
        DevAsymmetricGeometryFixturePage !== null
    ) {
        return (
            <Suspense
                fallback={
                    <div className={styles.sceneLoading} role="status">
                        Loading geometry fixtures…
                    </div>
                }
            >
                <DevAsymmetricGeometryFixturePage />
            </Suspense>
        );
    }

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
                    <CityScene
                        isLaneOverlayVisible={isLaneOverlayVisible}
                        isTrafficLocationsVisible={isTrafficLocationsVisible}
                    />
                </Suspense>
            </main>
            <div className={styles.hud}>
                <GameModePanel
                    isTrafficLocationsVisible={isTrafficLocationsVisible}
                    onToggleTrafficLocations={toggleTrafficLocations}
                />
                {interfaceLayout === 'mobile' ? (
                    <>
                        <MobileHud />
                        <TrafficDemandPanel />
                    </>
                ) : (
                    <>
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
                            <TrafficDemandPanel />
                        </HudRightColumn>
                    </>
                )}
            </div>
        </div>
    );
}
