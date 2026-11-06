import type { RoadPoint } from '#/roads/model';

export const EXPERIMENT_ROAD_WIDTH: number = 1.25;
export const EXPERIMENT_MARKING_WIDTH: number = 0.08;
export const EXPERIMENT_MAX_OFFSET_RATIO: number = 0.8;
export const EXPERIMENT_TARGET_TRANSITION_LENGTH: number = 6;
export const EXPERIMENT_CIRCULAR_REFERENCE_RADIUS: number = 2.5;

const PROFILE_SAMPLE_COUNT: number = 64;
const LINE_SAMPLE_SPACING: number = 0.5;
const MINIMUM_TURN_ANGLE_RADIANS: number = 0.0001;
const MAXIMUM_TURN_ANGLE_RADIANS: number = Math.PI - 0.0001;
const GEOMETRY_EPSILON: number = 0.000001;

export type RoadGeometryModel = 'variable-curvature' | 'circular-reference';

export type RoadGeometryInvalidReason =
    | 'insufficient-points'
    | 'non-finite-point'
    | 'unsupported-turn'
    | 'insufficient-segment-length'
    | 'boundary-intersection'
    | 'degenerate-centerline';

export interface RoadGeometryMetrics {
    readonly maximumCurvature: number;
    readonly maximumOffsetRatio: number;
    readonly minimumBoundaryGap: number;
    readonly minimumSegmentLength: number;
    readonly transitionLengths: readonly number[];
}

export interface RoadBoundaryPair {
    readonly left: readonly RoadPoint[];
    readonly right: readonly RoadPoint[];
}

export interface RoadCenterlineSample {
    readonly point: RoadPoint;
    readonly tangent: RoadPoint;
}

export interface RoadTransitionSummary {
    readonly cornerIndex: number;
    readonly startPoint: RoadPoint;
    readonly endPoint: RoadPoint;
    readonly startTangent: RoadPoint;
    readonly endTangent: RoadPoint;
    readonly centerline: readonly RoadCenterlineSample[];
    readonly pavement: RoadBoundaryPair;
    readonly marking: RoadBoundaryPair;
    readonly length: number;
    readonly maximumCurvature: number;
}

export interface RoadSurfaceGeometry {
    readonly centerline: readonly RoadCenterlineSample[];
    readonly pavement: RoadBoundaryPair;
    readonly marking: RoadBoundaryPair;
}

export interface RoadConnectionGeometryInput {
    readonly previousPoint: RoadPoint;
    readonly cornerPoint: RoadPoint;
    readonly nextPoint: RoadPoint;
    readonly incomingClearance?: number;
    readonly outgoingClearance?: number;
}

export interface ValidRoadGeometry {
    readonly status: 'valid';
    readonly model: RoadGeometryModel;
    readonly centerline: readonly RoadCenterlineSample[];
    readonly pavement: RoadBoundaryPair;
    readonly marking: RoadBoundaryPair;
    readonly transitions: readonly RoadTransitionSummary[];
    readonly metrics: RoadGeometryMetrics;
}

export interface InvalidRoadGeometry {
    readonly status: 'invalid';
    readonly model: RoadGeometryModel;
    readonly reason: RoadGeometryInvalidReason;
    readonly metrics: RoadGeometryMetrics;
}

export type RoadGeometryResult = ValidRoadGeometry | InvalidRoadGeometry;

interface LocalTransitionSample {
    readonly x: number;
    readonly z: number;
    readonly heading: number;
}

interface TransitionPlan {
    readonly startPoint: RoadPoint;
    readonly endPoint: RoadPoint;
    readonly samples: readonly RoadCenterlineSample[];
    readonly startTrim: number;
    readonly endTrim: number;
    readonly length: number;
    readonly maximumCurvature: number;
}

interface CornerPlanCandidate {
    readonly cornerIndex: number;
    readonly maximumLength: number;
    readonly minimumLength: number;
    readonly transition: TransitionPlan;
}

interface ChainPlan {
    readonly transitions: readonly (TransitionPlan | null)[];
    readonly maximumCurvature: number;
    readonly transitionLengths: readonly number[];
}

/**
 * Builds a validated variable-curvature road geometry for an ordered chain.
 *
 * The transition uses a symmetric smoothstep heading profile. Its curvature
 * is zero at both straight-section joins and reaches one deterministic maximum.
 */
