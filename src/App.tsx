import { lazy, Suspense, useEffect, useState, type ReactElement } from 'react';
import {
    EditorHud,
    GlobalSettingsPanel,
    HudRightColumn,
    MobileHud,
    HudLeftColumn,
    ObjectStatisticsPanel,
    ScenarioGoalsPanel,
    TrafficDemandPanel,
    TrafficStatisticsPanel,
    TrafficWindow,
} from '#/components/Hud';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import { watchScenarioGoals } from '#/gameplay/scenarioGoalStore';
import { useLoadingStore } from '#/state/loadingStore';
import { useViewStore } from '#/state/viewStore';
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
    const interfaceLayout = useInterfaceLayout();
    const loadingMessage = useLoadingStore((state) => state.message);
    const sceneStatus = useViewStore((state) => state.sceneStatus);
    useEffect(() => watchScenarioGoals(), []);

    if (
        import.meta.env.DEV &&
        window.location.pathname === '/dev/lane-change' &&
        DevLaneChangeFixturePage !== null
    ) {
        return (
            <Suspense
                fallback={
                    <div className={styles.sceneLoading} role="status">
                        <span className={styles.spinner} aria-hidden="true" />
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
                        <span className={styles.spinner} aria-hidden="true" />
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
                            <span
                                className={styles.spinner}
                                aria-hidden="true"
                            />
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
                {interfaceLayout === 'mobile' ? (
                    <MobileHud />
                ) : (
                    <>
                        <HudLeftColumn>
                            <TrafficStatisticsPanel />
                            <ObjectStatisticsPanel />
                        </HudLeftColumn>
                        <EditorHud />
                        <HudRightColumn>
                            <GlobalSettingsPanel
                                isDiagnosticsAvailable={import.meta.env.DEV}
                                isLaneOverlayVisible={isLaneOverlayVisible}
                                onToggleLaneOverlay={() =>
                                    setLaneOverlayVisible(!isLaneOverlayVisible)
                                }
                            />
                            <ScenarioGoalsPanel />
                            <TrafficWindow />
                            <TrafficDemandPanel />
                        </HudRightColumn>
                    </>
                )}
            </div>
            {loadingMessage !== null || sceneStatus === 'loading' ? (
                <div
                    className={styles.loadingOverlay}
                    role="status"
                    aria-live="polite"
                >
                    <span className={styles.spinner} aria-hidden="true" />
                    {loadingMessage ?? 'Loading scene…'}
                </div>
            ) : null}
        </div>
    );
}
