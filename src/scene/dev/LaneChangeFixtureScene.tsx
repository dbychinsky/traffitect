import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type ReactElement } from 'react';
import { DoubleSide, type Mesh } from 'three';
import { MapCameraControls } from '#/scene/camera/MapCameraControls';
import { asphaltTint, loadAsphaltTextures } from '#/scene/roads/asphaltTexture';
import {
    createPolygonGeometry,
    createProfileRoadStripGeometry,
    createRoadMarkingGeometries,
    disposeRoadMarkingGeometries,
    ROAD_ELEVATION,
} from '#/scene/roads/roadRenderGeometry';
import {
    disposeResource,
    useResourceDisposal,
} from '#/scene/useResourceDisposal';
import { createVehicleModelPool } from '#/scene/vehicles/models/vehicleModelFactory';
import { updateVehicleMeshes } from '#/scene/vehicles/vehicleMeshUpdates';
import { sceneColors } from '#/shared/theme/colors';
import type {
    RoadJunctionPolygon,
    RoadRenderSection,
} from '#/roads/roadGeometry';
import {
    getLaneChangeFixtureView,
    type LaneChangeFixture,
} from '#/scene/dev/laneChangeFixture';
import type { RoadPoint } from '#/roads/model';

const asphaltTextures = loadAsphaltTextures();

const MARKER_INNER_RADIUS: number = 0.62;
const MARKER_OUTER_RADIUS: number = 0.78;
const MARKER_ELEVATION: number = ROAD_ELEVATION + 0.1;

interface LaneChangeFixtureSceneProps {
    readonly fixture: LaneChangeFixture;
    /** Trajectories of active or recent maneuvers to draw. */
    readonly trajectories: readonly (readonly RoadPoint[])[];
    /** Vehicle highlighted with a ring on the road. */
    readonly controlledVehicleId: string;
    /** Synchronizes fixture state after the simulation advances. */
    readonly onSimulationStep: () => void;
}

