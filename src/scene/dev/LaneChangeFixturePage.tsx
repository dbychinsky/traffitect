import { Canvas } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
    CAMERA_FAR_CLIP,
    CAMERA_FIELD_OF_VIEW,
} from '#/scene/camera/cameraConstants';
import { LaneChangeFixtureScene } from '#/scene/dev/LaneChangeFixtureScene';
import {
    createLaneChangeFixture,
    canRequestFixtureLaneChange,
    getLaneChangeFixtureView,
    requestFixtureLaneChange,
    resetLaneChangeFixture,
    type LaneChangeFixture,
    type LaneChangeFixtureScenario,
} from '#/scene/dev/laneChangeFixture';
import {
    LANE_CHANGE_TRAFFIC_PRESETS,
    parseLaneChangeTrafficPresetId,
    SINGLE_VEHICLE_PRESET_ID,
    type LaneChangeTrafficPresetId,
} from '#/scene/dev/laneChangeTrafficPresets';
import {
    removeLaneChangeTrajectory,
    synchronizeLaneChangeTrajectories,
    type LaneChangeTrajectories,
} from '#/scene/dev/laneChangeTrajectories';
import type { LaneChangeDirection } from '#/traffic/lanes/laneAdjacency';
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
    const [presetId, setPresetId] = useState<LaneChangeTrafficPresetId>(
        SINGLE_VEHICLE_PRESET_ID,
    );
    return (
        <main className={styles.page} aria-label="Lane change visual fixture">
            <LaneChangeScenario
                key={`${scenario}:${presetId}`}
                scenario={scenario}
                presetId={presetId}
                onScenarioChange={setScenario}
                onPresetChange={setPresetId}
            />
        </main>
    );
}

interface LaneChangeScenarioProps {
    readonly scenario: LaneChangeFixtureScenario;
    readonly presetId: LaneChangeTrafficPresetId;
    readonly onScenarioChange: (scenario: LaneChangeFixtureScenario) => void;
    readonly onPresetChange: (presetId: LaneChangeTrafficPresetId) => void;
}