export function buildVariableCurvatureGeometry(
    points: readonly RoadPoint[],
): RoadGeometryResult {
    return buildRoadGeometry(points, 'variable-curvature');
}

/**
 * Builds a constant-curvature reference geometry for visual comparison only.
 *
 * This model is not used by the production road editor or by the variable
 * curvature resolver.
 */
export function buildCircularReferenceGeometry(
    points: readonly RoadPoint[],
): RoadGeometryResult {
    return buildRoadGeometry(points, 'circular-reference');
}

/**
 * Builds straight pavement and marking surfaces between two finite endpoints.
 */
export function buildStraightRoadSurfaceGeometry(
    startPoint: RoadPoint,
    endPoint: RoadPoint,
): RoadSurfaceGeometry | null {
    const distance: number = calculateDistance(startPoint, endPoint);

    if (
        !isFiniteRoadPoint(startPoint) ||
        !isFiniteRoadPoint(endPoint) ||
        distance <= GEOMETRY_EPSILON
    ) {
        return null;
    }

    const tangent: RoadPoint = {
        x: (endPoint.x - startPoint.x) / distance,
        z: (endPoint.z - startPoint.z) / distance,
    };
    const centerline: readonly RoadCenterlineSample[] = [
        { point: startPoint, tangent },
        { point: endPoint, tangent },
    ];

    return {
        centerline,
        pavement: buildBoundaries(centerline, EXPERIMENT_ROAD_WIDTH),
        marking: buildBoundaries(centerline, EXPERIMENT_MARKING_WIDTH),
    };
}

/**
 * Builds one local variable-curvature connection with optional clearance limits.
 * The supplied directions remain unchanged when a clearance is shortened.
 */
export function buildVariableCurvatureConnectionGeometry(
    input: RoadConnectionGeometryInput,
): RoadGeometryResult {
    const incomingDirection: RoadPoint = normalizeDirection(
        input.previousPoint,
        input.cornerPoint,
    );
    const outgoingDirection: RoadPoint = normalizeDirection(
        input.cornerPoint,
        input.nextPoint,
    );
    const incomingDistance: number = calculateDistance(
        input.previousPoint,
        input.cornerPoint,
    );
    const outgoingDistance: number = calculateDistance(
        input.cornerPoint,
        input.nextPoint,
    );
    const incomingClearance: number = Math.min(
        incomingDistance,
        input.incomingClearance ?? incomingDistance,
    );
    const outgoingClearance: number = Math.min(
        outgoingDistance,
        input.outgoingClearance ?? outgoingDistance,
    );
    const previousPoint: RoadPoint = {
        x: input.cornerPoint.x - incomingDirection.x * incomingClearance,
        z: input.cornerPoint.z - incomingDirection.z * incomingClearance,
    };
    const nextPoint: RoadPoint = {
        x: input.cornerPoint.x + outgoingDirection.x * outgoingClearance,
        z: input.cornerPoint.z + outgoingDirection.z * outgoingClearance,
    };

    return buildVariableCurvatureGeometry([
        previousPoint,
        input.cornerPoint,
        nextPoint,
    ]);
}

function buildRoadGeometry(
    points: readonly RoadPoint[],
    model: RoadGeometryModel,
): RoadGeometryResult {
    const emptyMetrics: RoadGeometryMetrics = createEmptyMetrics();

    if (points.length < 2) {
        return createInvalidGeometry(
            model,
            'insufficient-points',
            emptyMetrics,
        );
    }

    if (points.some((point) => !isFiniteRoadPoint(point))) {
        return createInvalidGeometry(model, 'non-finite-point', emptyMetrics);
    }

    const chainPlan: ChainPlan | RoadGeometryInvalidReason = createChainPlan(
        points,
        model,
    );

    if (typeof chainPlan === 'string') {
        return createInvalidGeometry(model, chainPlan, emptyMetrics);
    }

    const centerline: readonly RoadCenterlineSample[] = buildCenterline(
        points,
        chainPlan.transitions,
    );
    const pavement: RoadBoundaryPair = buildBoundaries(
        centerline,
        EXPERIMENT_ROAD_WIDTH,
    );
    const marking: RoadBoundaryPair = buildBoundaries(
        centerline,
        EXPERIMENT_MARKING_WIDTH,
    );
    const metrics: RoadGeometryMetrics = createMetrics(
        centerline,
        pavement,
        chainPlan,
    );

    if (!isValidRoadGeometry(centerline, pavement, metrics)) {
        return createInvalidGeometry(model, 'boundary-intersection', metrics);
    }

    return {
        status: 'valid',
        model,
        centerline,
        pavement,
        marking,
        transitions: chainPlan.transitions.flatMap((transition, cornerIndex) =>
            transition === null || transition.length <= 0
                ? []
                : [
                      {
                          cornerIndex,
                          startPoint: transition.startPoint,
                          endPoint: transition.endPoint,
                          startTangent: transition.samples[0].tangent,
                          endTangent: transition.samples.at(-1)!.tangent,
                          centerline: transition.samples,
                          pavement: buildBoundaries(
                              transition.samples,
                              EXPERIMENT_ROAD_WIDTH,
                          ),
                          marking: buildBoundaries(
                              transition.samples,
                              EXPERIMENT_MARKING_WIDTH,
                          ),
                          length: transition.length,
                          maximumCurvature: transition.maximumCurvature,
                      },
                  ],
        ),
        metrics,
    };
}

