import { Canvas } from '@react-three/fiber';
import { useMemo, type ReactElement } from 'react';
import { MapCameraControls } from '#/scene/camera/MapCameraControls';
import {
    CAMERA_FAR_CLIP,
    CAMERA_FIELD_OF_VIEW,
} from '#/scene/camera/cameraConstants';
import { AsymmetricGeometryFixtureMeshes } from '#/scene/dev/AsymmetricGeometryFixtureMeshes';
import { createAsymmetricGeometryFixtures } from '#/roads/asymmetricGeometryFixtures';
import { sceneColors } from '#/shared/theme/colors';
import styles from './AsymmetricGeometryFixturePage.module.css';

const FIXTURE_CAMERA_POSITION: readonly [number, number, number] = [0, 62, 34];
const FIXTURE_GROUND_SIZE: number = 600;

/**
 * Renders the development-only asymmetric geometry inspection scene.
 */
export default function AsymmetricGeometryFixturePage(): ReactElement {
    const fixtures = useMemo(() => createAsymmetricGeometryFixtures(), []);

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
                <AsymmetricGeometryFixtureMeshes fixtures={fixtures} />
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