/** Renders the isolated fixture using production geometry and vehicle models. */
export function LaneChangeFixtureScene({
    fixture,
    trajectories,
    controlledVehicleId,
    onSimulationStep,
}: LaneChangeFixtureSceneProps): ReactElement {
    const vehicleModels = useMemo(
        () => createVehicleModelPool(fixture.vehicleIds.length),
        [fixture.vehicleIds.length],
    );
    const marker = useRef<Mesh>(null);
    const markingGeometries = useMemo(
        () =>
            createRoadMarkingGeometries(
                fixture.preset.marking === undefined
                    ? []
                    : fixture.markings.markings,
            ),
        [fixture],
    );
    useResourceDisposal(markingGeometries, disposeRoadMarkingGeometries);
    const displayedTrajectories = useMemo(
        () => JSON.stringify(trajectories),
        [trajectories],
    );
    // The shared map camera controls look at the origin, so the framed vehicles
    // are moved there instead. The simulation keeps its own world coordinates.
    const { offset } = getLaneChangeFixtureView(fixture.framing);
    useFrame((state, delta) => {
        fixture.simulation.advance(Math.min(delta, 0.05));
        onSimulationStep();
        const vehicles = fixture.simulation.getInterpolatedVehicles();
        updateVehicleMeshes(
            vehicleModels.slots,
            vehicles,
            fixture.simulation.getVehicleSignals(),
            state.clock.elapsedTime,
        );
        const controlled = vehicles.find(
            (vehicle) => vehicle.id === controlledVehicleId,
        );
        if (marker.current !== null) {
            marker.current.visible = controlled?.position != null;
            if (controlled?.position != null) {
                marker.current.position.set(
                    controlled.position.x,
                    MARKER_ELEVATION,
                    controlled.position.z,
                );
            }
        }
        // Exposes what is drawn, so the browser tests can verify the scene.
        const dataset = state.gl.domElement.dataset;
        dataset.renderedVehicles = String(
            vehicleModels.slots.filter((slot) => slot.group.visible).length,
        );
        dataset.controlledVehicle =
            marker.current?.visible === true ? controlledVehicleId : '';
        dataset.laneChangeTrajectories = displayedTrajectories;
        dataset.renderedMarkingColors = String(markingGeometries.length);
    });
    return (
        <>
            <color attach="background" args={[sceneColors.background]} />
            <ambientLight intensity={0.7} />
            <directionalLight intensity={1.4} position={[8, 18, 10]} />
            <group position={offset}>
                <mesh position={[0, -0.08, 0]} rotation-x={-Math.PI / 2}>
                    <planeGeometry args={[600, 600]} />
                    <meshBasicMaterial color={sceneColors.ground} />
                </mesh>
                {fixture.layout.sections.map((section) => (
                    <FixtureRoadSection key={section.id} section={section} />
                ))}
                {fixture.layout.junctions.map((junction) => (
                    <FixtureRoadJunction
                        key={junction.nodeId}
                        junction={junction}
                    />
                ))}
                {fixture.preset.marking === undefined
                    ? fixture.graph.lanes
                          .filter(
                              (lane) =>
                                  lane.segmentId ===
                                  fixture.graph.lanes[0].segmentId,
                          )
                          .map((lane) => (
                              <Line
                                  key={lane.id}
                                  color={sceneColors.roadMarking}
                                  lineWidth={1}
                                  points={lane.centerline.map((point) => [
                                      point.x,
                                      ROAD_ELEVATION + 0.04,
                                      point.z,
                                  ])}
                              />
                          ))
                    : markingGeometries.map((marking) => (
                          <mesh key={marking.color} geometry={marking.geometry}>
                              <meshBasicMaterial
                                  color={
                                      fixture.markings.standard[marking.color]
                                  }
                                  side={DoubleSide}
                              />
                          </mesh>
                      ))}
                {trajectories.map((trajectory, index) =>
                    trajectory.length > 1 ? (
                        <Line
                            key={index}
                            color={sceneColors.laneHover}
                            lineWidth={3}
                            points={trajectory.map((point) => [
                                point.x,
                                ROAD_ELEVATION + 0.08,
                                point.z,
                            ])}
                        />
                    ) : null,
                )}
                {vehicleModels.slots.map((slot) => (
                    <primitive
                        key={slot.group.uuid}
                        object={slot.group}
                        dispose={null}
                    />
                ))}
                <mesh ref={marker} rotation-x={-Math.PI / 2} visible={false}>
                    <ringGeometry
                        args={[MARKER_INNER_RADIUS, MARKER_OUTER_RADIUS, 48]}
                    />
                    <meshBasicMaterial
                        color={sceneColors.laneHover}
                        side={DoubleSide}
                    />
                </mesh>
            </group>
            <MapCameraControls />
        </>
    );
}

function FixtureRoadSection({
    section,
}: {
    readonly section: RoadRenderSection;
}): ReactElement {
    const geometry = useMemo(
        () =>
            createProfileRoadStripGeometry(
                section.pathPoints,
                section.profile,
                ROAD_ELEVATION,
            ),
        [section],
    );
    useResourceDisposal(geometry, disposeResource);
    return <FixturePavement geometry={geometry} />;
}

function FixtureRoadJunction({
    junction,
}: {
    readonly junction: RoadJunctionPolygon;
}): ReactElement {
    const geometry = useMemo(
        () => createPolygonGeometry(junction.points, ROAD_ELEVATION),
        [junction],
    );
    useResourceDisposal(geometry, disposeResource);
    return <FixturePavement geometry={geometry} />;
}

function FixturePavement({
    geometry,
}: {
    readonly geometry: ReturnType<typeof createPolygonGeometry>;
}): ReactElement {
    return (
        <mesh geometry={geometry} receiveShadow>
            <meshStandardMaterial
                color={asphaltTint}
                map={asphaltTextures.map}
                normalMap={asphaltTextures.normalMap}
                roughnessMap={asphaltTextures.roughnessMap}
                side={DoubleSide}
            />
        </mesh>
    );
}
