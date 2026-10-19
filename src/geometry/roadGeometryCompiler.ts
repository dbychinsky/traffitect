import {
    areaTwice,
    difference,
    symmetricDifference,
    union,
    type IntegerPoint,
    type IntegerPolygon,
    type IntegerRegion,
} from '#/geometry/clipper2Adapter';
import {
    DEFAULT_CURVE_FLATTENING_ERROR,
    DEFAULT_CURVE_SUBDIVISION_DEPTH,
    validateCubicBezier,
} from '#/geometry/cubicBezier';
import {
    flattenCenterline,
    hasCenterlineOverlap,
    hasCenterlineSelfIntersection,
    intersectCenterlines,
    resolveCenterlineGeometry,
    type CenterlineGeometry,
} from '#/geometry/roadCenterlineGeometry';
import { triangulateRegion } from '#/geometry/roadGeometryTriangulation';
import type {
    CompiledJunction,
    CompiledRoadGeometry,
    CompiledSegmentGeometry,
    CompiledSegmentPiece,
    GeometryCompilationResult,
    GeometryDiagnostic,
    GeometryDiagnosticCode,
    LatticeFrame,
    RoadNetwork,
    RoadSegment,
    WorldPoint,
} from '#/geometry/roadGeometryTypes';

const SNAP_GRID = 1e-5;
const INTERSECTION_EPSILON = 1e-9;
const CURVE_GEOMETRY_OPTIONS = {
    flatteningError: DEFAULT_CURVE_FLATTENING_ERROR,
    maxSubdivisionDepth: DEFAULT_CURVE_SUBDIVISION_DEPTH,
} as const;

interface SegmentInput {
    readonly segment: RoadSegment;
    readonly start: WorldPoint;
    readonly end: WorldPoint;
    readonly width: number;
    readonly geometry: CenterlineGeometry;
}

interface SegmentIntersection {
    readonly segmentId: string;
    readonly parameter: number;
}

interface TopologyEvent {
    readonly key: string;
    readonly position: WorldPoint;
    readonly kind: CompiledJunction['kind'];
    readonly segmentIntersections: readonly SegmentIntersection[];
    readonly nodeId?: string;
}

interface TopologyBuild {
    readonly events: readonly TopologyEvent[];
    readonly diagnostics: readonly GeometryDiagnostic[];
}

/** Compiles a road network into one validated canonical pavement surface. */
export function compileRoadGeometry(
    network: RoadNetwork,
): GeometryCompilationResult {
    if (
        Object.keys(network.nodes).length === 0 &&
        Object.keys(network.segments).length === 0
    ) {
        return {
            status: 'valid',
            value: {
                frame: { anchorX: 0, anchorZ: 0 },
                required: { components: [] },
                produced: { components: [] },
                partitioned: { components: [] },
                triangles: [],
                segments: [],
                junctions: [],
                sourceToCompiled: [],
            },
            diagnostics: [],
        };
    }
    const inputDiagnostics = validateNetwork(network);
    if (hasErrors(inputDiagnostics)) {
        return rejected(inputDiagnostics);
    }
    const frame = createFrame(network);
    const segmentInputs = createSegmentInputs(network);
    const topology = buildTopology(network, segmentInputs, frame);
    if (hasErrors(topology.diagnostics)) {
        return rejected(topology.diagnostics);
    }
    const segments = compileSegments(
        segmentInputs,
        topology.events,
        network,
        frame,
    );
    if (!segments.ok) {
        return rejected([segments.diagnostic]);
    }
    const requiredCorridors = createRequiredCorridors(segmentInputs, frame);
    if (!requiredCorridors.ok) {
        return rejected([requiredCorridors.diagnostic]);
    }
    const sourceFeatureDiagnostics = validateSourceFeatures(
        requiredCorridors.value,
    );
    if (hasErrors(sourceFeatureDiagnostics)) {
        return rejected(sourceFeatureDiagnostics);
    }
    const required = union(requiredCorridors.value);
    if (!required.ok) {
        return rejected([
            booleanDiagnostic(required.error.code, required.error.message),
        ]);
    }
    const produced = union(segments.value.map((segment) => segment.corridor));
    if (!produced.ok) {
        return rejected([
            booleanDiagnostic(produced.error.code, produced.error.message),
        ]);
    }
    const coverageDiagnostics = validateCoverage(
        required.value,
        produced.value,
    );
    if (hasErrors(coverageDiagnostics)) {
        return rejected(coverageDiagnostics);
    }
    const triangulation = triangulateRegion(produced.value);
    if (!triangulation.ok) {
        return rejected([
            diagnostic('TRIANGULATION_FAILED', triangulation.error),
        ]);
    }
    const triangleDiagnostics = validateTriangles(
        produced.value,
        triangulation.value,
    );
    if (hasErrors(triangleDiagnostics)) {
        return rejected(triangleDiagnostics);
    }
    const partitioned = union(
        triangulation.value.map((triangle) => ({
            outer: triangle.vertices,
        })),
    );
    if (!partitioned.ok) {
        return rejected([
            booleanDiagnostic(
                partitioned.error.code,
                partitioned.error.message,
            ),
        ]);
    }
    const partitionDiagnostics = validatePartition(
        produced.value,
        partitioned.value,
    );
    if (hasErrors(partitionDiagnostics)) {
        return rejected(partitionDiagnostics);
    }
    const junctions = createJunctions(topology.events);
    const sourceToCompiled = segments.value.map((segment) => ({
        sourceSegmentId: segment.sourceSegmentId,
        pieceIds: segment.pieces.map((piece) => piece.pieceId),
    }));
    const geometry: CompiledRoadGeometry = {
        frame,
        required: required.value,
        produced: produced.value,
        partitioned: partitioned.value,
        triangles: triangulation.value,
        segments: segments.value,
        junctions,
        sourceToCompiled,
    };
    return {
        status: 'valid',
        value: geometry,
        diagnostics: [...inputDiagnostics, ...coverageDiagnostics],
    };
}

