import { Billboard, Line } from '@react-three/drei';
import { useMemo, type ReactElement } from 'react';
import { BufferGeometry, CircleGeometry, DoubleSide } from 'three';
import type {
    AsymmetricGeometryFixture,
    AsymmetricGeometryFixtureJunction,
    AsymmetricGeometryFixtureSection,
} from '#/roads/asymmetricGeometryFixtures';
import { ROAD_END_CAP_SEGMENTS, getRoadEndCap } from '#/roads/roadEndCaps';
import {
    createPolygonGeometry,
    createProfileRoadStripGeometry,
    getRoadJunctionSurfaceRendering,
    ROAD_ELEVATION,
} from '#/scene/roads/roadRenderGeometry';
import { asphaltTint, loadAsphaltTextures } from '#/scene/roads/asphaltTexture';
import { RoadsideSurfaceMesh } from '#/scene/roads/RoadsideSurfaceMesh';
import { getRoadProfileDescriptor } from '#/roads/model';
import {
    createFixtureSectionLanes,
    resolveAsymmetricFixtureLaneConnectivity,
} from '#/traffic/lanes/asymmetricFixtureLanes';
import type { LaneMovementType } from '#/traffic/lanes/laneGraph';
import { LANE_MOVEMENT_COLORS } from '#/scene/dev/laneMovementColors';
import { SceneText } from '#/scene/text/SceneText';
import { sceneColors } from '#/shared/theme/colors';
import {
    disposeResource,
    useResourceDisposal,
} from '#/scene/useResourceDisposal';

const asphaltTextures = loadAsphaltTextures();
const REFERENCE_PATH_ELEVATION: number = ROAD_ELEVATION + 0.025;
const DIAGNOSTIC_CENTERLINE_ELEVATION: number = ROAD_ELEVATION + 0.04;
const CONNECTION_TRAJECTORY_ELEVATION: number = ROAD_ELEVATION + 0.055;
const FIXTURE_LABEL_ELEVATION: number = 3.5;

interface AsymmetricGeometryFixtureMeshesProps {
    readonly fixtures: readonly AsymmetricGeometryFixture[];
    readonly showConnections: boolean;
}

/**
 * Renders every prebuilt fixture with production road and roadside geometry.
 */
export function AsymmetricGeometryFixtureMeshes({
    fixtures,
    showConnections,
}: AsymmetricGeometryFixtureMeshesProps): ReactElement {
    return (
        <>
            {fixtures.map((fixture) => (
                <FixtureMeshes
                    key={fixture.id}
                    fixture={fixture}
                    showConnections={showConnections}
                />
            ))}
        </>
    );
}

interface FixtureMeshesProps {
    readonly fixture: AsymmetricGeometryFixture;
    readonly showConnections: boolean;
}

function FixtureMeshes({
    fixture,
    showConnections,
}: FixtureMeshesProps): ReactElement {
    return (
        <>
            {fixture.sections.map((section) => (
                <RoadSectionMeshes key={section.id} section={section} />
            ))}
            {fixture.junctions.map((junction) => (
                <JunctionMesh key={junction.id} junction={junction} />
            ))}
            {showConnections && fixture.junctions.length > 0 ? (
                <FixtureConnectionTrajectories fixture={fixture} />
            ) : null}
            <FixtureLabel fixture={fixture} />
            <RoadsideSurfaceMesh
                layout={fixture}
                treatment={fixture.roadsideTreatment}
            />
        </>
    );
}

interface RoadSectionMeshesProps {
    readonly section: AsymmetricGeometryFixtureSection;
}

function RoadSectionMeshes({ section }: RoadSectionMeshesProps): ReactElement {
    const geometry: BufferGeometry = useMemo(
        () =>
            createProfileRoadStripGeometry(
                section.pathPoints,
                section.profile,
                ROAD_ELEVATION,
            ),
        [section],
    );
    useResourceDisposal(geometry, disposeResource);
    const referencePath: readonly [number, number, number][] = useMemo(
        () =>
            section.referencePathPoints.map((point) => [
                point.x,
                REFERENCE_PATH_ELEVATION,
                point.z,
            ]),
        [section.referencePathPoints],
    );
    const laneCenterlines: readonly (readonly [number, number, number][])[] =
        useMemo(
            () =>
                createFixtureSectionLanes(section).map((lane) =>
                    lane.centerline.map((point) => [
                        point.x,
                        DIAGNOSTIC_CENTERLINE_ELEVATION,
                        point.z,
                    ]),
                ),
            [section],
        );

    return (
        <>
            <mesh castShadow geometry={geometry} receiveShadow>
                <meshStandardMaterial
                    color={asphaltTint}
                    map={asphaltTextures.map}
                    normalMap={asphaltTextures.normalMap}
                    polygonOffset
                    polygonOffsetFactor={-1}
                    polygonOffsetUnits={-1}
                    roughnessMap={asphaltTextures.roughnessMap}
                    side={DoubleSide}
                />
            </mesh>
            <Line
                color={sceneColors.laneHover}
                lineWidth={2.5}
                opacity={1}
                points={referencePath}
                transparent
            />
            {laneCenterlines.map((points, index) => (
                <Line
                    key={`${section.id}-lane-centerline-${index}`}
                    color={sceneColors.roadMarking}
                    lineWidth={0.8}
                    opacity={0.9}
                    points={points}
                    transparent
                />
            ))}
            {section.hasStartCap ? (
                <RoadEndCapMesh section={section} endpoint="start" />
            ) : null}
            {section.hasEndCap ? (
                <RoadEndCapMesh section={section} endpoint="end" />
            ) : null}
        </>
    );
}

