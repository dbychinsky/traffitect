import { Line } from '@react-three/drei';
import { useMemo, type ReactElement } from 'react';
import { BufferGeometry, CircleGeometry, DoubleSide } from 'three';
import type {
    AsymmetricGeometryFixture,
    AsymmetricGeometryFixtureJunction,
    AsymmetricGeometryFixtureSection,
} from '#/roads/asymmetricGeometryFixtures';
import { ROAD_END_CAP_SEGMENTS, getRoadEndCap } from '#/roads/roadEndCaps';
import {
    createAsphaltTexture,
    createPolygonGeometry,
    createProfileRoadStripGeometry,
    getRoadJunctionSurfaceRendering,
    ROAD_ELEVATION,
} from '#/scene/roads/roadRenderGeometry';
import { createRoadsideGeometry } from '#/scene/roads/roadsideRenderGeometry';
import { sceneColors } from '#/shared/theme/colors';

const asphaltTexture = createAsphaltTexture();
const REFERENCE_PATH_ELEVATION: number = ROAD_ELEVATION + 0.025;

interface AsymmetricGeometryFixtureMeshesProps {
    readonly fixtures: readonly AsymmetricGeometryFixture[];
}

/**
 * Renders every prebuilt fixture with production road and roadside geometry.
 */
export function AsymmetricGeometryFixtureMeshes({
    fixtures,
}: AsymmetricGeometryFixtureMeshesProps): ReactElement {
    return (
        <>
            {fixtures.map((fixture) => (
                <FixtureMeshes key={fixture.id} fixture={fixture} />
            ))}
        </>
    );
}

interface FixtureMeshesProps {
    readonly fixture: AsymmetricGeometryFixture;
}

function FixtureMeshes({ fixture }: FixtureMeshesProps): ReactElement {
    const roadsideGeometry: BufferGeometry = useMemo(
        () => createRoadsideGeometry(fixture, fixture.roadsideTreatment),
        [fixture],
    );

    return (
        <>
            {fixture.sections.map((section) => (
                <RoadSectionMeshes key={section.id} section={section} />
            ))}
            {fixture.junctions.map((junction) => (
                <JunctionMesh key={junction.id} junction={junction} />
            ))}
            <mesh castShadow geometry={roadsideGeometry} receiveShadow>
                <meshStandardMaterial
                    roughness={0.82}
                    side={DoubleSide}
                    vertexColors
                />
            </mesh>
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
    const referencePath: readonly [number, number, number][] = useMemo(
        () =>
            section.referencePathPoints.map((point) => [
                point.x,
                REFERENCE_PATH_ELEVATION,
                point.z,
            ]),
        [section.referencePathPoints],
    );

    return (
        <>
            <mesh castShadow geometry={geometry} receiveShadow>
                <meshStandardMaterial
                    map={asphaltTexture}
                    polygonOffset
                    polygonOffsetFactor={-1}
                    polygonOffsetUnits={-1}
                    roughness={0.94}
                    side={DoubleSide}
                />
            </mesh>
            <Line
                color={sceneColors.laneCenterline}
                lineWidth={1.25}
                opacity={0.65}
                points={referencePath}
                transparent
            />
            {section.hasStartCap ? (
                <RoadEndCapMesh section={section} endpoint="start" />
            ) : null}
            {section.hasEndCap ? (
                <RoadEndCapMesh section={section} endpoint="end" />
            ) : null}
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
                map={asphaltTexture}
                polygonOffset
                polygonOffsetFactor={-1}
                polygonOffsetUnits={-1}
                roughness={0.94}
                side={DoubleSide}
            />
        </mesh>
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
    const surfaceRendering = getRoadJunctionSurfaceRendering(false);

    return (
        <mesh
            castShadow
            geometry={geometry}
            receiveShadow
            renderOrder={surfaceRendering.renderOrder}
        >
            <meshStandardMaterial
                map={asphaltTexture}
                polygonOffset={surfaceRendering.shouldUsePolygonOffset}
                polygonOffsetFactor={-1}
                polygonOffsetUnits={-1}
                roughness={0.94}
                side={DoubleSide}
            />
        </mesh>
    );
}