function validateNetwork(network: RoadNetwork): readonly GeometryDiagnostic[] {
    const diagnostics: GeometryDiagnostic[] = [];
    for (const node of Object.values(network.nodes)) {
        if (!isFinitePoint(node.position)) {
            diagnostics.push(
                diagnostic(
                    'INVALID_COORDINATE',
                    `Node '${node.id}' is not finite.`,
                    {
                        nodeIds: [node.id],
                    },
                ),
            );
        }
    }
    for (const segment of Object.values(network.segments)) {
        if (network.nodes[segment.startNodeId] === undefined) {
            diagnostics.push(
                diagnostic(
                    'UNKNOWN_NODE',
                    `Segment '${segment.id}' has no start node.`,
                    {
                        segmentIds: [segment.id],
                        nodeIds: [segment.startNodeId],
                    },
                ),
            );
        }
        if (network.nodes[segment.endNodeId] === undefined) {
            diagnostics.push(
                diagnostic(
                    `UNKNOWN_NODE`,
                    `Segment '${segment.id}' has no end node.`,
                    {
                        segmentIds: [segment.id],
                        nodeIds: [segment.endNodeId],
                    },
                ),
            );
        }
        const profile = network.profiles[segment.profileId];
        if (profile === undefined) {
            diagnostics.push(
                diagnostic(
                    'UNKNOWN_PROFILE',
                    `Segment '${segment.id}' has no profile.`,
                    {
                        segmentIds: [segment.id],
                    },
                ),
            );
        } else if (!Number.isFinite(profile.width) || profile.width <= 0) {
            diagnostics.push(
                diagnostic(
                    'INVALID_PROFILE',
                    `Profile '${profile.id}' has no positive width.`,
                    {
                        segmentIds: [segment.id],
                    },
                ),
            );
        }
        const startNode = network.nodes[segment.startNodeId];
        const endNode = network.nodes[segment.endNodeId];
        if (
            startNode !== undefined &&
            endNode !== undefined &&
            segment.geometry?.kind === 'cubic-bezier'
        ) {
            const curveValidation = validateCubicBezier({
                start: startNode.position,
                startControl: segment.geometry.startControl,
                endControl: segment.geometry.endControl,
                end: endNode.position,
            });
            if (!curveValidation.ok) {
                diagnostics.push(
                    diagnostic(
                        'INVALID_CURVE',
                        `Segment '${segment.id}' has invalid cubic geometry: ${curveValidation.error}.`,
                        { segmentIds: [segment.id] },
                    ),
                );
            }
            const geometry = resolveCenterlineGeometry(
                segment,
                startNode.position,
                endNode.position,
            );
            if (
                hasCenterlineSelfIntersection(geometry, CURVE_GEOMETRY_OPTIONS)
            ) {
                diagnostics.push(
                    diagnostic(
                        'INVALID_CURVE',
                        `Segment '${segment.id}' self-intersects.`,
                        { segmentIds: [segment.id] },
                    ),
                );
            }
        }
        if (
            startNode !== undefined &&
            endNode !== undefined &&
            Math.hypot(
                startNode.position.x - endNode.position.x,
                startNode.position.z - endNode.position.z,
            ) <= INTERSECTION_EPSILON
        ) {
            diagnostics.push(
                diagnostic(
                    'ZERO_LENGTH_SEGMENT',
                    `Segment '${segment.id}' has zero length.`,
                    {
                        segmentIds: [segment.id],
                    },
                ),
            );
        }
    }
    return diagnostics;
}

function createFrame(network: RoadNetwork): LatticeFrame {
    const positions = Object.values(network.nodes).flatMap((node) => {
        const controls = Object.values(network.segments)
            .filter(
                (segment) =>
                    segment.startNodeId === node.id ||
                    segment.endNodeId === node.id,
            )
            .flatMap((segment) =>
                segment.geometry?.kind === 'cubic-bezier'
                    ? [
                          segment.geometry.startControl,
                          segment.geometry.endControl,
                      ]
                    : [],
            );
        return [node.position, ...controls];
    });
    return {
        anchorX: Math.min(...positions.map((position) => position.x)),
        anchorZ: Math.min(...positions.map((position) => position.z)),
    };
}