function LaneChangeScenario({
    scenario,
    presetId,
    onScenarioChange,
    onPresetChange,
}: LaneChangeScenarioProps): ReactElement {
    const fixture: LaneChangeFixture = useMemo(
        () => createLaneChangeFixture(scenario, presetId),
        [scenario, presetId],
    );
    const isTraffic: boolean = presetId !== SINGLE_VEHICLE_PRESET_ID;
    const isMandatoryTurn: boolean =
        fixture.preset.mandatoryTurnMovement !== undefined;
    const [controlledId, setControlledId] = useState<string>(
        fixture.preset.controlledVehicleId,
    );
    const [paused, setPaused] = useState(fixture.startsPaused);
    const [snapshot, setSnapshot] = useState(() =>
        readSnapshot(fixture, controlledId, paused),
    );
    const [showTrajectory, setShowTrajectory] = useState(false);
    const [trajectories, setTrajectories] = useState<LaneChangeTrajectories>(
        {},
    );
    const trajectoriesRef = useRef(trajectories);
    const [requestRejections, setRequestRejections] = useState<
        Readonly<Record<string, string>>
    >({});
    const sync = (): void =>
        setSnapshot(readSnapshot(fixture, controlledId, paused));

    useEffect(() => {
        const interval = window.setInterval(() => {
            setSnapshot(readSnapshot(fixture, controlledId, paused));
        }, 100);
        return () => window.clearInterval(interval);
    }, [fixture, controlledId, paused]);

    const updateTrajectories = (next: LaneChangeTrajectories): void => {
        if (next === trajectoriesRef.current) return;
        trajectoriesRef.current = next;
        setTrajectories(next);
    };

    const synchronizeTrajectories = (): void => {
        updateTrajectories(
            synchronizeLaneChangeTrajectories(trajectoriesRef.current, fixture),
        );
    };

    const request = (direction: LaneChangeDirection): void => {
        const result = requestFixtureLaneChange(
            fixture,
            direction,
            controlledId,
            paused,
        );
        setRequestRejections((current) => {
            const others = withoutKey(current, controlledId);
            return result.success
                ? others
                : { ...others, [controlledId]: result.reason };
        });
        updateTrajectories(
            result.success
                ? synchronizeLaneChangeTrajectories(
                      trajectoriesRef.current,
                      fixture,
                  )
                : removeLaneChangeTrajectory(
                      trajectoriesRef.current,
                      controlledId,
                  ),
        );
        sync();
    };

    const reservations: string = describeReservations(fixture);
    const rejection: string =
        requestRejections[controlledId] ?? snapshot.maneuverRejection;

    return (
        <>
            <Canvas
                className={styles.canvas}
                camera={{
                    far: CAMERA_FAR_CLIP,
                    fov: CAMERA_FIELD_OF_VIEW,
                    near: 0.1,
                    position: [
                        ...getLaneChangeFixtureView(fixture.framing)
                            .cameraPosition,
                    ],
                }}
            >
                <LaneChangeFixtureScene
                    fixture={fixture}
                    trajectories={
                        showTrajectory ? Object.values(trajectories) : []
                    }
                    controlledVehicleId={controlledId}
                    onSimulationStep={synchronizeTrajectories}
                />
            </Canvas>
            <header className={styles.panel}>
                <h1 className={styles.heading}>
                    Lane change visual acceptance
                </h1>
                <p className={styles.description}>
                    Development only. Lines show lane centerlines, or actual
                    road markings in marking presets. The ring marks the
                    controlled vehicle. Pan with right mouse, rotate with middle
                    mouse, and zoom with the wheel.
                </p>
                <label className={styles.toggle}>
                    Traffic preset
                    <select
                        aria-label="Traffic preset"
                        value={presetId}
                        onChange={(event) =>
                            onPresetChange(
                                parseLaneChangeTrafficPresetId(
                                    event.target.value,
                                ),
                            )
                        }
                    >
                        {LANE_CHANGE_TRAFFIC_PRESETS.map((preset) => (
                            <option key={preset.id} value={preset.id}>
                                {preset.label}
                            </option>
                        ))}
                    </select>
                </label>
                <p
                    className={styles.description}
                    data-testid="preset-description"
                >
                    {fixture.preset.description}
                    {isTraffic
                        ? isMandatoryTurn
                            ? ' The scene starts paused: resume to observe automatic turn preparation.'
                            : fixture.preset.enablesOvertaking
                              ? ' The scene starts paused: resume to observe automatic passing.'
                              : ' The scene starts paused: request a lane change, then resume.'
                        : ''}
                </p>
                <label className={styles.toggle}>
                    Scenario
                    <select
                        aria-label="Scenario"
                        disabled={isTraffic}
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
                <label className={styles.toggle}>
                    Controlled vehicle
                    <select
                        aria-label="Controlled vehicle"
                        value={controlledId}
                        onChange={(event) => {
                            setControlledId(event.target.value);
                            setSnapshot(
                                readSnapshot(
                                    fixture,
                                    event.target.value,
                                    paused,
                                ),
                            );
                        }}
                    >
                        {fixture.vehicleIds.map((id) => (
                            <option key={id} value={id}>
                                {id}
                            </option>
                        ))}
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
                            setSnapshot(
                                readSnapshot(fixture, controlledId, !paused),
                            );
                        }}
                        type="button"
                    >
                        {paused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                        className={styles.trafficButton}
                        disabled={snapshot.maneuverPhase !== 'signaling'}
                        onClick={() => {
                            fixture.simulation.cancelLaneChange(controlledId);
                            updateTrajectories(
                                removeLaneChangeTrajectory(
                                    trajectoriesRef.current,
                                    controlledId,
                                ),
                            );
                            setRequestRejections((current) =>
                                withoutKey(current, controlledId),
                            );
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
                            setPaused(fixture.startsPaused);
                            if (
                                Object.keys(trajectoriesRef.current).length > 0
                            ) {
                                updateTrajectories({});
                            }
                            setRequestRejections({});
                            setSnapshot(
                                readSnapshot(
                                    fixture,
                                    controlledId,
                                    fixture.startsPaused,
                                ),
                            );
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
                        Overtaking phase:{' '}
                        <output data-testid="overtaking-phase">
                            {snapshot.overtakingPhase}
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
                    <span>
                        Vehicles:{' '}
                        <output data-testid="vehicle-count">
                            {snapshot.vehicles.length}
                        </output>
                    </span>
                    <span>
                        Active reservations:{' '}
                        <output data-testid="reservations">
                            {reservations}
                        </output>
                    </span>
                </div>
                <ul className={styles.fixtureList} aria-label="Vehicles">
                    {snapshot.vehicles.map((vehicle) => (
                        <li
                            key={vehicle.id}
                            className={styles.fixtureItem}
                            data-testid={`vehicle-${vehicle.id}`}
                        >
                            {vehicle.id}
                            {vehicle.id === controlledId ? ' (controlled)' : ''}
                            : lane {vehicle.lane}, {vehicle.speed} m/s,{' '}
                            {vehicle.phase}
                        </li>
                    ))}
                </ul>
                <a className={styles.exitLink} href="/">
                    Return to the game
                </a>
            </header>
        </>
    );
}

function withoutKey<Value>(
    record: Readonly<Record<string, Value>>,
    key: string,
): Readonly<Record<string, Value>> {
    return Object.fromEntries(
        Object.entries(record).filter(([candidate]) => candidate !== key),
    );
}

function describeReservations(fixture: LaneChangeFixture): string {
    const reservations = fixture.simulation.getLaneChangeReservations();
    if (reservations.length === 0) return 'None';
    const laneIndex = (laneId: string): string =>
        fixture.graph.lanes
            .find((lane) => lane.id === laneId)
            ?.index.toString() ?? laneId;
    return reservations
        .map(
            (reservation) =>
                `${reservation.vehicleId}: lanes ${laneIndex(
                    reservation.laneIds[0],
                )}-${laneIndex(reservation.laneIds[1])} (${reservation.phase})`,
        )
        .join('; ');
}

function readSnapshot(
    fixture: LaneChangeFixture,
    controlledId: string,
    paused: boolean,
) {
    const vehicle = fixture.simulation.getVehicle(controlledId);
    const lane = fixture.graph.lanes.find(
        (candidate) => candidate.id === vehicle?.path?.id,
    );
    const metrics =
        lane === undefined ? null : createVehiclePathMetrics(lane.centerline);
    const maneuver = fixture.simulation.getLaneChange(controlledId);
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
        overtakingPhase:
            fixture.simulation.getOvertakingPhase(controlledId) ?? 'idle',
        maneuverRejection:
            fixture.simulation.getLaneChangeRejection(controlledId) ?? 'None',
        turnSignal:
            fixture.simulation.getVehicleSignals().get(controlledId)
                ?.turnSignal ?? 'Off',
        canChangeLeft: canRequestFixtureLaneChange(
            fixture,
            'left',
            controlledId,
            paused,
        ),
        canChangeRight: canRequestFixtureLaneChange(
            fixture,
            'right',
            controlledId,
            paused,
        ),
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
        vehicles: fixture.vehicleIds.map((id) => {
            const other = fixture.simulation.getVehicle(id);
            const otherLane = fixture.graph.lanes.find(
                (candidate) => candidate.id === other?.path?.id,
            );
            return {
                id,
                lane: otherLane?.index.toString() ?? 'None',
                speed: (other?.speed ?? 0).toFixed(2),
                phase: fixture.simulation.getLaneChange(id)?.phase ?? 'idle',
            };
        }),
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
