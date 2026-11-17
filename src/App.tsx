import { useState, type ReactElement } from 'react';
import { BrandHeader } from '#/components/BrandHeader';
import { LaneOverlayToggle } from '#/components/LaneOverlayToggle';
import { RoadToolbar } from '#/components/RoadToolbar';
import { RouteControls } from '#/components/RouteControls';
import { CityScene } from '#/scene/CityScene';
import styles from './App.module.css';

export default function App(): ReactElement {
    const [isLaneOverlayVisible, setLaneOverlayVisible] = useState(false);

    return (
        <div className={styles.app}>
            <main className={styles.sceneArea} aria-label="Traffitect 3D scene">
                <CityScene isLaneOverlayVisible={isLaneOverlayVisible} />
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
                </>
            ) : null}
        </div>
    );
}
