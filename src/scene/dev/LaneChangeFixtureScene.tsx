import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, type ReactElement } from 'react';
import { DoubleSide } from 'three';
import { MapCameraControls } from '#/scene/camera/MapCameraControls';
import { asphaltTint, loadAsphaltTextures } from '#/scene/roads/asphaltTexture';
import {
    createPolygonGeometry,
    createProfileRoadStripGeometry,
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
import type { LaneChangeFixture } from '#/scene/dev/laneChangeFixture';
import type { RoadPoint } from '#/roads/model';

const asphaltTextures = loadAsphaltTextures();

interface LaneChangeFixtureSceneProps {
    readonly fixture: LaneChangeFixture;
    readonly trajectory: readonly RoadPoint[];
}

/** Renders the isolated fixture using production geometry and vehicle models. */
export function LaneChangeFixtureScene({
    fixture,
    trajectory,
}: LaneChangeFixtureSceneProps): ReactElement {
    const vehicleModels = useMemo(() => createVehicleModelPool(1), []);
    useFrame((state, delta) => {
        fixture.simulation.advance(Math.min(delta, 0.05));
        updateVehicleMeshes(
            vehicleModels.slots,
            fixture.simulation.getInterpolatedVehicles(),
            fixture.simulation.getVehicleSignals(),
            state.clock.elapsedTime,
        );
    });
    return (
        <>
            <color attach="background" args={[sceneColors.background]} />
            <ambientLight intensity={0.7} />
            <directionalLight intensity={1.4} position={[8, 18, 10]} />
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
            {fixture.graph.lanes
                .filter(
                    (lane) =>
                        lane.segmentId === fixture.graph.lanes[0].segmentId,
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
                ))}
            {trajectory.length > 1 ? (
                <Line
                    color={sceneColors.laneHover}
                    lineWidth={3}
                    points={trajectory.map((point) => [
                        point.x,
                        ROAD_ELEVATION + 0.08,
                        point.z,
                    ])}
                />
            ) : null}
            {vehicleModels.slots.map((slot) => (
                <primitive
                    key={slot.group.uuid}
                    object={slot.group}
                    dispose={null}
                />
            ))}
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