function createChainPlan(
    points: readonly RoadPoint[],
    model: RoadGeometryModel,
): ChainPlan | RoadGeometryInvalidReason {
    const candidates: Array<CornerPlanCandidate | null> = points.map(
        () => null,
    );

    for (
        let cornerIndex: number = 1;
        cornerIndex < points.length - 1;
        cornerIndex += 1
    ) {
        const candidate: CornerPlanCandidate | RoadGeometryInvalidReason =
            createCornerCandidate(points, cornerIndex, model);

        if (typeof candidate === 'string') {
            return candidate;
        }

        candidates[cornerIndex] = candidate;
    }

    const scaledCandidates: Array<CornerPlanCandidate | null> =
        scaleOverlappingPlans(points, candidates, model);

    for (const candidate of scaledCandidates) {
        if (
            candidate !== null &&
            candidate.transition.length + GEOMETRY_EPSILON <
                candidate.minimumLength
        ) {
            return 'insufficient-segment-length';
        }
    }

    const transitions: readonly (TransitionPlan | null)[] =
        scaledCandidates.map((candidate) => candidate?.transition ?? null);

    return {
        transitions,
        maximumCurvature: Math.max(
            0,
            ...transitions.map(
                (transition) => transition?.maximumCurvature ?? 0,
            ),
        ),
        transitionLengths: transitions
            .filter(
                (transition): transition is TransitionPlan =>
                    transition !== null,
            )
            .map((transition) => transition.length),
    };
}

function createCornerCandidate(
    points: readonly RoadPoint[],
    cornerIndex: number,
    model: RoadGeometryModel,
): CornerPlanCandidate | RoadGeometryInvalidReason {
    const previousPoint: RoadPoint = points[cornerIndex - 1];
    const cornerPoint: RoadPoint = points[cornerIndex];
    const nextPoint: RoadPoint = points[cornerIndex + 1];
    const incomingDirection: RoadPoint = normalizeDirection(
        previousPoint,
        cornerPoint,
    );
    const outgoingDirection: RoadPoint = normalizeDirection(
        cornerPoint,
        nextPoint,
    );

    if (incomingDirection.x === 0 && incomingDirection.z === 0) {
        return 'degenerate-centerline';
    }

    if (outgoingDirection.x === 0 && outgoingDirection.z === 0) {
        return 'degenerate-centerline';
    }

    const turnAngle: number = calculateSignedAngle(
        incomingDirection,
        outgoingDirection,
    );

    if (Math.abs(turnAngle) < MINIMUM_TURN_ANGLE_RADIANS) {
        return {
            cornerIndex,
            maximumLength: Number.POSITIVE_INFINITY,
            minimumLength: 0,
            transition: createStraightTransition(
                cornerPoint,
                incomingDirection,
            ),
        };
    }

    if (Math.abs(turnAngle) >= MAXIMUM_TURN_ANGLE_RADIANS) {
        return 'unsupported-turn';
    }

    const segmentLengths: readonly [number, number] = [
        calculateDistance(previousPoint, cornerPoint),
        calculateDistance(cornerPoint, nextPoint),
    ];
    const unitProfile: readonly LocalTransitionSample[] = createUnitProfile(
        turnAngle,
        model,
    );
    const unitTrim: readonly [number, number] | null = calculateUnitTrim(
        unitProfile,
        turnAngle,
        model,
    );

    if (unitTrim === null || unitTrim[0] <= 0 || unitTrim[1] <= 0) {
        return 'unsupported-turn';
    }

    const maximumLength: number = Math.min(
        segmentLengths[0] / unitTrim[0],
        segmentLengths[1] / unitTrim[1],
    );
    const minimumLength: number = calculateMinimumTransitionLength(
        turnAngle,
        model,
    );
    const desiredTransitionLength: number =
        model === 'circular-reference'
            ? EXPERIMENT_CIRCULAR_REFERENCE_RADIUS
            : EXPERIMENT_TARGET_TRANSITION_LENGTH;
    const transitionLength: number = Math.min(
        desiredTransitionLength,
        maximumLength,
    );

    if (transitionLength + GEOMETRY_EPSILON < minimumLength) {
        return 'insufficient-segment-length';
    }

    const transition: TransitionPlan | null = createTransitionPlan(
        cornerPoint,
        incomingDirection,
        turnAngle,
        transitionLength,
        unitProfile,
        unitTrim,
        model,
    );

    if (transition === null) {
        return 'degenerate-centerline';
    }

    return {
        cornerIndex,
        maximumLength,
        minimumLength,
        transition,
    };
}

