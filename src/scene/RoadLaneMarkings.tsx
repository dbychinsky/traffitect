import { useMemo, type ReactElement } from 'react';
import type {
    CompiledRoadGeometry,
    RoadNetwork,
} from '#/geometry/roadGeometryTypes';
import { sceneColors } from '#/shared/theme/colors';
import {
    calculateRoadLaneMarkings,
    ROAD_MARKING_HEIGHT,
    ROAD_MARKING_WIDTH,
    type RoadMarkingGeometry,
} from './roadMarkingGeometry';

interface RoadLaneMarkingsProps {
    readonly network: RoadNetwork;
    readonly compiledGeometry?: CompiledRoadGeometry;
}

/** Renders derived profile markings above the single accepted pavement union. */
export function RoadLaneMarkings({
    network,
    compiledGeometry,
}: RoadLaneMarkingsProps): ReactElement {
    const markings = useMemo(
        () =>
            compiledGeometry === undefined
                ? []
                : calculateRoadLaneMarkings(network, compiledGeometry),
        [compiledGeometry, network],
    );
    return (
        <group userData={{ testId: 'road-lane-markings' }}>
            {markings.map((marking, index) => (
                <RoadMarkingMesh
                    key={`${marking.sourceSegmentId}-${index}`}
                    marking={marking}
                />
            ))}
        </group>
    );
}

interface RoadMarkingMeshProps {
    readonly marking: RoadMarkingGeometry;
}

function RoadMarkingMesh({ marking }: RoadMarkingMeshProps): ReactElement {
    const color =
        marking.materialRole === 'highway'
            ? sceneColors.highwayMarking
            : sceneColors.roadMarking;
    return (
        <mesh
            position={[marking.center.x, ROAD_MARKING_HEIGHT, marking.center.z]}
            rotation-y={marking.rotationY}
            raycast={ignoreRaycast}
            userData={{
                markingStyle: marking.style,
                materialRole: marking.materialRole,
                sourceSegmentId: marking.sourceSegmentId,
            }}
        >
            <boxGeometry
                args={[marking.length, ROAD_MARKING_WIDTH, ROAD_MARKING_WIDTH]}
            />
            <meshBasicMaterial
                color={color}
                depthWrite={false}
                polygonOffset
                polygonOffsetFactor={-1}
                polygonOffsetUnits={-1}
            />
        </mesh>
    );
}

function ignoreRaycast(): void {
    return undefined;
}
