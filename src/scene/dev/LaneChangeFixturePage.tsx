import { Canvas } from '@react-three/fiber';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import {
    CAMERA_FAR_CLIP,
    CAMERA_FIELD_OF_VIEW,
} from '#/scene/camera/cameraConstants';
import { LaneChangeFixtureScene } from '#/scene/dev/LaneChangeFixtureScene';
import {
    createLaneChangeFixture,
    FIXTURE_VEHICLE_ID,
    canRequestFixtureLaneChange,
    requestFixtureLaneChange,
    resetLaneChangeFixture,
    type LaneChangeFixture,
    type LaneChangeFixtureScenario,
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
    const [scenario, setScenario] =
        useState<LaneChangeFixtureScenario>('straight');
    return (
        <main className={styles.page} aria-label="Lane change visual fixture">
            <LaneChangeScenario
                key={scenario}
                scenario={scenario}
                onScenarioChange={setScenario}
            />
        </main>
    );
}

interface LaneChangeScenarioProps {
    readonly scenario: LaneChangeFixtureScenario;
    readonly onScenarioChange: (scenario: LaneChangeFixtureScenario) => void;
}

function LaneChangeScenario({
    scenario,
    onScenarioChange,
}: LaneChangeScenarioProps): ReactElement {
    const fixture: LaneChangeFixture = useMemo(
        () => createLaneChangeFixture(scenario),
        [scenario],
    );
    const [snapshot, setSnapshot] = useState(() => readSnapshot(fixture));
    const [paused, setPaused] = useState(false);
    const [showTrajectory, setShowTrajectory] = useState(false);
    const [trajectory, setTrajectory] = useState<readonly RoadPoint[]>([]);
    const [rejection, setRejection] = useState('None');
    const sync = (): void => setSnapshot(readSnapshot(fixture));

    useEffect(() => {
        const interval = window.setInterval(() => {
            setSnapshot(readSnapshot(fixture));
            const maneuver =
                fixture.simulation.getLaneChange(FIXTURE_VEHICLE_ID);
            if (maneuver !== null) setTrajectory(maneuver.metrics.points);
        }, 100);
        return () => window.clearInterval(interval);
    }, [fixture]);

    const request = (direction: LaneChangeDirection): void => {
        const result = requestFixtureLaneChange(fixture, direction);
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
                        value={scenario}
                        onChange={(event) =>
                            onScenarioChange(parseScenario(event.target.value))
                        }
                    >
                        <option value="straight">
                            Straight four-lane road
                        </option>
                        <option value="curved">Curved four-lane road</option>
                        <option value="one-way-four-lane">
                            One-way four-lane road
                        </option>
                    </select>
                </label>
                <h2 className={styles.legendHeading}>Controls</h2>
                <div className={styles.trafficControls}>
                    <button
                        className={styles.trafficButton}
                        disabled={
                            snapshot.maneuverActive || !snapshot.canChangeLeft
                        }
                        onClick={() => request('left')}
                        type="button"
                    >
                        Change lane left
                    </button>
                    <button
                        className={styles.trafficButton}
                        disabled={
                            snapshot.maneuverActive || !snapshot.canChangeRight
                        }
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
                        disabled={snapshot.maneuverPhase !== 'signaling'}
                        onClick={() => {
                            fixture.simulation.cancelLaneChange(
                                FIXTURE_VEHICLE_ID,
                            );
                            setTrajectory([]);
                            setRejection('None');
                            sync();
                        }}
                        type="button"
                    >
                        Cancel lane change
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
                        Current lane index:{' '}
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
                        Maneuver duration:{' '}
                        <output data-testid="duration">
                            {snapshot.duration}
                        </output>
                    </span>
                    <span>
                        Maneuver phase:{' '}
                        <output data-testid="maneuver-phase">
                            {snapshot.maneuverPhase}
                        </output>
                    </span>
                    <span>
                        Turn indicator:{' '}
                        <output data-testid="turn-signal">
                            {snapshot.turnSignal}
                        </output>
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
    const lane = fixture.graph.lanes.find(
        (candidate) => candidate.id === vehicle?.path?.id,
    );
    const metrics =
        lane === undefined ? null : createVehiclePathMetrics(lane.centerline);
    const maneuver = fixture.simulation.getLaneChange(FIXTURE_VEHICLE_ID);
    const durationSpeed: number =
        vehicle === null
            ? 0
            : vehicle.speed > 0
              ? vehicle.speed
              : vehicle.desiredSpeed;
    const lanePoint =
        metrics === null || vehicle?.position == null
            ? null
            : sampleVehiclePath(
                  metrics,
                  distanceToPathPoint(metrics.points, vehicle.position),
              ).position;
    return {
        lane: lane?.index.toString() ?? 'None',
        target: maneuver?.targetLaneId ?? 'None',
        maneuverActive: maneuver !== null,
        maneuverPhase: maneuver?.phase ?? 'idle',
        turnSignal:
            fixture.simulation.getVehicleSignals().get(FIXTURE_VEHICLE_ID)
                ?.turnSignal ?? 'Off',
        canChangeLeft: canRequestFixtureLaneChange(fixture, 'left'),
        canChangeRight: canRequestFixtureLaneChange(fixture, 'right'),
        duration:
            maneuver === null || durationSpeed <= 0
                ? 'Idle'
                : `${(maneuver.metrics.length / durationSpeed).toFixed(2)} s`,
        speed: (vehicle?.speed ?? 0).toFixed(2),
        progress:
            maneuver === null
                ? 'Idle'
                : maneuver.phase === 'signaling'
                  ? 'Signaling'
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

function parseScenario(value: string): LaneChangeFixtureScenario {
    if (
        value === 'straight' ||
        value === 'curved' ||
        value === 'one-way-four-lane'
    ) {
        return value;
    }
    return 'straight';
}