function scaleOverlappingPlans(
    points: readonly RoadPoint[],
    candidates: readonly (CornerPlanCandidate | null)[],
    model: RoadGeometryModel,
): Array<CornerPlanCandidate | null> {
    const scaledCandidates: Array<CornerPlanCandidate | null> = [...candidates];

    for (let iteration: number = 0; iteration < 4; iteration += 1) {
        for (
            let segmentIndex: number = 0;
            segmentIndex < points.length - 1;
            segmentIndex += 1
        ) {
            const segmentLength: number = calculateDistance(
                points[segmentIndex],
                points[segmentIndex + 1],
            );
            const outgoingPlan: CornerPlanCandidate | null =
                scaledCandidates[segmentIndex];
            const incomingPlan: CornerPlanCandidate | null =
                scaledCandidates[segmentIndex + 1];
            const trimSum: number =
                (outgoingPlan?.transition.endTrim ?? 0) +
                (incomingPlan?.transition.startTrim ?? 0);

            if (trimSum <= segmentLength + GEOMETRY_EPSILON || trimSum === 0) {
                continue;
            }

            const scale: number = segmentLength / trimSum;

            if (outgoingPlan !== null) {
                scaledCandidates[segmentIndex] = scaleCandidate(
                    points,
                    outgoingPlan,
                    scale,
                    model,
                );
            }

            if (incomingPlan !== null) {
                scaledCandidates[segmentIndex + 1] = scaleCandidate(
                    points,
                    incomingPlan,
                    scale,
                    model,
                );
            }
        }
    }

    return scaledCandidates;
}

function scaleCandidate(
    points: readonly RoadPoint[],
    candidate: CornerPlanCandidate,
    scale: number,
    model: RoadGeometryModel,
): CornerPlanCandidate {
    const cornerIndex: number = candidate.cornerIndex;
    const previousPoint: RoadPoint = points[cornerIndex - 1];
    const cornerPoint: RoadPoint = points[cornerIndex];
    const incomingDirection: RoadPoint = normalizeDirection(
        previousPoint,
        cornerPoint,
    );
    const outgoingDirection: RoadPoint = normalizeDirection(
        cornerPoint,
        points[cornerIndex + 1],
    );
    const turnAngle: number = calculateSignedAngle(
        incomingDirection,
        outgoingDirection,
    );
    const unitProfile: readonly LocalTransitionSample[] = createUnitProfile(
        turnAngle,
        model,
    );
    const unitTrim: readonly [number, number] = calculateUnitTrim(
        unitProfile,
        turnAngle,
        model,
    )!;
    const transition: TransitionPlan = createTransitionPlan(
        cornerPoint,
        incomingDirection,
        turnAngle,
        candidate.transition.length * scale,
        unitProfile,
        unitTrim,
        model,
    )!;

    return { ...candidate, transition };
}

function createUnitProfile(
    turnAngle: number,
    model: RoadGeometryModel,
): readonly LocalTransitionSample[] {
    if (model === 'circular-reference') {
        return createUnitCircularProfile(turnAngle);
    }

    return createUnitVariableProfile(turnAngle);
}

