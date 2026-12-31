import { useMemo, type ReactElement } from 'react';
import { DoubleSide, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoadPreview } from '#/assetGallery/stage/RoadPreview';
import { DEFAULT_ROAD_MARKING_STANDARD } from '#/roads/markings/roadMarkingStandards';
import {
    createCurrentTransition,
    getConceptEdge,
    getCurrentEdgeOffset,
    type WideningConcept,
} from '#/roads/widening/wideningConcepts';
import { sampleLineEvenly } from '#/roads/widening/taperGeometry';
import { createWideningLayout } from '#/roads/widening/wideningLayout';
import { assembleModel, miniatureMaterial } from '#/scene/models/modelParts';
import { AsphaltMaterial } from '#/scene/roads/AsphaltMaterial';
import { RoadMarkingMeshes } from '#/scene/roads/RoadNetwork';
import { RoadsideSurfaceMesh } from '#/scene/roads/RoadsideSurfaceMesh';
import {
    createDashedTrajectoryGeometry,
    createPolygonGeometry,
    createRoadMarkingGeometries,
    disposeRoadMarkingGeometries,
    ROAD_ELEVATION,
    TRAJECTORY_DASH_PERIOD,
} from '#/scene/roads/roadRenderGeometry';
import { ROAD_SIDEWALK_WIDTH } from '#/scene/roads/roadsideRenderGeometry';
import { createHedgeSegment, createTree } from '#/scene/scenery/groundGeometry';
import { getSceneryModel } from '#/scene/scenery/sceneryGeometry';
import { HEDGE_SEGMENT_LENGTH } from '#/scenery/scenery';
import { sceneColors } from '#/shared/theme/colors';
import {
    disposeResource,
    useResourceDisposal,
} from '#/scene/useResourceDisposal';

interface WideningPreviewProps {
    /** The transition of the current road network when it is null. */
    readonly createConcept: (() => WideningConcept) | null;
    readonly isPathVisible: boolean;
}

/** Returns the distance of a curb from the reference path. */
type GetEdge = (side: -1 | 1, station: number) => number;

/**
 * Distance between two points of a driver path along the road. A slanted part
 * is longer, but still shorter than one dash and its gap.
 */
const PATH_STEP: number = 0.95 * TRAJECTORY_DASH_PERIOD;
const SURROUNDINGS_END: number = 16;
const HOUSE_STATIONS: readonly number[] = [-10.6, -6.4, -2.2, 2, 10.4];
/** Distance of all houses from the reference path. It never changes. */
const HOUSE_DISTANCE: number = 4.5;
const TREE_SPACING: number = 2.1;
const TREE_SETBACK: number = 0.42;
const HEDGE_SETBACK: number = 0.95;
/** Room that a crossing road needs on both sides. */
const JUNCTION_CLEARANCE: number = 2.6;

/** Renders a prototype of a wider road with the materials of the game. */
export function WideningPreview({
    createConcept,
    isPathVisible,
}: WideningPreviewProps): ReactElement {
    const concept: WideningConcept | null = useMemo(
        () => createConcept?.() ?? null,
        [createConcept],
    );

    return (
        <>
            {concept === null ? (
                <RoadPreview createNetwork={createCurrentTransition} />
            ) : (
                <ConceptRoad concept={concept} isPathVisible={isPathVisible} />
            )}
            <Surroundings concept={concept} />
        </>
    );
}