interface FixtureConnectionTrajectoriesProps {
    readonly fixture: AsymmetricGeometryFixture;
}

interface ConnectionTrajectoryLine {
    readonly id: string;
    readonly color: string;
    readonly points: readonly [number, number, number][];
}

/**
 * Draws the validated trajectories of effective junction connections.
 * Connections rejected by trajectory validation have no trajectory and are
 * not drawn.
 */
function FixtureConnectionTrajectories({
    fixture,
}: FixtureConnectionTrajectoriesProps): ReactElement {
    const lines: readonly ConnectionTrajectoryLine[] = useMemo(() => {
        const connectivity = resolveAsymmetricFixtureLaneConnectivity(fixture);
        const movementsById: ReadonlyMap<string, LaneMovementType> = new Map(
            connectivity.connections.map((connection) => [
                connection.id,
                connection.movement,
            ]),
        );

        return connectivity.trajectories.flatMap((trajectory) => {
            const movement: LaneMovementType | undefined = movementsById.get(
                trajectory.connectionId,
            );

            return movement === undefined
                ? []
                : [
                      {
                          id: trajectory.connectionId,
                          color: LANE_MOVEMENT_COLORS[movement],
                          points: trajectory.points.map(
                              (point): [number, number, number] => [
                                  point.x,
                                  CONNECTION_TRAJECTORY_ELEVATION,
                                  point.z,
                              ],
                          ),
                      },
                  ];
        });
    }, [fixture]);

    return (
        <>
            {lines.map((line) => (
                <Line
                    key={line.id}
                    color={line.color}
                    lineWidth={2}
                    opacity={0.95}
                    points={line.points}
                    transparent
                />
            ))}
        </>
    );
}

interface RoadEndCapMeshProps {
    readonly section: AsymmetricGeometryFixtureSection;
    readonly endpoint: 'start' | 'end';
}

function RoadEndCapMesh({
    section,
    endpoint,
}: RoadEndCapMeshProps): ReactElement | null {
    const cap = useMemo(
        () => getRoadEndCap(section.pathPoints, section.profile, endpoint),
        [endpoint, section],
    );
    const geometry = useMemo(
        () =>
            cap === null
                ? null
                : new CircleGeometry(cap.radius, ROAD_END_CAP_SEGMENTS),
        [cap],
    );
    useResourceDisposal(geometry, disposeResource);

    if (cap === null || geometry === null) {
        return null;
    }

    return (
        <mesh
            geometry={geometry}
            position={[cap.center.x, ROAD_ELEVATION, cap.center.z]}
            rotation-x={-Math.PI / 2}
        >
            <meshStandardMaterial
                color={asphaltTint}
                map={asphaltTextures.map}
                normalMap={asphaltTextures.normalMap}
                polygonOffset
                polygonOffsetFactor={-1}
                polygonOffsetUnits={-1}
                roughnessMap={asphaltTextures.roughnessMap}
                side={DoubleSide}
            />
        </mesh>
    );
}

interface FixtureLabelProps {
    readonly fixture: AsymmetricGeometryFixture;
}

function FixtureLabel({ fixture }: FixtureLabelProps): ReactElement {
    const profileDescriptions: readonly string[] = [
        ...new Set(
            fixture.sections.map((section) => {
                const descriptor = getRoadProfileDescriptor(section.profile);
                const orientation: string =
                    descriptor.asymmetricOrientation ??
                    (descriptor.directionMode === 'one-way'
                        ? 'one-way'
                        : 'balanced');

                return `${descriptor.forwardLaneCount}F/${descriptor.backwardLaneCount}B · ${orientation}`;
            }),
        ),
    ];

    return (
        <Billboard
            position={[
                fixture.origin.x,
                FIXTURE_LABEL_ELEVATION,
                fixture.origin.z,
            ]}
        >
            <SceneText
                anchorX="center"
                anchorY="bottom"
                color={sceneColors.roadMarking}
                fontSize={0.8}
                maxWidth={8.5}
                outlineColor={sceneColors.background}
                outlineWidth={0.04}
                textAlign="center"
            >
                {`${fixture.title}\n${profileDescriptions.join('\n')}`}
            </SceneText>
        </Billboard>
    );
}

interface JunctionMeshProps {
    readonly junction: AsymmetricGeometryFixtureJunction;
}

function JunctionMesh({ junction }: JunctionMeshProps): ReactElement {
    const geometry: BufferGeometry = useMemo(
        () => createPolygonGeometry(junction.points, ROAD_ELEVATION),
        [junction.points],
    );
    useResourceDisposal(geometry, disposeResource);
    const surfaceRendering = getRoadJunctionSurfaceRendering(false);

    return (
        <mesh
            castShadow
            geometry={geometry}
            receiveShadow
            renderOrder={surfaceRendering.renderOrder}
        >
            <meshStandardMaterial
                color={asphaltTint}
                map={asphaltTextures.map}
                normalMap={asphaltTextures.normalMap}
                polygonOffset={surfaceRendering.shouldUsePolygonOffset}
                polygonOffsetFactor={-1}
                polygonOffsetUnits={-1}
                roughnessMap={asphaltTextures.roughnessMap}
                side={DoubleSide}
            />
        </mesh>
    );
}
