import { Canvas } from '@react-three/fiber';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import {
    CAMERA_FAR_CLIP,
    CAMERA_FIELD_OF_VIEW,
} from '#/scene/camera/cameraConstants';
import { LaneChangeFixtureScene } from '#/scene/dev/LaneChangeFixtureScene';
import {
    createLaneChangeFixture,
    FIXTURE_MANEUVER_DISTANCE,
    FIXTURE_VEHICLE_ID,
    resetLaneChangeFixture,
    type LaneChangeFixture,
} from '#/scene/dev/laneChangeFixture';
import type { LaneChangeDirection } from '#/traffic/lanes/laneAdjacency';
import type { RoadPoint } from '#/roads/model';
import { distanceToPathPoint } from '#/roads/markings/roadMarkingResolution';
import {
    createVehiclePathMetrics,
    sampleVehiclePath,
} from '#/traffic/vehicles/vehiclePath';
import styles from './AsymmetricGeometryFixturePage.module.css';

/** Provides controls for the development-only physical lane-change fixture. */
export default function LaneChangeFixturePage(): ReactElement {
    const [curved, setCurved] = useState(false);
    return (
        <main className={styles.page} aria-label="Lane change visual fixture">
            <LaneChangeScenario
                key={curved ? 'curved' : 'straight'}
                curved={curved}
                onScenarioChange={setCurved}
            />
        </main>
    );
}

interface LaneChangeScenarioProps {
    readonly curved: boolean;
    readonly onScenarioChange: (curved: boolean) => void;
}