function ConceptRoad({
    concept,
    isPathVisible,
}: {
    readonly concept: WideningConcept;
    readonly isPathVisible: boolean;
}): ReactElement {
    const layout = useMemo(() => createWideningLayout(concept), [concept]);
    const roadside = useMemo(
        () => ({ junctions: layout.pavement, sections: [] }),
        [layout],
    );
    const asphalt: BufferGeometry = useMemo(
        () =>
            mergeGeometries(
                layout.pavement.map(({ points }) =>
                    createPolygonGeometry(points, ROAD_ELEVATION),
                ),
            ),
        [layout],
    );
    useResourceDisposal(asphalt, disposeResource);
    const markings = useMemo(
        () => createRoadMarkingGeometries(layout.markings),
        [layout],
    );
    useResourceDisposal(markings, disposeRoadMarkingGeometries);
    const paths: BufferGeometry = useMemo(
        () =>
            mergeGeometries(
                concept.lanePaths.map(({ end, line, start }) =>
                    createDashedTrajectoryGeometry(
                        sampleLineEvenly(line, start, end, PATH_STEP),
                    ),
                ),
            ),
        [concept],
    );
    useResourceDisposal(paths, disposeResource);

    return (
        <>
            <mesh geometry={asphalt} receiveShadow>
                <AsphaltMaterial />
            </mesh>
            <RoadsideSurfaceMesh layout={roadside} treatment="sidewalk" />
            <RoadMarkingMeshes
                markingGeometries={markings}
                standard={DEFAULT_ROAD_MARKING_STANDARD}
            />
            {isPathVisible ? (
                <mesh geometry={paths}>
                    <meshBasicMaterial
                        color={sceneColors.laneCenterline}
                        side={DoubleSide}
                    />
                </mesh>
            ) : null}
        </>
    );
}

/**
 * Shows houses that keep their place, and the street trees and hedges that
 * follow the curb.
 */
function Surroundings({
    concept,
}: {
    readonly concept: WideningConcept | null;
}): ReactElement {
    const junctionStation: number | null = concept?.junction?.station ?? null;
    const plants: BufferGeometry = useMemo(
        () =>
            createPlants(
                concept === null
                    ? (_, station) => getCurrentEdgeOffset(station)
                    : (side, station) => getConceptEdge(concept, side, station),
                junctionStation,
            ),
        [concept, junctionStation],
    );
    useResourceDisposal(plants, disposeResource);

    return (
        <>
            <mesh
                castShadow
                geometry={plants}
                material={miniatureMaterial}
                receiveShadow
            />
            {([-1, 1] as const).flatMap((side) =>
                HOUSE_STATIONS.map((station, index) => (
                    <mesh
                        key={`${side}:${station}`}
                        castShadow
                        dispose={null}
                        geometry={
                            getSceneryModel(
                                index % 2 === 0 ? 'family-house' : 'bungalow',
                                (index + side + 1) % 4,
                            ).levels[0]
                        }
                        material={miniatureMaterial}
                        position={[station, 0, side * HOUSE_DISTANCE]}
                        receiveShadow
                        // The front of a house faces negative z.
                        rotation-y={side === 1 ? 0 : Math.PI}
                    />
                )),
            )}
        </>
    );
}

function createPlants(
    getEdge: GetEdge,
    junctionStation: number | null,
): BufferGeometry {
    const isFree = (station: number): boolean =>
        junctionStation === null ||
        Math.abs(station - junctionStation) > JUNCTION_CLEARANCE;
    const getStations = (step: number): readonly number[] =>
        Array.from(
            { length: Math.floor((2 * SURROUNDINGS_END) / step) },
            (_, index) => (index + 0.5) * step - SURROUNDINGS_END,
        ).filter(isFree);

    return assembleModel(
        ([-1, 1] as const).flatMap((side) => {
            const getPlace = (station: number, setback: number): number =>
                side * (getEdge(side, station) + ROAD_SIDEWALK_WIDTH + setback);
            const trees = getStations(TREE_SPACING).flatMap((station, index) =>
                createTree(
                    station,
                    getPlace(station, TREE_SETBACK),
                    index % 5 === 2 ? 1 : 0,
                ),
            );
            const hedges = getStations(HEDGE_SEGMENT_LENGTH)
                // Every house has an opening for its path.
                .filter((station) =>
                    HOUSE_STATIONS.every(
                        (house) => Math.abs(station - house) > 0.4,
                    ),
                )
                .map((station) => {
                    const [start, end] = [-0.5, 0.5].map((share) =>
                        getPlace(
                            station + share * HEDGE_SEGMENT_LENGTH,
                            HEDGE_SETBACK,
                        ),
                    );

                    return createHedgeSegment(0)
                        .rotateY(-Math.atan2(end - start, HEDGE_SEGMENT_LENGTH))
                        .translate(station, 0, (start + end) / 2);
                });

            return [...trees, ...hedges];
        }),
    );
}