function createSegmentInputs(network: RoadNetwork): readonly SegmentInput[] {
    return Object.values(network.segments)
        .sort((first, second) => compareIds(first.id, second.id))
        .map((segment) => ({
            segment,
            start: network.nodes[segment.startNodeId]!.position,
            end: network.nodes[segment.endNodeId]!.position,
            width: network.profiles[segment.profileId]!.width,
            geometry: resolveCenterlineGeometry(
                segment,
                network.nodes[segment.startNodeId]!.position,
                network.nodes[segment.endNodeId]!.position,
            ),
        }));
}

function buildTopology(
    network: RoadNetwork,
    segments: readonly SegmentInput[],
    frame: LatticeFrame,
): TopologyBuild {
    const diagnostics: GeometryDiagnostic[] = [];
    const events = new Map<string, TopologyEvent>();
    const segmentsByNode = collectSegmentsByNode(network);
    for (const [nodeId, segmentIds] of segmentsByNode) {
        if (segmentIds.length < 2) {
            continue;
        }
        const node = network.nodes[nodeId]!;
        events.set(`node:${nodeId}`, {
            key: `node:${nodeId}`,
            position: node.position,
            kind: 'endpoint',
            nodeId,
            segmentIntersections: segmentIds.map((segmentId) => ({
                segmentId,
                parameter: endpointParameter(
                    network.segments[segmentId]!,
                    nodeId,
                ),
            })),
        });
    }
    for (let firstIndex = 0; firstIndex < segments.length; firstIndex += 1) {
        for (
            let secondIndex = firstIndex + 1;
            secondIndex < segments.length;
            secondIndex += 1
        ) {
            const result = detectIntersections(
                segments[firstIndex]!,
                segments[secondIndex]!,
                frame,
            );
            if (!result.ok) {
                diagnostics.push(result.diagnostic);
                continue;
            }
            for (const intersection of result.value) {
                const mergeDiagnostic = mergeIntersectionEvent(
                    events,
                    intersection,
                );
                if (mergeDiagnostic !== undefined) {
                    diagnostics.push(mergeDiagnostic);
                }
            }
        }
    }
    return {
        events: [...events.values()].sort((first, second) =>
            first.key.localeCompare(second.key),
        ),
        diagnostics,
    };
}

function collectSegmentsByNode(
    network: RoadNetwork,
): ReadonlyMap<string, readonly string[]> {
    const segmentIdsByNode = new Map<string, string[]>();
    for (const segment of Object.values(network.segments)) {
        for (const nodeId of [segment.startNodeId, segment.endNodeId]) {
            const segmentIds = segmentIdsByNode.get(nodeId) ?? [];
            segmentIds.push(segment.id);
            segmentIdsByNode.set(nodeId, segmentIds);
        }
    }
    return new Map(
        [...segmentIdsByNode.entries()].map(([nodeId, segmentIds]) => [
            nodeId,
            segmentIds.sort(compareIds),
        ]),
    );
}

function endpointParameter(segment: RoadSegment, nodeId: string): number {
    return segment.startNodeId === nodeId ? 0 : 1;
}

function detectIntersection(
    first: SegmentInput,
    second: SegmentInput,
    frame: LatticeFrame,
):
    | { readonly ok: true; readonly value?: TopologyEvent }
    | { readonly ok: false; readonly diagnostic: GeometryDiagnostic } {
    const firstVector = vector(first.start, first.end);
    const secondVector = vector(second.start, second.end);
    const denominator = crossVector(firstVector, secondVector);
    const offset = vector(first.start, second.start);
    if (Math.abs(denominator) <= INTERSECTION_EPSILON) {
        if (
            Math.abs(crossVector(offset, firstVector)) <= INTERSECTION_EPSILON
        ) {
            if (segmentsOnlyTouchAtSharedEndpoint(first, second)) {
                return { ok: true };
            }
            if (!hasCollinearContact(first, second)) {
                return { ok: true };
            }
            if (!hasCollinearOverlap(first, second)) {
                return {
                    ok: false,
                    diagnostic: diagnostic(
                        'AMBIGUOUS_INTERSECTION',
                        'Two different source endpoints occupy the same collinear point.',
                        { segmentIds: [first.segment.id, second.segment.id] },
                    ),
                };
            }
            return {
                ok: false,
                diagnostic: diagnostic(
                    'UNSUPPORTED_PARALLEL_OVERLAP',
                    `Segments '${first.segment.id}' and '${second.segment.id}' overlap or are collinear.`,
                    { segmentIds: [first.segment.id, second.segment.id] },
                ),
            };
        }
        if (boundingBoxesOverlap(first, second)) {
            return {
                ok: false,
                diagnostic: diagnostic(
                    'AMBIGUOUS_INTERSECTION',
                    `Segments '${first.segment.id}' and '${second.segment.id}' are near-parallel in a shared area.`,
                    { segmentIds: [first.segment.id, second.segment.id] },
                ),
            };
        }
        if (sharesEndpoint(first.segment, second.segment)) {
            return { ok: true };
        }
        return { ok: true };
    }
    const firstParameter = crossVector(offset, secondVector) / denominator;
    const secondParameter = crossVector(offset, firstVector) / denominator;
    if (!isUnitInterval(firstParameter) || !isUnitInterval(secondParameter)) {
        return { ok: true };
    }
    const position = interpolate(first.start, first.end, firstParameter);
    const firstAtEndpoint = isEndpointParameter(firstParameter);
    const secondAtEndpoint = isEndpointParameter(secondParameter);
    if (firstAtEndpoint && secondAtEndpoint) {
        if (sharesEndpoint(first.segment, second.segment)) {
            return { ok: true };
        }
        return {
            ok: false,
            diagnostic: diagnostic(
                'AMBIGUOUS_INTERSECTION',
                'Two different source endpoints occupy the same crossing point.',
                {
                    segmentIds: [first.segment.id, second.segment.id],
                },
            ),
        };
    }
    const kind: CompiledJunction['kind'] =
        firstAtEndpoint || secondAtEndpoint ? 't-junction' : 'crossing';
    const latticePosition = toLatticePoint(position, frame);
    if (!latticePosition.ok) {
        return { ok: false, diagnostic: latticePosition.diagnostic };
    }
    return {
        ok: true,
        value: {
            key: `intersection:${latticePosition.value.x}:${latticePosition.value.z}`,
            position,
            kind,
            segmentIntersections: [
                { segmentId: first.segment.id, parameter: firstParameter },
                { segmentId: second.segment.id, parameter: secondParameter },
            ],
        },
    };
}