function createUnitVariableProfile(
    turnAngle: number,
): readonly LocalTransitionSample[] {
    const samples: LocalTransitionSample[] = [{ x: 0, z: 0, heading: 0 }];
    const intervalLength: number = 1 / PROFILE_SAMPLE_COUNT;
    let x: number = 0;
    let z: number = 0;

    for (
        let sampleIndex: number = 1;
        sampleIndex <= PROFILE_SAMPLE_COUNT;
        sampleIndex += 1
    ) {
        const midpoint: number = (sampleIndex - 0.5) / PROFILE_SAMPLE_COUNT;
        const heading: number = calculateVariableHeading(turnAngle, midpoint);

        x += Math.cos(heading) * intervalLength;
        z += Math.sin(heading) * intervalLength;
        samples.push({
            x,
            z,
            heading: calculateVariableHeading(
                turnAngle,
                sampleIndex / PROFILE_SAMPLE_COUNT,
            ),
        });
    }

    return samples;
}

function createUnitCircularProfile(
    turnAngle: number,
): readonly LocalTransitionSample[] {
    const sign: number = Math.sign(turnAngle);
    const radius: number = 1;
    const tangentDistance: number = Math.tan(Math.abs(turnAngle) / 2);
    const centerX: number = -tangentDistance;
    const centerZ: number = sign * radius;
    const startAngle: number = Math.atan2(-centerZ, -tangentDistance - centerX);
    const samples: LocalTransitionSample[] = [];

    for (
        let sampleIndex: number = 0;
        sampleIndex <= PROFILE_SAMPLE_COUNT;
        sampleIndex += 1
    ) {
        const progress: number = sampleIndex / PROFILE_SAMPLE_COUNT;
        const angle: number = startAngle + turnAngle * progress;

        samples.push({
            x: centerX + Math.cos(angle) * radius,
            z: centerZ + Math.sin(angle) * radius,
            heading: angle + (sign * Math.PI) / 2,
        });
    }

    return samples;
}

function calculateUnitTrim(
    profile: readonly LocalTransitionSample[],
    turnAngle: number,
    model: RoadGeometryModel,
): readonly [number, number] | null {
    if (model === 'circular-reference') {
        const tangentDistance: number = Math.tan(Math.abs(turnAngle) / 2);
        return [tangentDistance, tangentDistance];
    }

    const endpoint: LocalTransitionSample = profile.at(-1)!;
    const sine: number = Math.sin(turnAngle);

    if (Math.abs(sine) < GEOMETRY_EPSILON) {
        return null;
    }

    const endTrim: number = endpoint.z / sine;
    const startTrim: number = endpoint.x - endTrim * Math.cos(turnAngle);

    return [startTrim, endTrim];
}

function calculateMinimumTransitionLength(
    turnAngle: number,
    model: RoadGeometryModel,
): number {
    if (model === 'circular-reference') {
        return EXPERIMENT_ROAD_WIDTH;
    }

    const halfWidth: number = EXPERIMENT_ROAD_WIDTH / 2;
    const maximumCurvatureAtUnitLength: number = 1.5 * Math.abs(turnAngle);

    return (
        (maximumCurvatureAtUnitLength * halfWidth) / EXPERIMENT_MAX_OFFSET_RATIO
    );
}

function createTransitionPlan(
    cornerPoint: RoadPoint,
    incomingDirection: RoadPoint,
    turnAngle: number,
    transitionLength: number,
    unitProfile: readonly LocalTransitionSample[],
    unitTrim: readonly [number, number],
    model: RoadGeometryModel,
): TransitionPlan | null {
    if (model === 'circular-reference') {
        return createCircularTransitionPlan(
            cornerPoint,
            incomingDirection,
            turnAngle,
            transitionLength,
            unitTrim,
        );
    }

    const startTrim: number = unitTrim[0] * transitionLength;
    const endTrim: number = unitTrim[1] * transitionLength;
    const incomingNormal: RoadPoint = {
        x: -incomingDirection.z,
        z: incomingDirection.x,
    };
    const scaledSamples: readonly RoadCenterlineSample[] = unitProfile.map(
        (sample) => {
            const localX: number = -startTrim + sample.x * transitionLength;
            const localZ: number = sample.z * transitionLength;
            const localTangent: RoadPoint = {
                x: Math.cos(sample.heading),
                z: Math.sin(sample.heading),
            };

            return {
                point: transformLocalPoint(
                    cornerPoint,
                    incomingDirection,
                    incomingNormal,
                    localX,
                    localZ,
                ),
                tangent: transformLocalDirection(
                    incomingDirection,
                    incomingNormal,
                    localTangent,
                ),
            };
        },
    );
    const startPoint: RoadPoint = scaledSamples[0].point;
    const endPoint: RoadPoint = scaledSamples.at(-1)!.point;
    const maximumCurvature: number =
        (1.5 * Math.abs(turnAngle)) / transitionLength;

    return {
        startPoint,
        endPoint,
        samples: scaledSamples,
        startTrim,
        endTrim,
        length: transitionLength,
        maximumCurvature,
    };
}

