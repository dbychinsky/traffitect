import { BufferGeometry, DoubleSide, Float32BufferAttribute } from 'three';
import { Canvas } from '@react-three/fiber';
import { useMemo, useState, type ReactElement } from 'react';
import {
    buildCircularReferenceGeometry,
    buildVariableCurvatureGeometry,
    EXPERIMENT_ROAD_WIDTH,
    type RoadBoundaryPair,
    type RoadGeometryResult,
    type ValidRoadGeometry,
} from './geometry';
import {
    createRoadGeometryFixturePoints,
    ROAD_GEOMETRY_FIXTURES,
    type RoadGeometryFixture,
    type RoadGeometryLengthMode,
} from './fixtures';
import type { RoadPoint } from '#/roads/model';
import styles from './RoadGeometryExperiment.module.css';

const VARIABLE_COLOR: string = '#3e8fbd';
const CIRCULAR_COLOR: string = '#a25b55';
const MARKING_COLOR: string = '#d9c57f';
const INVALID_COLOR: string = '#c65c5c';

/**
 * Renders an isolated visual comparison of experimental road transitions.
 */
export function RoadGeometryExperiment(): ReactElement {
    const [selectedFixtureId, setSelectedFixtureId] = useState<string>(
        ROAD_GEOMETRY_FIXTURES[0].id,
    );
    const [lengthMode, setLengthMode] =
        useState<RoadGeometryLengthMode>('long');
    const selectedFixture: RoadGeometryFixture =
        ROAD_GEOMETRY_FIXTURES.find(
            (fixture) => fixture.id === selectedFixtureId,
        ) ?? ROAD_GEOMETRY_FIXTURES[0];
    const fixturePoints: readonly RoadPoint[] = useMemo(
        () => createRoadGeometryFixturePoints(selectedFixture, lengthMode),
        [selectedFixture, lengthMode],
    );
    const variableGeometry: RoadGeometryResult = useMemo(
        () => buildVariableCurvatureGeometry(fixturePoints),
        [fixturePoints],
    );
    const circularGeometry: RoadGeometryResult = useMemo(
        () => buildCircularReferenceGeometry(fixturePoints),
        [fixturePoints],
    );

    return (
        <main className={styles.root}>
            <section
                className={styles.toolbar}
                aria-labelledby="experiment-title"
            >
                <div>
                    <p className={styles.eyebrow}>M3.2 isolated prototype</p>
                    <h1 id="experiment-title">
                        Variable-curvature road geometry
                    </h1>
                    <p className={styles.description}>
                        The left panel uses the proposed variable-curvature
                        model. The right panel is a constant-curvature
                        reference.
                    </p>
                </div>
                <div className={styles.controls}>
                    <div className={styles.controlGroup}>
                        <span className={styles.controlLabel}>Fixture</span>
                        <div className={styles.buttonRow}>
                            {ROAD_GEOMETRY_FIXTURES.map((fixture) => (
                                <button
                                    className={
                                        fixture.id === selectedFixture.id
                                            ? styles.activeButton
                                            : styles.button
                                    }
                                    key={fixture.id}
                                    onClick={() =>
                                        setSelectedFixtureId(fixture.id)
                                    }
                                    type="button"
                                >
                                    {fixture.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className={styles.controlGroup}>
                        <span className={styles.controlLabel}>
                            Segment length
                        </span>
                        <div className={styles.buttonRow}>
                            {(['long', 'short'] as const).map((mode) => (
                                <button
                                    className={
                                        mode === lengthMode
                                            ? styles.activeButton
                                            : styles.button
                                    }
                                    key={mode}
                                    onClick={() => setLengthMode(mode)}
                                    type="button"
                                >
                                    {mode === 'long' ? 'Long: 12' : 'Short: 4'}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </section>
            <section
                className={styles.comparison}
                aria-label="Geometry comparison"
            >
                <ComparisonPanel
                    label="Variable curvature"
                    result={variableGeometry}
                />
                <ComparisonPanel
                    label="Circular reference"
                    result={circularGeometry}
                />
            </section>
            <div className={styles.canvasLayer}>
                <Canvas
                    orthographic
                    camera={{
                        bottom: -20,
                        far: 140,
                        left: -32,
                        near: 0.1,
                        position: [0, 40, 0],
                        right: 32,
                        top: 20,
                        zoom: 0.5,
                    }}
                >
                    <color attach="background" args={['#18232d']} />
                    <mesh rotation-x={-Math.PI / 2} position-y={-0.04}>
                        <planeGeometry args={[80, 80]} />
                        <meshBasicMaterial color="#25343f" />
                    </mesh>
                    <ComparisonRoad
                        color={VARIABLE_COLOR}
                        result={variableGeometry}
                        xOffset={-15}
                    />
                    <ComparisonRoad
                        color={CIRCULAR_COLOR}
                        result={circularGeometry}
                        xOffset={15}
                    />
                </Canvas>
            </div>
        </main>
    );
}

interface ComparisonPanelProps {
    readonly label: string;
    readonly result: RoadGeometryResult;
}

function ComparisonPanel({
    label,
    result,
}: ComparisonPanelProps): ReactElement {
    return (
        <article className={styles.panel}>
            <h2
                className={
                    result.model === 'variable-curvature'
                        ? styles.variableTitle
                        : styles.circularTitle
                }
            >
                {label}
            </h2>
            <GeometryResultSummary result={result} />
        </article>
    );
}

interface GeometryResultSummaryProps {
    readonly result: RoadGeometryResult;
}

function GeometryResultSummary({
    result,
}: GeometryResultSummaryProps): ReactElement {
    if (result.status === 'invalid') {
        return (
            <p className={styles.invalidSummary}>INVALID: {result.reason}</p>
        );
    }

    return (
        <dl className={styles.metrics}>
            <div>
                <dt>Max curvature</dt>
                <dd>{result.metrics.maximumCurvature.toFixed(3)}</dd>
            </div>
            <div>
                <dt>Offset ratio</dt>
                <dd>{result.metrics.maximumOffsetRatio.toFixed(3)}</dd>
            </div>
            <div>
                <dt>Min boundary gap</dt>
                <dd>{result.metrics.minimumBoundaryGap.toFixed(3)}</dd>
            </div>
        </dl>
    );
}

interface ComparisonRoadProps {
    readonly color: string;
    readonly result: RoadGeometryResult;
    readonly xOffset: number;
}

function ComparisonRoad({
    color,
    result,
    xOffset,
}: ComparisonRoadProps): ReactElement {
    const center: RoadPoint = getGeometryCenter(result);

    return (
        <group position={[xOffset - center.x, 0, -center.z]}>
            {result.status === 'valid' ? (
                <RoadSurface color={color} geometry={result} />
            ) : (
                <InvalidGeometryMarker color={INVALID_COLOR} point={center} />
            )}
        </group>
    );
}

interface RoadSurfaceProps {
    readonly color: string;
    readonly geometry: ValidRoadGeometry;
}

function RoadSurface({ color, geometry }: RoadSurfaceProps): ReactElement {
    const pavementGeometry: BufferGeometry = useMemo(
        () => createRibbonGeometry(geometry.pavement),
        [geometry.pavement],
    );
    const markingGeometry: BufferGeometry = useMemo(
        () => createRibbonGeometry(geometry.marking),
        [geometry.marking],
    );
    const firstPoint: RoadPoint = geometry.centerline[0].point;
    const lastPoint: RoadPoint = geometry.centerline.at(-1)!.point;

    return (
        <group>
            <mesh geometry={pavementGeometry} position-y={0.02}>
                <meshBasicMaterial color={color} side={DoubleSide} />
            </mesh>
            <mesh geometry={markingGeometry} position-y={0.035}>
                <meshBasicMaterial color={MARKING_COLOR} side={DoubleSide} />
            </mesh>
            <RoadCap color={color} point={firstPoint} />
            <RoadCap color={color} point={lastPoint} />
        </group>
    );
}

interface RoadCapProps {
    readonly color: string;
    readonly point: RoadPoint;
}

function RoadCap({ color, point }: RoadCapProps): ReactElement {
    return (
        <mesh position={[point.x, 0.02, point.z]} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[EXPERIMENT_ROAD_WIDTH / 2, 24]} />
            <meshBasicMaterial color={color} side={DoubleSide} />
        </mesh>
    );
}

interface InvalidGeometryMarkerProps {
    readonly color: string;
    readonly point: RoadPoint;
}

function InvalidGeometryMarker({
    color,
    point,
}: InvalidGeometryMarkerProps): ReactElement {
    return (
        <mesh position={[point.x, 0.04, point.z]} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.8, 1, 4]} />
            <meshBasicMaterial color={color} side={DoubleSide} />
        </mesh>
    );
}

function createRibbonGeometry(boundaries: RoadBoundaryPair): BufferGeometry {
    const geometry: BufferGeometry = new BufferGeometry();
    const positions: number[] = [];
    const indices: number[] = [];

    for (
        let pointIndex: number = 0;
        pointIndex < boundaries.left.length;
        pointIndex += 1
    ) {
        const leftPoint: RoadPoint = boundaries.left[pointIndex];
        const rightPoint: RoadPoint = boundaries.right[pointIndex];

        positions.push(leftPoint.x, 0, leftPoint.z);
        positions.push(rightPoint.x, 0, rightPoint.z);
    }

    for (
        let pointIndex: number = 0;
        pointIndex < boundaries.left.length - 1;
        pointIndex += 1
    ) {
        const leftCurrent: number = pointIndex * 2;
        const rightCurrent: number = leftCurrent + 1;
        const leftNext: number = leftCurrent + 2;
        const rightNext: number = leftCurrent + 3;

        indices.push(leftCurrent, rightCurrent, leftNext);
        indices.push(rightCurrent, rightNext, leftNext);
    }

    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    return geometry;
}

function getGeometryCenter(result: RoadGeometryResult): RoadPoint {
    if (result.status === 'valid') {
        return getCenterlineCenter(
            result.centerline.map((sample) => sample.point),
        );
    }

    return { x: 0, z: 0 };
}

function getCenterlineCenter(points: readonly RoadPoint[]): RoadPoint {
    const bounds = points.reduce(
        (currentBounds, point) => ({
            minX: Math.min(currentBounds.minX, point.x),
            maxX: Math.max(currentBounds.maxX, point.x),
            minZ: Math.min(currentBounds.minZ, point.z),
            maxZ: Math.max(currentBounds.maxZ, point.z),
        }),
        {
            minX: Number.POSITIVE_INFINITY,
            maxX: Number.NEGATIVE_INFINITY,
            minZ: Number.POSITIVE_INFINITY,
            maxZ: Number.NEGATIVE_INFINITY,
        },
    );

    return {
        x: (bounds.minX + bounds.maxX) / 2,
        z: (bounds.minZ + bounds.maxZ) / 2,
    };
}