function detectIntersections(
    first: SegmentInput,
    second: SegmentInput,
    frame: LatticeFrame,
):
    | { readonly ok: true; readonly value: readonly TopologyEvent[] }
    | { readonly ok: false; readonly diagnostic: GeometryDiagnostic } {
    if (
        first.geometry.kind === 'cubic-bezier' ||
        second.geometry.kind === 'cubic-bezier'
    ) {
        return detectCurveIntersections(first, second, frame);
    }
    const result = detectIntersection(first, second, frame);
    return result.ok
        ? { ok: true, value: result.value === undefined ? [] : [result.value] }
        : result;
}

function detectCurveIntersections(
    first: SegmentInput,
    second: SegmentInput,
    frame: LatticeFrame,
):
    | { readonly ok: true; readonly value: readonly TopologyEvent[] }
    | { readonly ok: false; readonly diagnostic: GeometryDiagnostic } {
    const intersections = intersectCenterlines(
        first.geometry,
        second.geometry,
        CURVE_GEOMETRY_OPTIONS,
    );
    if (
        hasCenterlineOverlap(
            first.geometry,
            second.geometry,
            CURVE_GEOMETRY_OPTIONS,
        )
    ) {
        return {
            ok: false,
            diagnostic: diagnostic(
                'UNSUPPORTED_PARALLEL_OVERLAP',
                `Segments '${first.segment.id}' and '${second.segment.id}' overlap along their centerlines.`,
                { segmentIds: [first.segment.id, second.segment.id] },
            ),
        };
    }
    const events: TopologyEvent[] = [];
    for (const intersection of intersections) {
        const firstAtEndpoint = isEndpointParameter(
            intersection.firstParameter,
        );
        const secondAtEndpoint = isEndpointParameter(
            intersection.secondParameter,
        );
        if (firstAtEndpoint && secondAtEndpoint) {
            if (sharesEndpoint(first.segment, second.segment)) {
                continue;
            }
            return {
                ok: false,
                diagnostic: diagnostic(
                    'AMBIGUOUS_INTERSECTION',
                    'Two different source endpoints occupy the same crossing point.',
                    { segmentIds: [first.segment.id, second.segment.id] },
                ),
            };
        }
        const kind: CompiledJunction['kind'] =
            firstAtEndpoint || secondAtEndpoint ? 't-junction' : 'crossing';
        const latticePosition = toLatticePoint(intersection.position, frame);
        if (!latticePosition.ok) {
            return { ok: false, diagnostic: latticePosition.diagnostic };
        }
        events.push({
            key: `intersection:${latticePosition.value.x}:${latticePosition.value.z}`,
            position: intersection.position,
            kind,
            segmentIntersections: [
                {
                    segmentId: first.segment.id,
                    parameter: intersection.firstParameter,
                },
                {
                    segmentId: second.segment.id,
                    parameter: intersection.secondParameter,
                },
            ],
        });
    }
    return { ok: true, value: events };
}

function mergeIntersectionEvent(
    events: Map<string, TopologyEvent>,
    intersection: TopologyEvent,
): GeometryDiagnostic | undefined {
    const existing = events.get(intersection.key);
    if (existing === undefined) {
        events.set(intersection.key, intersection);
        return undefined;
    }
    if (!samePosition(existing.position, intersection.position)) {
        return diagnostic(
            'AMBIGUOUS_INTERSECTION',
            'Different centerline intersections collapse to one lattice coordinate.',
            {
                segmentIds: [
                    ...new Set([
                        ...existing.segmentIntersections.map(
                            (entry) => entry.segmentId,
                        ),
                        ...intersection.segmentIntersections.map(
                            (entry) => entry.segmentId,
                        ),
                    ]),
                ].sort(compareIds),
            },
        );
    }
    const segmentIntersections = new Map(
        existing.segmentIntersections.map((entry) => [entry.segmentId, entry]),
    );
    for (const entry of intersection.segmentIntersections) {
        segmentIntersections.set(entry.segmentId, entry);
    }
    events.set(intersection.key, {
        ...existing,
        kind:
            existing.kind === 'crossing' || intersection.kind === 'crossing'
                ? 'crossing'
                : existing.kind,
        segmentIntersections: [...segmentIntersections.values()].sort(
            (first, second) => compareIds(first.segmentId, second.segmentId),
        ),
    });
    return undefined;
}