function createCircularTransitionPlan(
    cornerPoint: RoadPoint,
    incomingDirection: RoadPoint,
    turnAngle: number,
    transitionLength: number,
    unitTrim: readonly [number, number],
): TransitionPlan | null {
    const radius: number = transitionLength;
    const startTrim: number = unitTrim[0] * radius;
    const endTrim: number = unitTrim[1] * radius;
    const incomingNormal: RoadPoint = {
        x: -incomingDirection.z,
        z: incomingDirection.x,
    };
    const sign: number = Math.sign(turnAngle);
    const centerX: number = -startTrim;
    const centerZ: number = sign * radius;
    const startAngle: number = Math.atan2(-centerZ, -startTrim - centerX);
    const samples: RoadCenterlineSample[] = [];

    for (
        let sampleIndex: number = 0;
        sampleIndex <= PROFILE_SAMPLE_COUNT;
        sampleIndex += 1
    ) {
        const progress: number = sampleIndex / PROFILE_SAMPLE_COUNT;
        const angle: number = startAngle + turnAngle * progress;
        const localPoint: RoadPoint = {
            x: centerX + Math.cos(angle) * radius,
            z: centerZ + Math.sin(angle) * radius,
        };
        const localTangent: RoadPoint = {
            x: Math.cos(angle + (sign * Math.PI) / 2),
            z: Math.sin(angle + (sign * Math.PI) / 2),
        };

        samples.push({
            point: transformLocalPoint(
                cornerPoint,
                incomingDirection,
                incomingNormal,
                localPoint.x,
                localPoint.z,
            ),
            tangent: transformLocalDirection(
                incomingDirection,
                incomingNormal,
                localTangent,
            ),
        });
    }

    return {
        startPoint: samples[0].point,
        endPoint: samples.at(-1)!.point,
        samples,
        startTrim,
        endTrim,
        length: transitionLength,
        maximumCurvature: 1 / radius,
    };
}

function createStraightTransition(
    cornerPoint: RoadPoint,
    direction: RoadPoint,
): TransitionPlan {
    return {
        startPoint: cornerPoint,
        endPoint: cornerPoint,
        samples: [{ point: cornerPoint, tangent: direction }],
        startTrim: 0,
        endTrim: 0,
        length: 0,
        maximumCurvature: 0,
    };
}

function buildCenterline(
    points: readonly RoadPoint[],
    transitions: readonly (TransitionPlan | null)[],
): readonly RoadCenterlineSample[] {
    const centerline: RoadCenterlineSample[] = [];
    let cursor: RoadPoint = points[0];

    for (
        let cornerIndex: number = 1;
        cornerIndex < points.length - 1;
        cornerIndex += 1
    ) {
        const transition: TransitionPlan | null = transitions[cornerIndex];
        const targetPoint: RoadPoint =
            transition?.startPoint ?? points[cornerIndex];
        const incomingDirection: RoadPoint = normalizeDirection(
            points[cornerIndex - 1],
            points[cornerIndex],
        );

        appendLineSamples(
            centerline,
            cursor,
            targetPoint,
            incomingDirection,
            centerline.length === 0,
        );

        if (transition !== null) {
            appendSamples(centerline, transition.samples, true);
            cursor = transition.endPoint;
        } else {
            cursor = targetPoint;
        }
    }

    const finalDirection: RoadPoint = normalizeDirection(
        points[points.length - 2],
        points.at(-1)!,
    );
    appendLineSamples(
        centerline,
        cursor,
        points.at(-1)!,
        finalDirection,
        centerline.length === 0,
    );

    return centerline;
}