function LaneChangeScenario({
    curved,
    onScenarioChange,
}: LaneChangeScenarioProps): ReactElement {
    const fixture: LaneChangeFixture = useMemo(
        () => createLaneChangeFixture(curved),
        [curved],
    );
    const [snapshot, setSnapshot] = useState(() => readSnapshot(fixture));
    const [paused, setPaused] = useState(false);
    const [showTrajectory, setShowTrajectory] = useState(false);
    const [trajectory, setTrajectory] = useState<readonly RoadPoint[]>([]);
    const [rejection, setRejection] = useState('None');
    const sync = (): void => setSnapshot(readSnapshot(fixture));

    useEffect(() => {
        const interval = window.setInterval(
            () => setSnapshot(readSnapshot(fixture)),
            100,
        );
        return () => window.clearInterval(interval);
    }, [fixture]);

    const request = (direction: LaneChangeDirection): void => {
        const result = fixture.simulation.requestLaneChange(
            FIXTURE_VEHICLE_ID,
            direction,
            FIXTURE_MANEUVER_DISTANCE,
        );
        setRejection(result.success ? 'None' : result.reason);
        if (result.success) {
            setTrajectory(
                fixture.simulation.getLaneChange(FIXTURE_VEHICLE_ID)?.metrics
                    .points ?? [],
            );
        }
        sync();
    };

    return (
        <>
            <Canvas
                className={styles.canvas}
                camera={{
                    far: CAMERA_FAR_CLIP,
                    fov: CAMERA_FIELD_OF_VIEW,
                    near: 0.1,
                    position: [0, 10, 7],
                }}
            >
                <LaneChangeFixtureScene
                    fixture={fixture}
                    trajectory={showTrajectory ? trajectory : []}
                />
            </Canvas>
            <header className={styles.panel}>
                <h1 className={styles.heading}>
                    Lane change visual acceptance
                </h1>
                <p className={styles.description}>
                    Development only. White lines show lane centerlines. Pan
                    with right mouse, rotate with middle mouse, and zoom with
                    the wheel.
                </p>
                <label className={styles.toggle}>
                    Scenario
                    <select
                        aria-label="Scenario"
                        value={curved ? 'curved' : 'straight'}
                        onChange={(event) =>
                            onScenarioChange(event.target.value === 'curved')
                        }
                    >
                        <option value="straight">
                            Straight four-lane road
                        </option>
                        <option value="curved">Curved four-lane road</option>
                    </select>
                </label>
                <h2 className={styles.legendHeading}>Controls</h2>
                <div className={styles.trafficControls}>
                    <button
                        className={styles.trafficButton}
                        onClick={() => request('left')}
                        type="button"
                    >
                        Change lane left
                    </button>
                    <button
                        className={styles.trafficButton}
                        onClick={() => request('right')}
                        type="button"
                    >
                        Change lane right
                    </button>
                    <button
                        className={styles.trafficButton}
                        onClick={() => {
                            if (paused) fixture.simulation.resume();
                            else fixture.simulation.pause();
                            setPaused(!paused);
                            sync();
                        }}
                        type="button"
                    >
                        {paused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                        className={styles.trafficButton}
                        onClick={() => {
                            resetLaneChangeFixture(fixture);
                            setPaused(false);
                            setTrajectory([]);
                            setRejection('None');
                            sync();
                        }}
                        type="button"
                    >
                        Reset
                    </button>
                </div>
                <label className={styles.toggle}>
                    <input
                        type="checkbox"
                        checked={showTrajectory}
                        onChange={(event) =>
                            setShowTrajectory(event.target.checked)
                        }
                    />
                    Show trajectory
                </label>
                <div
                    className={styles.trafficCounts}
                    aria-label="Vehicle status"
                >
                    <span>
                        Current lane:{' '}
                        <output data-testid="current-lane">
                            {snapshot.lane}
                        </output>
                    </span>
                    <span>
                        Target lane:{' '}
                        <output data-testid="target-lane">
                            {snapshot.target}
                        </output>
                    </span>
                    <span>
                        Speed:{' '}
                        <output data-testid="speed">{snapshot.speed}</output>
                    </span>
                    <span>
                        Progress:{' '}
                        <output data-testid="progress">
                            {snapshot.progress}
                        </output>
                    </span>
                    <span>
                        Position:{' '}
                        <output data-testid="position">
                            {snapshot.position}
                        </output>
                    </span>
                    <span>
                        Heading:{' '}
                        <output data-testid="heading">
                            {snapshot.heading}
                        </output>
                    </span>
                    <span>
                        Lane offset:{' '}
                        <output data-testid="lane-offset">
                            {snapshot.laneOffset}
                        </output>
                    </span>
                    <span>
                        Request rejection:{' '}
                        <output data-testid="rejection">{rejection}</output>
                    </span>
                </div>
                <a className={styles.exitLink} href="/">
                    Return to the game
                </a>
            </header>
        </>
    );
}

function readSnapshot(fixture: LaneChangeFixture) {
    const vehicle = fixture.simulation.getVehicle(FIXTURE_VEHICLE_ID);
    const maneuver = fixture.simulation.getLaneChange(FIXTURE_VEHICLE_ID);
    const lane = fixture.graph.lanes.find(
        (candidate) => candidate.id === vehicle?.path?.id,
    );
    const metrics =
        lane === undefined ? null : createVehiclePathMetrics(lane.centerline);
    const lanePoint =
        metrics === null || vehicle?.position == null
            ? null
            : sampleVehiclePath(
                  metrics,
                  distanceToPathPoint(metrics.points, vehicle.position),
              ).position;
    return {
        lane: vehicle?.path?.id ?? 'None',
        target: maneuver?.targetLaneId ?? 'None',
        speed: (vehicle?.speed ?? 0).toFixed(2),
        progress:
            maneuver === null
                ? 'Idle'
                : `${((100 * maneuver.progress) / maneuver.metrics.length).toFixed(1)}%`,
        position:
            vehicle?.position === null || vehicle?.position === undefined
                ? 'None'
                : `${vehicle.position.x.toFixed(3)}, ${vehicle.position.z.toFixed(3)}`,
        heading: (vehicle?.headingRadians ?? 0).toFixed(3),
        laneOffset:
            lanePoint === null || vehicle?.position == null
                ? 'None'
                : Math.hypot(
                      lanePoint.x - vehicle.position.x,
                      lanePoint.z - vehicle.position.z,
                  ).toFixed(3),
    };
}