function compileSegments(
    inputs: readonly SegmentInput[],
    events: readonly TopologyEvent[],
    network: RoadNetwork,
    frame: LatticeFrame,
):
    | { readonly ok: true; readonly value: readonly CompiledSegmentGeometry[] }
    | { readonly ok: false; readonly diagnostic: GeometryDiagnostic } {
    const compiled: CompiledSegmentGeometry[] = [];
    for (const input of inputs) {
        const corridor = createCorridor(input, frame);
        if (!corridor.ok) {
            return corridor;
        }
        const pieces = createPieces(input.segment, events, network);
        compiled.push({
            sourceSegmentId: input.segment.id,
            corridor: corridor.value,
            pieces,
        });
    }
    return { ok: true, value: compiled };
}

function createCorridor(
    input: SegmentInput,
    frame: LatticeFrame,
):
    | { readonly ok: true; readonly value: IntegerPolygon }
    | { readonly ok: false; readonly diagnostic: GeometryDiagnostic } {
    if (input.geometry.kind === 'cubic-bezier') {
        return createCurvedCorridor(input, frame);
    }
    const direction = vector(input.start, input.end);
    const length = Math.hypot(direction.x, direction.z);
    if (length <= INTERSECTION_EPSILON) {
        return {
            ok: false,
            diagnostic: diagnostic(
                'ZERO_LENGTH_SEGMENT',
                `Segment '${input.segment.id}' has zero length.`,
                { segmentIds: [input.segment.id] },
            ),
        };
    }
    const normal = {
        x: ((-direction.z / length) * input.width) / 2,
        z: ((direction.x / length) * input.width) / 2,
    };
    const corners = [
        add(input.start, { x: -normal.x, z: -normal.z }),
        add(input.end, { x: -normal.x, z: -normal.z }),
        add(input.end, normal),
        add(input.start, normal),
    ];
    const latticeCorners: IntegerPoint[] = [];
    for (const corner of corners) {
        const point = toLatticePoint(corner, frame);
        if (!point.ok) {
            return point;
        }
        latticeCorners.push(point.value);
    }
    if (signedAreaTwice(latticeCorners) === 0n) {
        return {
            ok: false,
            diagnostic: diagnostic(
                'DEGENERATE_CORRIDOR',
                `Segment '${input.segment.id}' collapses after lattice conversion.`,
                { segmentIds: [input.segment.id] },
            ),
        };
    }
    return { ok: true, value: { outer: latticeCorners } };
}

function createCurvedCorridor(
    input: SegmentInput,
    frame: LatticeFrame,
):
    | { readonly ok: true; readonly value: IntegerPolygon }
    | { readonly ok: false; readonly diagnostic: GeometryDiagnostic } {
    const samples = flattenCenterline(input.geometry, CURVE_GEOMETRY_OPTIONS);
    const halfWidth = input.width / 2;
    const left: IntegerPoint[] = [];
    const right: IntegerPoint[] = [];
    for (let index = 0; index < samples.length; index += 1) {
        const tangent = sampleTangent(samples, index);
        if (tangent === undefined) {
            return {
                ok: false,
                diagnostic: diagnostic(
                    'DEGENERATE_CORRIDOR',
                    `Segment '${input.segment.id}' has an unusable cubic tangent.`,
                    { segmentIds: [input.segment.id] },
                ),
            };
        }
        const normal = { x: -tangent.z, z: tangent.x };
        const sample = samples[index]!.position;
        const leftPoint = toLatticePoint(
            {
                x: sample.x + normal.x * halfWidth,
                z: sample.z + normal.z * halfWidth,
            },
            frame,
        );
        const rightPoint = toLatticePoint(
            {
                x: sample.x - normal.x * halfWidth,
                z: sample.z - normal.z * halfWidth,
            },
            frame,
        );
        if (!leftPoint.ok) {
            return { ok: false, diagnostic: leftPoint.diagnostic };
        }
        if (!rightPoint.ok) {
            return { ok: false, diagnostic: rightPoint.diagnostic };
        }
        left.push(leftPoint.value);
        right.push(rightPoint.value);
    }
    const outer = [...left, ...right.reverse()];
    if (signedAreaTwice(outer) === 0n) {
        return {
            ok: false,
            diagnostic: diagnostic(
                'DEGENERATE_CORRIDOR',
                `Segment '${input.segment.id}' collapses after cubic lattice conversion.`,
                { segmentIds: [input.segment.id] },
            ),
        };
    }
    const polygon: IntegerPolygon = { outer };
    const normalized = union([polygon]);
    if (!normalized.ok) {
        return {
            ok: false,
            diagnostic: booleanDiagnostic(
                normalized.error.code,
                normalized.error.message,
            ),
        };
    }
    if (normalized.value.components.length !== 1) {
        return {
            ok: false,
            diagnostic: diagnostic(
                'DEGENERATE_CORRIDOR',
                `Segment '${input.segment.id}' produced disconnected cubic corridor components.`,
                { segmentIds: [input.segment.id] },
            ),
        };
    }
    return { ok: true, value: normalized.value.components[0]! };
}