function appendLineSamples(
    targetSamples: RoadCenterlineSample[],
    fromPoint: RoadPoint,
    toPoint: RoadPoint,
    tangent: RoadPoint,
    includeStart: boolean,
): void {
    const distance: number = calculateDistance(fromPoint, toPoint);
    const sampleCount: number = Math.max(
        1,
        Math.ceil(distance / LINE_SAMPLE_SPACING),
    );
    const firstIndex: number = includeStart ? 0 : 1;

    for (
        let sampleIndex: number = firstIndex;
        sampleIndex <= sampleCount;
        sampleIndex += 1
    ) {
        const progress: number = sampleIndex / sampleCount;
        targetSamples.push({
            point: interpolatePoint(fromPoint, toPoint, progress),
            tangent,
        });
    }
}

function appendSamples(
    targetSamples: RoadCenterlineSample[],
    sourceSamples: readonly RoadCenterlineSample[],
    skipFirst: boolean,
): void {
    const firstIndex: number = skipFirst ? 1 : 0;
    targetSamples.push(...sourceSamples.slice(firstIndex));
}

function buildBoundaries(
    centerline: readonly RoadCenterlineSample[],
    width: number,
): RoadBoundaryPair {
    const halfWidth: number = width / 2;
    const left: RoadPoint[] = [];
    const right: RoadPoint[] = [];

    for (const sample of centerline) {
        const normal: RoadPoint = {
            x: -sample.tangent.z,
            z: sample.tangent.x,
        };

        left.push({
            x: sample.point.x + normal.x * halfWidth,
            z: sample.point.z + normal.z * halfWidth,
        });
        right.push({
            x: sample.point.x - normal.x * halfWidth,
            z: sample.point.z - normal.z * halfWidth,
        });
    }

    return { left, right };
}

function createMetrics(
    centerline: readonly RoadCenterlineSample[],
    pavement: RoadBoundaryPair,
    chainPlan: ChainPlan,
): RoadGeometryMetrics {
    let minimumBoundaryGap: number = Number.POSITIVE_INFINITY;
    let minimumSegmentLength: number = Number.POSITIVE_INFINITY;

    for (
        let sampleIndex: number = 0;
        sampleIndex < centerline.length;
        sampleIndex += 1
    ) {
        minimumBoundaryGap = Math.min(
            minimumBoundaryGap,
            calculateDistance(
                pavement.left[sampleIndex],
                pavement.right[sampleIndex],
            ),
        );

        if (sampleIndex > 0) {
            minimumSegmentLength = Math.min(
                minimumSegmentLength,
                calculateDistance(
                    centerline[sampleIndex - 1].point,
                    centerline[sampleIndex].point,
                ),
            );
        }
    }

    return {
        maximumCurvature: chainPlan.maximumCurvature,
        maximumOffsetRatio:
            (chainPlan.maximumCurvature * EXPERIMENT_ROAD_WIDTH) / 2,
        minimumBoundaryGap,
        minimumSegmentLength,
        transitionLengths: chainPlan.transitionLengths,
    };
}

function isValidRoadGeometry(
    centerline: readonly RoadCenterlineSample[],
    pavement: RoadBoundaryPair,
    metrics: RoadGeometryMetrics,
): boolean {
    return (
        centerline.length >= 2 &&
        metrics.minimumSegmentLength > GEOMETRY_EPSILON &&
        metrics.maximumOffsetRatio <=
            EXPERIMENT_MAX_OFFSET_RATIO + GEOMETRY_EPSILON &&
        metrics.minimumBoundaryGap >=
            EXPERIMENT_ROAD_WIDTH - GEOMETRY_EPSILON &&
        !hasPolylineSelfIntersection(pavement.left) &&
        !hasPolylineSelfIntersection(pavement.right) &&
        !hasBoundaryPairIntersection(pavement)
    );
}

function hasPolylineSelfIntersection(points: readonly RoadPoint[]): boolean {
    for (
        let firstIndex: number = 0;
        firstIndex < points.length - 1;
        firstIndex += 1
    ) {
        for (
            let secondIndex: number = firstIndex + 2;
            secondIndex < points.length - 1;
            secondIndex += 1
        ) {
            if (
                segmentsIntersect(
                    points[firstIndex],
                    points[firstIndex + 1],
                    points[secondIndex],
                    points[secondIndex + 1],
                )
            ) {
                return true;
            }
        }
    }

    return false;
}

