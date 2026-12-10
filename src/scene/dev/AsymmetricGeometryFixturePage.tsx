import { Canvas } from '@react-three/fiber';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { MapCameraControls } from '#/scene/camera/MapCameraControls';
import {
    CAMERA_FAR_CLIP,
    CAMERA_FIELD_OF_VIEW,
} from '#/scene/camera/cameraConstants';
import { AsymmetricGeometryFixtureMeshes } from '#/scene/dev/AsymmetricGeometryFixtureMeshes';
import { AsymmetricGeometryFixtureTraffic } from '#/scene/dev/AsymmetricGeometryFixtureTraffic';
import { AsymmetricSignalFixture } from '#/scene/dev/AsymmetricSignalFixture';
import { LANE_MOVEMENT_COLORS } from '#/scene/dev/laneMovementColors';
import { createAsymmetricGeometryFixtures } from '#/roads/asymmetricGeometryFixtures';
import { sceneColors } from '#/shared/theme/colors';
import { createAsymmetricFixtureTraffic } from '#/traffic/vehicles/asymmetricFixtureTraffic';
import type { RoutePlanTrafficStatus } from '#/traffic/vehicles/routePlanTrafficSession';
import styles from './AsymmetricGeometryFixturePage.module.css';

const FIXTURE_CAMERA_POSITION: readonly [number, number, number] = [0, 62, 34];
const FIXTURE_GROUND_SIZE: number = 600;
const TRAFFIC_COUNT_REFRESH_MILLISECONDS: number = 250;
const MOVEMENT_LEGEND: readonly {
    readonly label: string;
    readonly color: string;
}[] = [
    { label: 'Straight', color: LANE_MOVEMENT_COLORS.straight },
    { label: 'Left', color: LANE_MOVEMENT_COLORS.left },
    { label: 'Right', color: LANE_MOVEMENT_COLORS.right },
];

/**
 * Renders the development-only asymmetric geometry inspection scene.
 */
export default function AsymmetricGeometryFixturePage(): ReactElement {
    const fixtures = useMemo(() => createAsymmetricGeometryFixtures(), []);
    const [showConnections, setShowConnections] = useState<boolean>(true);
    const { session, routePlan } = useMemo(
        () => createAsymmetricFixtureTraffic(fixtures),
        [fixtures],
    );
    const [trafficStatus, setTrafficStatus] =
        useState<RoutePlanTrafficStatus>('idle');
    const [activeVehicleCount, setActiveVehicleCount] = useState<number>(0);
    const [completedVehicleCount, setCompletedVehicleCount] =
        useState<number>(0);
    const syncTrafficState = (): void => {
        setTrafficStatus(session.getStatus());
        setActiveVehicleCount(session.getActiveVehicleCount());
        setCompletedVehicleCount(session.getCompletedVehicleCount());
    };

    useEffect(() => {
        const interval: number = window.setInterval(() => {
            setActiveVehicleCount(session.getActiveVehicleCount());
            setCompletedVehicleCount(session.getCompletedVehicleCount());
        }, TRAFFIC_COUNT_REFRESH_MILLISECONDS);

        return () => window.clearInterval(interval);
    }, [session]);

    return (
        <main className={styles.page} aria-label="Asymmetric geometry fixtures">
            <Canvas
                className={styles.canvas}
                camera={{
                    far: CAMERA_FAR_CLIP,
                    fov: CAMERA_FIELD_OF_VIEW,
                    near: 0.1,
                    position: FIXTURE_CAMERA_POSITION,
                }}
            >
                <color attach="background" args={[sceneColors.background]} />
                <ambientLight intensity={0.7} />
                <directionalLight intensity={1.4} position={[8, 18, 10]} />
                <mesh position={[0, -0.08, 0]} rotation-x={-Math.PI / 2}>
                    <planeGeometry
                        args={[FIXTURE_GROUND_SIZE, FIXTURE_GROUND_SIZE]}
                    />
                    <meshBasicMaterial color={sceneColors.ground} />
                </mesh>
                <AsymmetricGeometryFixtureMeshes
                    fixtures={fixtures}
                    showConnections={showConnections}
                />
                {fixtures
                    .filter((fixture) => fixture.id === 'asymmetric-t-junction')
                    .map((fixture) => (
                        <AsymmetricSignalFixture
                            key={fixture.id}
                            fixture={fixture}
                        />
                    ))}
                <AsymmetricGeometryFixtureTraffic session={session} />
                <MapCameraControls />
            </Canvas>
            <header className={styles.panel}>
                <h1 className={styles.heading}>
                    Asymmetric road geometry fixtures
                </h1>
                <p className={styles.description}>
                    Development-only inspection. Drag with the right mouse
                    button to pan, the middle button to rotate, and use the
                    wheel to zoom. Cyan reference paths and white centerlines of
                    the generated physical lanes are diagnostic overlays, not
                    road markings.
                </p>
                <label className={styles.toggle}>
                    <input
                        checked={showConnections}
                        onChange={(event) =>
                            setShowConnections(event.target.checked)
                        }
                        type="checkbox"
                    />
                    Show junction lane connections
                </label>
                <h2 className={styles.legendHeading}>Traffic</h2>
                <div className={styles.trafficControls}>
                    {trafficStatus === 'idle' ? (
                        <button
                            className={styles.trafficButton}
                            onClick={() => {
                                session.start();
                                syncTrafficState();
                            }}
                            type="button"
                        >
                            Start traffic
                        </button>
                    ) : null}
                    {trafficStatus === 'running' ? (
                        <button
                            className={styles.trafficButton}
                            onClick={() => {
                                session.pause();
                                syncTrafficState();
                            }}
                            type="button"
                        >
                            Pause
                        </button>
                    ) : null}
                    {trafficStatus === 'paused' ? (
                        <button
                            className={styles.trafficButton}
                            onClick={() => {
                                session.resume();
                                syncTrafficState();
                            }}
                            type="button"
                        >
                            Resume
                        </button>
                    ) : null}
                    <button
                        className={styles.trafficButton}
                        onClick={() => {
                            session.reset();
                            syncTrafficState();
                        }}
                        type="button"
                    >
                        Reset traffic
                    </button>
                </div>
                <p className={styles.trafficCounts} role="status">
                    <span>Active vehicles: {activeVehicleCount}</span>
                    <span>Completed vehicles: {completedVehicleCount}</span>
                    <span>Routes in plan: {routePlan.length}</span>
                </p>
                <ul
                    aria-label="Lane connection movement colours"
                    className={styles.movementLegend}
                >
                    {MOVEMENT_LEGEND.map((item) => (
                        <li className={styles.movementItem} key={item.label}>
                            <span
                                aria-hidden="true"
                                className={styles.movementSwatch}
                                style={{ background: item.color }}
                            />
                            {item.label}
                        </li>
                    ))}
                </ul>
                <h2 className={styles.legendHeading}>Fixture index</h2>
                <ul className={styles.fixtureList}>
                    {fixtures.map((fixture) => (
                        <li className={styles.fixtureItem} key={fixture.id}>
                            <span>{fixture.title}</span>
                            <span className={styles.fixtureTreatment}>
                                {fixture.roadsideTreatment}
                            </span>
                        </li>
                    ))}
                </ul>
                <a className={styles.exitLink} href="/">
                    Return to the game
                </a>
            </header>
        </main>
    );
}