function sampleTangent(
    samples: readonly { readonly position: WorldPoint }[],
    index: number,
): WorldPoint | undefined {
    const previous = samples[Math.max(0, index - 1)]!.position;
    const next = samples[Math.min(samples.length - 1, index + 1)]!.position;
    const direction = vector(previous, next);
    const length = Math.hypot(direction.x, direction.z);
    return length <= INTERSECTION_EPSILON
        ? undefined
        : { x: direction.x / length, z: direction.z / length };
}

function createRequiredCorridors(
    inputs: readonly SegmentInput[],
    frame: LatticeFrame,
):
    | { readonly ok: true; readonly value: readonly IntegerPolygon[] }
    | { readonly ok: false; readonly diagnostic: GeometryDiagnostic } {
    const corridors: IntegerPolygon[] = [];
    for (const input of inputs) {
        const result = createCorridor(input, frame);
        if (!result.ok) {
            return result;
        }
        corridors.push(result.value);
    }
    return { ok: true, value: corridors };
}

function validateSourceFeatures(
    corridors: readonly IntegerPolygon[],
): readonly GeometryDiagnostic[] {
    const diagnostics: GeometryDiagnostic[] = [];
    for (const corridor of corridors) {
        const result = union([corridor]);
        if (!result.ok) {
            diagnostics.push(
                booleanDiagnostic(result.error.code, result.error.message),
            );
        }
    }
    return diagnostics;
}

function createPieces(
    segment: RoadSegment,
    events: readonly TopologyEvent[],
    network: RoadNetwork,
): readonly CompiledSegmentPiece[] {
    const parameters: {
        readonly parameter: number;
        readonly topologyId: string;
    }[] = [
        {
            parameter: 0,
            topologyId: endpointTopologyId(network, segment.startNodeId),
        },
        {
            parameter: 1,
            topologyId: endpointTopologyId(network, segment.endNodeId),
        },
    ];
    for (const event of events) {
        const intersection = event.segmentIntersections.find(
            (entry) => entry.segmentId === segment.id,
        );
        if (
            intersection !== undefined &&
            !isEndpointParameter(intersection.parameter)
        ) {
            parameters.push({
                parameter: intersection.parameter,
                topologyId: eventId(event),
            });
        }
    }
    const sortedParameters = parameters.sort(
        (first, second) => first.parameter - second.parameter,
    );
    const pieces: CompiledSegmentPiece[] = [];
    for (let index = 0; index < sortedParameters.length - 1; index += 1) {
        const start = sortedParameters[index]!;
        const end = sortedParameters[index + 1]!;
        if (end.parameter - start.parameter <= INTERSECTION_EPSILON) {
            continue;
        }
        pieces.push({
            pieceId: `${segment.id}#${pieces.length}`,
            sourceSegmentId: segment.id,
            startTopologyId: start.topologyId,
            endTopologyId: end.topologyId,
            startParameter: start.parameter,
            endParameter: end.parameter,
        });
    }
    return pieces;
}

function endpointTopologyId(network: RoadNetwork, nodeId: string): string {
    const degree = Object.values(network.segments).filter(
        (segment) =>
            segment.startNodeId === nodeId || segment.endNodeId === nodeId,
    ).length;
    return degree > 1 ? `junction-node-${nodeId}` : `node-${nodeId}`;
}

function createJunctions(
    events: readonly TopologyEvent[],
): readonly CompiledJunction[] {
    return events.map((event) => ({
        id: eventId(event),
        kind: event.kind,
        position: event.position,
        segmentIds: event.segmentIntersections
            .map((intersection) => intersection.segmentId)
            .sort(compareIds),
    }));
}

function eventId(event: TopologyEvent): string {
    if (event.nodeId !== undefined) {
        return `junction-node-${event.nodeId}`;
    }
    const segmentIds = event.segmentIntersections
        .map((intersection) => intersection.segmentId)
        .sort(compareIds)
        .join('--');
    return `${event.kind === 't-junction' ? 'junction-t' : 'junction-crossing'}-${segmentIds}`;
}

function validateCoverage(
    required: IntegerRegion,
    produced: IntegerRegion,
): readonly GeometryDiagnostic[] {
    const diagnostics: GeometryDiagnostic[] = [];
    const missing = difference(required.components, produced.components);
    const added = difference(produced.components, required.components);
    if (!missing.ok) {
        diagnostics.push(
            booleanDiagnostic(missing.error.code, missing.error.message),
        );
    } else if (areaTwice(missing.value) > 0n) {
        diagnostics.push(
            diagnostic(
                'COVERAGE_MISSING',
                'Produced pavement misses required coverage.',
                {
                    regionId: 'missing',
                    measure: latticeAreaWorld(missing.value),
                    polygons: missing.value.components,
                },
            ),
        );
    }
    if (!added.ok) {
        diagnostics.push(
            booleanDiagnostic(added.error.code, added.error.message),
        );
    } else if (areaTwice(added.value) > 0n) {
        diagnostics.push(
            diagnostic(
                'COVERAGE_ADDED',
                'Produced pavement exceeds required coverage.',
                {
                    regionId: 'added',
                    measure: latticeAreaWorld(added.value),
                    polygons: added.value.components,
                },
            ),
        );
    }
    return diagnostics;
}