function hasBoundaryPairIntersection(boundaries: RoadBoundaryPair): boolean {
    for (
        let leftIndex: number = 0;
        leftIndex < boundaries.left.length - 1;
        leftIndex += 1
    ) {
        for (
            let rightIndex: number = 0;
            rightIndex < boundaries.right.length - 1;
            rightIndex += 1
        ) {
            if (
                segmentsIntersect(
                    boundaries.left[leftIndex],
                    boundaries.left[leftIndex + 1],
                    boundaries.right[rightIndex],
                    boundaries.right[rightIndex + 1],
                )
            ) {
                return true;
            }
        }
    }

    return false;
}

function segmentsIntersect(
    firstStart: RoadPoint,
    firstEnd: RoadPoint,
    secondStart: RoadPoint,
    secondEnd: RoadPoint,
): boolean {
    const firstOrientation: number = orientation(
        firstStart,
        firstEnd,
        secondStart,
    );
    const secondOrientation: number = orientation(
        firstStart,
        firstEnd,
        secondEnd,
    );
    const thirdOrientation: number = orientation(
        secondStart,
        secondEnd,
        firstStart,
    );
    const fourthOrientation: number = orientation(
        secondStart,
        secondEnd,
        firstEnd,
    );

    return (
        firstOrientation * secondOrientation < -GEOMETRY_EPSILON &&
        thirdOrientation * fourthOrientation < -GEOMETRY_EPSILON
    );
}

function orientation(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
    thirdPoint: RoadPoint,
): number {
    return (
        (secondPoint.x - firstPoint.x) * (thirdPoint.z - firstPoint.z) -
        (secondPoint.z - firstPoint.z) * (thirdPoint.x - firstPoint.x)
    );
}

function createEmptyMetrics(): RoadGeometryMetrics {
    return {
        maximumCurvature: 0,
        maximumOffsetRatio: 0,
        minimumBoundaryGap: 0,
        minimumSegmentLength: 0,
        transitionLengths: [],
    };
}

function isFiniteRoadPoint(point: RoadPoint): boolean {
    return Number.isFinite(point.x) && Number.isFinite(point.z);
}

function createInvalidGeometry(
    model: RoadGeometryModel,
    reason: RoadGeometryInvalidReason,
    metrics: RoadGeometryMetrics,
): InvalidRoadGeometry {
    return { status: 'invalid', model, reason, metrics };
}

function calculateVariableHeading(turnAngle: number, progress: number): number {
    return turnAngle * progress * progress * (3 - 2 * progress);
}

function transformLocalPoint(
    origin: RoadPoint,
    direction: RoadPoint,
    normal: RoadPoint,
    localX: number,
    localZ: number,
): RoadPoint {
    return {
        x: origin.x + direction.x * localX + normal.x * localZ,
        z: origin.z + direction.z * localX + normal.z * localZ,
    };
}

function transformLocalDirection(
    direction: RoadPoint,
    normal: RoadPoint,
    localDirection: RoadPoint,
): RoadPoint {
    return {
        x: direction.x * localDirection.x + normal.x * localDirection.z,
        z: direction.z * localDirection.x + normal.z * localDirection.z,
    };
}

function interpolatePoint(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
    progress: number,
): RoadPoint {
    return {
        x: firstPoint.x + (secondPoint.x - firstPoint.x) * progress,
        z: firstPoint.z + (secondPoint.z - firstPoint.z) * progress,
    };
}

function normalizeDirection(
    fromPoint: RoadPoint,
    toPoint: RoadPoint,
): RoadPoint {
    const distance: number = calculateDistance(fromPoint, toPoint);

    if (distance <= GEOMETRY_EPSILON) {
        return { x: 0, z: 0 };
    }

    return {
        x: (toPoint.x - fromPoint.x) / distance,
        z: (toPoint.z - fromPoint.z) / distance,
    };
}

function calculateSignedAngle(
    firstDirection: RoadPoint,
    secondDirection: RoadPoint,
): number {
    return Math.atan2(
        firstDirection.x * secondDirection.z -
            firstDirection.z * secondDirection.x,
        firstDirection.x * secondDirection.x +
            firstDirection.z * secondDirection.z,
    );
}

function calculateDistance(
    firstPoint: RoadPoint,
    secondPoint: RoadPoint,
): number {
    return Math.hypot(
        secondPoint.x - firstPoint.x,
        secondPoint.z - firstPoint.z,
    );
}