function validateTriangles(
    produced: IntegerRegion,
    triangles: readonly {
        readonly vertices: readonly [IntegerPoint, IntegerPoint, IntegerPoint];
    }[],
): readonly GeometryDiagnostic[] {
    const diagnostics: GeometryDiagnostic[] = [];
    let triangleArea = 0n;
    for (const triangle of triangles) {
        const area = signedAreaTwice(triangle.vertices);
        if (area <= 0n) {
            diagnostics.push(
                diagnostic(
                    'DEGENERATE_TRIANGLE',
                    'Triangle has no positive counter-clockwise area.',
                ),
            );
        }
        triangleArea += area;
    }
    if (triangleArea !== areaTwice(produced)) {
        diagnostics.push(
            diagnostic(
                'TRIANGLE_AREA_MISMATCH',
                `Triangle area ${triangleArea} does not match surface area ${areaTwice(produced)}.`,
            ),
        );
    }
    return diagnostics;
}

function validatePartition(
    produced: IntegerRegion,
    partitioned: IntegerRegion,
): readonly GeometryDiagnostic[] {
    const producedMinusPartition = difference(
        produced.components,
        partitioned.components,
    );
    const partitionMinusProduced = difference(
        partitioned.components,
        produced.components,
    );
    const symmetric = symmetricDifference(
        produced.components,
        partitioned.components,
    );
    const diagnostics: GeometryDiagnostic[] = [];
    appendPartitionDifference(
        diagnostics,
        'PRODUCED - PARTITIONED',
        producedMinusPartition,
    );
    appendPartitionDifference(
        diagnostics,
        'PARTITIONED - PRODUCED',
        partitionMinusProduced,
    );
    appendPartitionDifference(diagnostics, 'symmetric difference', symmetric);
    return diagnostics;
}

function appendPartitionDifference(
    diagnostics: GeometryDiagnostic[],
    label: string,
    result:
        ReturnType<typeof difference> | ReturnType<typeof symmetricDifference>,
): void {
    if (!result.ok) {
        diagnostics.push(
            booleanDiagnostic(result.error.code, result.error.message),
        );
        return;
    }
    if (areaTwice(result.value) === 0n) {
        return;
    }
    diagnostics.push(
        diagnostic(
            'PARTITION_MISMATCH',
            `${label} contains positive-area geometry.`,
            {
                regionId: label,
                measure: latticeAreaWorld(result.value),
                polygons: result.value.components,
            },
        ),
    );
}

function booleanDiagnostic(
    code: 'INVALID_COORDINATE' | 'CLIPPER_FAILURE' | 'POSITIVE_AREA_LOST',
    message: string,
): GeometryDiagnostic {
    const diagnosticCode: GeometryDiagnosticCode =
        code === 'POSITIVE_AREA_LOST' ? code : 'BOOLEAN_FAILED';
    return diagnostic(diagnosticCode, message);
}

function diagnostic(
    code: GeometryDiagnosticCode,
    message: string,
    details: GeometryDiagnostic['subject'] & {
        readonly measure?: number;
        readonly polygons?: readonly IntegerPolygon[];
    } = {},
): GeometryDiagnostic {
    const { measure, polygons, ...subject } = details;
    return {
        code,
        severity: 'error',
        message,
        subject,
        measure,
        polygons,
    };
}

function rejected(
    diagnostics: readonly GeometryDiagnostic[],
): GeometryCompilationResult {
    return { status: 'rejected', diagnostics };
}

function hasErrors(diagnostics: readonly GeometryDiagnostic[]): boolean {
    return diagnostics.some((item) => item.severity === 'error');
}

function isFinitePoint(point: WorldPoint): boolean {
    return Number.isFinite(point.x) && Number.isFinite(point.z);
}

function vector(first: WorldPoint, second: WorldPoint): WorldPoint {
    return { x: second.x - first.x, z: second.z - first.z };
}

function add(first: WorldPoint, second: WorldPoint): WorldPoint {
    return { x: first.x + second.x, z: first.z + second.z };
}

function interpolate(
    first: WorldPoint,
    second: WorldPoint,
    parameter: number,
): WorldPoint {
    return {
        x: first.x + (second.x - first.x) * parameter,
        z: first.z + (second.z - first.z) * parameter,
    };
}

function crossVector(first: WorldPoint, second: WorldPoint): number {
    return first.x * second.z - first.z * second.x;
}

function sharesEndpoint(first: RoadSegment, second: RoadSegment): boolean {
    return (
        first.startNodeId === second.startNodeId ||
        first.startNodeId === second.endNodeId ||
        first.endNodeId === second.startNodeId ||
        first.endNodeId === second.endNodeId
    );
}

function segmentsOnlyTouchAtSharedEndpoint(
    first: SegmentInput,
    second: SegmentInput,
): boolean {
    const sharedNodeId = findSharedNodeId(first.segment, second.segment);
    if (sharedNodeId === undefined) {
        return false;
    }
    const sharedPosition =
        first.segment.startNodeId === sharedNodeId ? first.start : first.end;
    const firstOther =
        first.segment.startNodeId === sharedNodeId ? first.end : first.start;
    const secondOther =
        second.segment.startNodeId === sharedNodeId ? second.end : second.start;
    const firstDirection = vector(sharedPosition, firstOther);
    const secondDirection = vector(sharedPosition, secondOther);
    return (
        Math.abs(crossVector(firstDirection, secondDirection)) <=
            INTERSECTION_EPSILON &&
        dotVector(firstDirection, secondDirection) < 0
    );
}

function hasCollinearContact(
    first: SegmentInput,
    second: SegmentInput,
): boolean {
    return (
        rangesOverlap(
            first.start.x,
            first.end.x,
            second.start.x,
            second.end.x,
        ) &&
        rangesOverlap(first.start.z, first.end.z, second.start.z, second.end.z)
    );
}

function hasCollinearOverlap(
    first: SegmentInput,
    second: SegmentInput,
): boolean {
    const firstVector = vector(first.start, first.end);
    const useX = Math.abs(firstVector.x) >= Math.abs(firstVector.z);
    const firstMinimum = useX
        ? Math.min(first.start.x, first.end.x)
        : Math.min(first.start.z, first.end.z);
    const firstMaximum = useX
        ? Math.max(first.start.x, first.end.x)
        : Math.max(first.start.z, first.end.z);
    const secondMinimum = useX
        ? Math.min(second.start.x, second.end.x)
        : Math.min(second.start.z, second.end.z);
    const secondMaximum = useX
        ? Math.max(second.start.x, second.end.x)
        : Math.max(second.start.z, second.end.z);
    return (
        Math.min(firstMaximum, secondMaximum) -
            Math.max(firstMinimum, secondMinimum) >
        INTERSECTION_EPSILON
    );
}

function rangesOverlap(
    firstStart: number,
    firstEnd: number,
    secondStart: number,
    secondEnd: number,
): boolean {
    return (
        Math.max(
            Math.min(firstStart, firstEnd),
            Math.min(secondStart, secondEnd),
        ) <=
        Math.min(
            Math.max(firstStart, firstEnd),
            Math.max(secondStart, secondEnd),
        ) +
            INTERSECTION_EPSILON
    );
}

function boundingBoxesOverlap(
    first: SegmentInput,
    second: SegmentInput,
): boolean {
    return (
        rangesOverlap(
            first.start.x,
            first.end.x,
            second.start.x,
            second.end.x,
        ) &&
        rangesOverlap(first.start.z, first.end.z, second.start.z, second.end.z)
    );
}

function findSharedNodeId(
    first: RoadSegment,
    second: RoadSegment,
): string | undefined {
    return [first.startNodeId, first.endNodeId].find(
        (nodeId) =>
            nodeId === second.startNodeId || nodeId === second.endNodeId,
    );
}

function dotVector(first: WorldPoint, second: WorldPoint): number {
    return first.x * second.x + first.z * second.z;
}

function samePosition(first: WorldPoint, second: WorldPoint): boolean {
    return (
        Math.hypot(first.x - second.x, first.z - second.z) <=
        INTERSECTION_EPSILON
    );
}

function isUnitInterval(parameter: number): boolean {
    return (
        parameter >= -INTERSECTION_EPSILON &&
        parameter <= 1 + INTERSECTION_EPSILON
    );
}

function isEndpointParameter(parameter: number): boolean {
    return (
        Math.abs(parameter) <= INTERSECTION_EPSILON ||
        Math.abs(parameter - 1) <= INTERSECTION_EPSILON
    );
}

function toLatticePoint(
    point: WorldPoint,
    frame: LatticeFrame,
):
    | { readonly ok: true; readonly value: IntegerPoint }
    | { readonly ok: false; readonly diagnostic: GeometryDiagnostic } {
    const value: IntegerPoint = {
        x: Math.round((point.x - frame.anchorX) / SNAP_GRID),
        z: Math.round((point.z - frame.anchorZ) / SNAP_GRID),
    };
    if (!Number.isSafeInteger(value.x) || !Number.isSafeInteger(value.z)) {
        return {
            ok: false,
            diagnostic: diagnostic(
                'UNSAFE_LATTICE_COORDINATE',
                'A world point cannot be represented as a safe lattice integer.',
            ),
        };
    }
    return { ok: true, value };
}

function signedAreaTwice(points: readonly IntegerPoint[]): bigint {
    let area = 0n;
    for (let index = 0; index < points.length; index += 1) {
        const first = points[index]!;
        const second = points[(index + 1) % points.length]!;
        area += BigInt(first.x) * BigInt(second.z);
        area -= BigInt(second.x) * BigInt(first.z);
    }
    return area;
}

function latticeAreaWorld(region: IntegerRegion): number {
    return (Number(areaTwice(region)) * SNAP_GRID * SNAP_GRID) / 2;
}

function compareIds(first: string, second: string): number {
    return first.localeCompare(second);
}
