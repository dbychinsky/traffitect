import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';
import {
    calculateCenterlineLength,
    evaluateCenterline,
    hasCenterlineSelfIntersection,
    resolveCenterlineGeometry,
    tangentOfCenterline,
} from '#/geometry/roadCenterlineGeometry';
import {
    createCurveFromControlPoint,
    splitCubicBezier,
    type CubicBezierCurve,
} from '#/geometry/cubicBezier';
import { ROAD_INTERIOR_SNAP_PARAMETER_MARGIN } from '#/editor/roadEndpointSnapping';
import type {
    GeometryCompilationResult,
    GeometryDiagnostic,
    RoadNetwork,
    WorldPoint,
} from '#/geometry/roadGeometryTypes';

const POSITION_EPSILON = 1e-6;
export const ROAD_ANGLE_ASSIST_TOLERANCE_DEGREES = 7.5;
const MIN_SMOOTH_HANDLE_RATIO = 0.05;
const MAX_SMOOTH_HANDLE_RATIO = 0.5;

export interface ConstructionEndpoint {
    readonly position: WorldPoint;
    readonly nodeId?: string;
    readonly join?: {
        readonly segmentId: string;
        readonly parameter: number;
    };
}

/** Identifies which Curve construction point produced an angular cue. */
export type RoadAngleAssistanceStage =
    'straight' | 'curve-control' | 'curve-end';

/** Describes the tangent and cardinal direction used by construction assistance. */
export interface RoadAngleAssistance {
    readonly anchor: WorldPoint;
    readonly pivot: WorldPoint;
    readonly pointer: WorldPoint;
    readonly position: WorldPoint;
    readonly tangent: WorldPoint;
    readonly currentTangent: WorldPoint;
    readonly angle: number;
    readonly stage: RoadAngleAssistanceStage;
}

export type ReplacedRoadSegments = Readonly<
    Record<string, readonly [string, string]>
>;

/** Source geometry selected for a newly constructed road. */
export type RoadConstructionGeometry =
    | { readonly kind: 'straight' }
    | {
          readonly kind: 'cubic-bezier';
          readonly startControl: WorldPoint;
          readonly endControl: WorldPoint;
      };

/** Creates an editor candidate with one source segment removed. */
export function createRoadDeletionCandidate(
    network: RoadNetwork,
    segmentId: string,
): RoadNetwork {
    const segments = { ...network.segments };
    const segment = segments[segmentId];
    if (segment === undefined) {
        return network;
    }
    delete segments[segmentId];
    const referencedNodeIds = new Set(
        Object.values(segments).flatMap((item) => [
            item.startNodeId,
            item.endNodeId,
        ]),
    );
    const nodes = Object.fromEntries(
        Object.values(network.nodes)
            .filter((node) => referencedNodeIds.has(node.id))
            .map((node) => [node.id, node]),
    );
    return { ...network, nodes, segments };
}

/** Creates an editor candidate with one source profile changed. */
export function createRoadProfileCandidate(
    network: RoadNetwork,
    segmentId: string,
    profileId: string,
): RoadNetwork {
    const segment = network.segments[segmentId];
    if (segment === undefined) {
        return network;
    }
    return {
        ...network,
        segments: {
            ...network.segments,
            [segmentId]: { ...segment, profileId },
        },
    };
}

export type RoadTransactionResult =
    | {
          readonly status: 'valid';
          readonly candidate: RoadNetwork;
          readonly compilation: Extract<
              GeometryCompilationResult,
              { readonly status: 'valid' }
          >;
          readonly replacedSegments: ReplacedRoadSegments;
      }
    | {
          readonly status: 'rejected';
          readonly candidate: RoadNetwork;
          readonly diagnostics: readonly GeometryDiagnostic[];
      };

/** Reuses an existing endpoint only when the supplied world point is exactly coincident. */
export function snapConstructionEndpoint(
    network: RoadNetwork,
    point: WorldPoint,
): ConstructionEndpoint {
    const node = Object.values(network.nodes)
        .filter((candidate) => isReferencedEndpoint(network, candidate.id))
        .filter((candidate) => samePosition(candidate.position, point))
        .sort((first, second) => first.id.localeCompare(second.id))[0];
    return node === undefined
        ? { position: point }
        : { position: node.position, nodeId: node.id };
}

/** Calculates a tangent-relative cardinal endpoint correction when available. */
export function getRoadAngleAssistance(
    network: RoadNetwork,
    anchor: ConstructionEndpoint,
    point: WorldPoint,
): RoadAngleAssistance | undefined {
    const tangents = resolveAnchorTangents(network, anchor);
    if (tangents.length === 0) {
        return undefined;
    }
    const delta = {
        x: point.x - anchor.position.x,
        z: point.z - anchor.position.z,
    };
    const length = Math.hypot(delta.x, delta.z);
    if (length <= POSITION_EPSILON) {
        return undefined;
    }
    const currentTangent = normalizeDirection(delta);
    if (currentTangent === undefined) {
        return undefined;
    }
    const nearest = findNearestCardinalAngle(tangents, currentTangent);
    if (nearest === undefined) {
        return undefined;
    }
    return {
        anchor: anchor.position,
        pivot: anchor.position,
        pointer: point,
        position: {
            x: anchor.position.x + Math.cos(nearest.angle) * length,
            z: anchor.position.z + Math.sin(nearest.angle) * length,
        },
        tangent: nearest.tangent,
        currentTangent,
        angle: nearest.angle,
        stage: 'straight',
    };
}

/** Calculates angular assistance from the actual editable tangent of a Curve. */
export function getRoadCurveAngleAssistance(
    network: RoadNetwork,
    anchor: ConstructionEndpoint,
    controlPoint: WorldPoint,
    endPoint: WorldPoint,
    stage: Exclude<RoadAngleAssistanceStage, 'straight'>,
): RoadAngleAssistance | undefined {
    const tangents = resolveAnchorTangents(network, anchor);
    if (tangents.length === 0) {
        return undefined;
    }
    const curve = createCurveFromControlPoint(
        anchor.position,
        controlPoint,
        endPoint,
    );
    const parameter = stage === 'curve-control' ? 0 : 1;
    const currentTangent = tangentOfCenterline(
        { kind: 'cubic-bezier', curve },
        parameter,
    );
    if (currentTangent === undefined) {
        return undefined;
    }
    const nearest = findNearestCardinalAngle(tangents, currentTangent);
    if (nearest === undefined) {
        return undefined;
    }
    const pivot = stage === 'curve-control' ? anchor.position : controlPoint;
    const point = stage === 'curve-control' ? controlPoint : endPoint;
    const length = distanceBetween(pivot, point);
    if (length <= POSITION_EPSILON) {
        return undefined;
    }
    return {
        anchor: anchor.position,
        pivot,
        pointer: point,
        position: {
            x: pivot.x + Math.cos(nearest.angle) * length,
            z: pivot.z + Math.sin(nearest.angle) * length,
        },
        tangent: nearest.tangent,
        currentTangent,
        angle: nearest.angle,
        stage,
    };
}

/** Aligns a free endpoint to a nearby straight or right-angle continuation. */
export function applyRoadAngleAssistance(
    network: RoadNetwork,
    anchor: ConstructionEndpoint,
    point: WorldPoint,
): WorldPoint {
    return getRoadAngleAssistance(network, anchor, point)?.position ?? point;
}

/** Aligns one new cubic handle with an existing endpoint continuation tangent. */
export function applyRoadTangentAssistance(
    network: RoadNetwork,
    curve: CubicBezierCurve,
    endpoint: ConstructionEndpoint,
    side: 'start' | 'end',
): CubicBezierCurve {
    if (endpoint.nodeId === undefined && endpoint.join === undefined) {
        return curve;
    }
    const connectedSegments =
        endpoint.join === undefined
            ? Object.values(network.segments).filter(
                  (segment) =>
                      segment.startNodeId === endpoint.nodeId ||
                      segment.endNodeId === endpoint.nodeId,
              )
            : [network.segments[endpoint.join.segmentId]].filter(
                  (segment): segment is RoadNetwork['segments'][string] =>
                      segment !== undefined,
              );
    if (
        connectedSegments.length === 0 ||
        (endpoint.join === undefined && connectedSegments.length > 2)
    ) {
        return curve;
    }
    const currentTangent = tangentOfCenterline(
        { kind: 'cubic-bezier', curve },
        side === 'start' ? 0 : 1,
    );
    if (currentTangent === undefined) {
        return curve;
    }
    const continuationTangent = chooseContinuationTangent(
        network,
        endpoint,
        currentTangent,
    );
    if (continuationTangent === undefined) {
        return curve;
    }
    const chordLength = distanceBetween(curve.start, curve.end);
    if (chordLength <= POSITION_EPSILON) {
        return curve;
    }
    const existingHandleLength =
        side === 'start'
            ? distanceBetween(curve.start, curve.startControl)
            : distanceBetween(curve.end, curve.endControl);
    const handleLength = clamp(
        existingHandleLength > POSITION_EPSILON
            ? existingHandleLength
            : chordLength / 3,
        chordLength * MIN_SMOOTH_HANDLE_RATIO,
        chordLength * MAX_SMOOTH_HANDLE_RATIO,
    );
    const handle =
        side === 'start'
            ? addScaled(curve.start, continuationTangent, handleLength)
            : addScaled(curve.end, continuationTangent, -handleLength);
    return side === 'start'
        ? { ...curve, startControl: handle }
        : { ...curve, endControl: handle };
}

/** Builds the cubic source curve shared by preview and committed construction. */
export function createRoadCubicCurve(
    network: RoadNetwork,
    start: ConstructionEndpoint,
    controlPoint: WorldPoint,
    end: ConstructionEndpoint,
    smoothContinuation: boolean,
): CubicBezierCurve {
    const curve = createCurveFromControlPoint(
        start.position,
        controlPoint,
        end.position,
    );
    if (!smoothContinuation) {
        return curve;
    }
    const startSmoothed = applyRoadTangentAssistance(
        network,
        curve,
        start,
        'start',
    );
    const smoothed = applyRoadTangentAssistance(
        network,
        startSmoothed,
        end,
        'end',
    );
    return hasCenterlineSelfIntersection({
        kind: 'cubic-bezier',
        curve: smoothed,
    })
        ? curve
        : smoothed;
}

/** Compiles one candidate road and returns an atomic publish decision. */
export function transactRoadConstruction(
    network: RoadNetwork,
    start: ConstructionEndpoint,
    endPoint: WorldPoint | ConstructionEndpoint,
    profileId: string,
    geometry: RoadConstructionGeometry = { kind: 'straight' },
): RoadTransactionResult {
    const end: ConstructionEndpoint = isConstructionEndpoint(endPoint)
        ? endPoint
        : { position: endPoint };
    const topology = createCandidate(network, start, end, profileId, geometry);
    if (topology.status === 'rejected') {
        return topology;
    }
    const { candidate, resolvedStart, resolvedEnd, replacedSegments } =
        topology;
    const duplicateDiagnostic = findDuplicateDiagnostic(
        network,
        resolvedStart,
        resolvedEnd,
        profileId,
    );
    if (duplicateDiagnostic !== undefined) {
        return {
            status: 'rejected',
            candidate,
            diagnostics: [duplicateDiagnostic],
        };
    }
    const compilation = compileRoadGeometry(candidate);
    if (compilation.status === 'rejected') {
        return {
            status: 'rejected',
            candidate,
            diagnostics: compilation.diagnostics,
        };
    }
    return { status: 'valid', candidate, compilation, replacedSegments };
}

type CandidateResult =
    | {
          readonly status: 'valid';
          readonly candidate: RoadNetwork;
          readonly resolvedStart: ConstructionEndpoint;
          readonly resolvedEnd: ConstructionEndpoint;
          readonly replacedSegments: ReplacedRoadSegments;
      }
    | Extract<RoadTransactionResult, { readonly status: 'rejected' }>;

function createCandidate(
    network: RoadNetwork,
    start: ConstructionEndpoint,
    end: ConstructionEndpoint,
    profileId: string,
    geometry: RoadConstructionGeometry,
): CandidateResult {
    const nodes: Record<string, RoadNetwork['nodes'][string]> = {
        ...network.nodes,
    };
    const segments: Record<string, RoadNetwork['segments'][string]> = {
        ...network.segments,
    };
    const joins = [start, end].filter(
        (endpoint) => endpoint.join !== undefined,
    );
    const joinSegmentIds = joins.map((endpoint) => endpoint.join!.segmentId);
    if (new Set(joinSegmentIds).size !== joinSegmentIds.length) {
        return {
            status: 'rejected',
            candidate: network,
            diagnostics: [
                createInvalidSnapDiagnostic(
                    'A road cannot join the same target segment twice.',
                ),
            ],
        };
    }
    const replacedSegments: Record<string, readonly [string, string]> = {};
    const resolvedEndpoints = new Map<
        ConstructionEndpoint,
        ConstructionEndpoint
    >();
    for (const endpoint of [start, end]) {
        if (endpoint.join === undefined) {
            resolvedEndpoints.set(endpoint, endpoint);
            continue;
        }
        const split = splitTargetSegment(
            network,
            segments,
            nodes,
            endpoint.join,
        );
        if (split.status === 'rejected') {
            return {
                status: 'rejected',
                candidate: network,
                diagnostics: split.diagnostics,
            };
        }
        replacedSegments[endpoint.join.segmentId] = split.childSegmentIds;
        resolvedEndpoints.set(endpoint, {
            position: split.position,
            nodeId: split.nodeId,
        });
    }
    const resolvedStart = resolvedEndpoints.get(start) ?? start;
    const resolvedEnd = resolvedEndpoints.get(end) ?? end;
    const startNodeId = ensureNode(nodes, resolvedStart, 'node');
    const endNodeId = ensureNode(nodes, resolvedEnd, 'node');
    const segmentId = nextStableId(segments, 'segment');
    return {
        status: 'valid',
        candidate: {
            ...network,
            nodes,
            segments: {
                ...segments,
                [segmentId]: {
                    id: segmentId,
                    startNodeId,
                    endNodeId,
                    profileId,
                    ...(geometry.kind === 'cubic-bezier' ? { geometry } : {}),
                },
            },
        },
        resolvedStart,
        resolvedEnd,
        replacedSegments,
    };
}

function splitTargetSegment(
    network: RoadNetwork,
    segments: Record<string, RoadNetwork['segments'][string]>,
    nodes: Record<string, RoadNetwork['nodes'][string]>,
    join: NonNullable<ConstructionEndpoint['join']>,
):
    | {
          readonly status: 'valid';
          readonly nodeId: string;
          readonly position: WorldPoint;
          readonly childSegmentIds: readonly [string, string];
      }
    | {
          readonly status: 'rejected';
          readonly diagnostics: readonly GeometryDiagnostic[];
      } {
    const target = segments[join.segmentId];
    if (target === undefined) {
        return {
            status: 'rejected',
            diagnostics: [
                createInvalidSnapDiagnostic(
                    `Unknown target segment '${join.segmentId}'.`,
                ),
            ],
        };
    }
    if (
        join.parameter <= ROAD_INTERIOR_SNAP_PARAMETER_MARGIN ||
        join.parameter >= 1 - ROAD_INTERIOR_SNAP_PARAMETER_MARGIN
    ) {
        return {
            status: 'rejected',
            diagnostics: [
                createInvalidSnapDiagnostic(
                    'The snapped junction is too close to a road endpoint.',
                ),
            ],
        };
    }
    const start = network.nodes[target.startNodeId];
    const end = network.nodes[target.endNodeId];
    if (start === undefined || end === undefined) {
        return {
            status: 'rejected',
            diagnostics: [
                createInvalidSnapDiagnostic(
                    `Target segment '${join.segmentId}' has an invalid endpoint.`,
                ),
            ],
        };
    }
    const centerline = resolveCenterlineGeometry(
        target,
        start.position,
        end.position,
    );
    const position = evaluateCenterline(centerline, join.parameter);
    const nodeId = nextStableId(nodes, 'node');
    const childSegmentId = nextStableId(segments, 'segment');
    const childGeometry = splitSegmentGeometry(centerline, join.parameter);
    const firstChild: RoadNetwork['segments'][string] = {
        ...target,
        endNodeId: nodeId,
        ...(childGeometry.first === undefined
            ? {}
            : { geometry: childGeometry.first }),
    };
    const secondChild: RoadNetwork['segments'][string] = {
        ...target,
        id: childSegmentId,
        startNodeId: nodeId,
        endNodeId: target.endNodeId,
        ...(childGeometry.second === undefined
            ? {}
            : { geometry: childGeometry.second }),
    };
    const minimumChildLength = network.profiles[target.profileId]?.width ?? 0;
    const childLengths = [
        calculateCenterlineLength(
            resolveCenterlineGeometry(firstChild, start.position, position),
        ),
        calculateCenterlineLength(
            resolveCenterlineGeometry(secondChild, position, end.position),
        ),
    ];
    if (childLengths.some((length) => length < minimumChildLength)) {
        return {
            status: 'rejected',
            diagnostics: [
                createInvalidSnapDiagnostic(
                    'The snapped junction would leave a road shorter than its width.',
                ),
            ],
        };
    }
    const markingPathId = target.markingPathId ?? target.id;
    const markingPhaseOffset = target.markingPhaseOffset ?? 0;
    const firstChildWithMarkingLineage = {
        ...firstChild,
        markingPathId,
        markingPhaseOffset,
    };
    const secondChildWithMarkingLineage = {
        ...secondChild,
        markingPathId,
        markingPhaseOffset: markingPhaseOffset + childLengths[0]!,
    };
    nodes[nodeId] = { id: nodeId, position };
    segments[target.id] = firstChildWithMarkingLineage;
    segments[childSegmentId] = secondChildWithMarkingLineage;
    return {
        status: 'valid',
        nodeId,
        position,
        childSegmentIds: [target.id, childSegmentId],
    };
}

function splitSegmentGeometry(
    centerline: ReturnType<typeof resolveCenterlineGeometry>,
    parameter: number,
): {
    readonly first?: RoadNetwork['segments'][string]['geometry'];
    readonly second?: RoadNetwork['segments'][string]['geometry'];
} {
    if (centerline.kind === 'straight') {
        return {};
    }
    const split = splitCubicBezier(centerline.curve, parameter);
    return {
        first: {
            kind: 'cubic-bezier',
            startControl: split.first.startControl,
            endControl: split.first.endControl,
        },
        second: {
            kind: 'cubic-bezier',
            startControl: split.second.startControl,
            endControl: split.second.endControl,
        },
    };
}

function createInvalidSnapDiagnostic(message: string): GeometryDiagnostic {
    return {
        code: 'INVALID_SNAP_TARGET',
        severity: 'error',
        message,
        subject: {},
    };
}

/**
 * Returns the outgoing tangent of every source segment that meets the anchor,
 * so angle assistance does not favor one connected road at an intersection.
 */
function resolveAnchorTangents(
    network: RoadNetwork,
    anchor: ConstructionEndpoint,
): readonly WorldPoint[] {
    if (anchor.join !== undefined) {
        const segment = network.segments[anchor.join.segmentId];
        const start =
            segment === undefined
                ? undefined
                : network.nodes[segment.startNodeId]?.position;
        const end =
            segment === undefined
                ? undefined
                : network.nodes[segment.endNodeId]?.position;
        if (segment === undefined || start === undefined || end === undefined) {
            return [];
        }
        const tangent = tangentOfCenterline(
            resolveCenterlineGeometry(segment, start, end),
            anchor.join.parameter,
        );
        return tangent === undefined ? [] : [tangent];
    }
    const nodeId = anchor.nodeId;
    if (nodeId === undefined) {
        return [];
    }
    return Object.values(network.segments)
        .filter(
            (segment) =>
                segment.startNodeId === nodeId || segment.endNodeId === nodeId,
        )
        .flatMap((segment) => {
            const start = network.nodes[segment.startNodeId]?.position;
            const end = network.nodes[segment.endNodeId]?.position;
            if (start === undefined || end === undefined) {
                return [];
            }
            const isStart = segment.startNodeId === nodeId;
            const tangent = tangentOfCenterline(
                resolveCenterlineGeometry(segment, start, end),
                isStart ? 0 : 1,
            );
            if (tangent === undefined) {
                return [];
            }
            return [isStart ? tangent : { x: -tangent.x, z: -tangent.z }];
        });
}

function chooseContinuationTangent(
    network: RoadNetwork,
    anchor: ConstructionEndpoint,
    currentTangent: WorldPoint,
): WorldPoint | undefined {
    const candidates = resolveAnchorTangents(network, anchor);
    return candidates
        .flatMap((tangent) => [tangent, { x: -tangent.x, z: -tangent.z }])
        .map((tangent) => ({
            tangent,
            score: tangent.x * currentTangent.x + tangent.z * currentTangent.z,
        }))
        .sort((first, second) => second.score - first.score)[0]?.tangent;
}

function angularDistance(first: number, second: number): number {
    const difference = Math.abs(first - second) % (2 * Math.PI);
    return Math.min(difference, 2 * Math.PI - difference);
}

function findNearestCardinalAngle(
    tangents: readonly WorldPoint[],
    currentTangent: WorldPoint,
):
    | {
          readonly angle: number;
          readonly tangent: WorldPoint;
      }
    | undefined {
    const currentAngle = Math.atan2(currentTangent.z, currentTangent.x);
    const nearest = tangents
        .flatMap((tangent) => {
            const baseAngle = Math.atan2(tangent.z, tangent.x);
            return [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].map(
                (offset) => ({
                    angle: normalizeAngle(baseAngle + offset),
                    tangent,
                }),
            );
        })
        .map((candidate) => ({
            ...candidate,
            difference: angularDistance(currentAngle, candidate.angle),
        }))
        .sort(
            (first, second) =>
                first.difference - second.difference ||
                first.angle - second.angle,
        )[0];
    return nearest === undefined || nearest.difference > angleToleranceRadians()
        ? undefined
        : nearest;
}

function angleToleranceRadians(): number {
    return (ROAD_ANGLE_ASSIST_TOLERANCE_DEGREES * Math.PI) / 180;
}

function normalizeDirection(point: WorldPoint): WorldPoint | undefined {
    const length = Math.hypot(point.x, point.z);
    return length <= POSITION_EPSILON
        ? undefined
        : { x: point.x / length, z: point.z / length };
}

function normalizeAngle(angle: number): number {
    const normalized = angle % (2 * Math.PI);
    return normalized < 0 ? normalized + 2 * Math.PI : normalized;
}

function ensureNode(
    nodes: Record<string, RoadNetwork['nodes'][string]>,
    endpoint: ConstructionEndpoint,
    prefix: string,
): string {
    if (endpoint.nodeId !== undefined && nodes[endpoint.nodeId] !== undefined) {
        return endpoint.nodeId;
    }
    const nodeId = nextStableId(nodes, prefix);
    nodes[nodeId] = { id: nodeId, position: endpoint.position };
    return nodeId;
}

function findDuplicateDiagnostic(
    network: RoadNetwork,
    start: ConstructionEndpoint,
    end: ConstructionEndpoint,
    profileId: string,
): GeometryDiagnostic | undefined {
    const duplicate = Object.values(network.segments).find((segment) => {
        const segmentStart = network.nodes[segment.startNodeId]?.position;
        const segmentEnd = network.nodes[segment.endNodeId]?.position;
        if (segmentStart === undefined || segmentEnd === undefined) {
            return false;
        }
        const sameDirection =
            samePosition(segmentStart, start.position) &&
            samePosition(segmentEnd, end.position);
        const oppositeDirection =
            samePosition(segmentStart, end.position) &&
            samePosition(segmentEnd, start.position);
        return (
            segment.profileId === profileId &&
            (sameDirection || oppositeDirection)
        );
    });
    if (duplicate === undefined) {
        return undefined;
    }
    return {
        code: 'DUPLICATE_SEGMENT',
        severity: 'error',
        message: `Segment '${duplicate.id}' already connects the selected endpoints.`,
        subject: { segmentIds: [duplicate.id] },
    };
}

function nextStableId(
    records: Readonly<Record<string, object>>,
    prefix: string,
): string {
    let highest = 0;
    for (const id of Object.keys(records)) {
        const match = new RegExp(`^${prefix}-(\\d+)$`).exec(id);
        if (match !== null) {
            highest = Math.max(highest, Number(match[1]));
        }
    }
    return `${prefix}-${highest + 1}`;
}

function distanceBetween(first: WorldPoint, second: WorldPoint): number {
    return Math.hypot(first.x - second.x, first.z - second.z);
}

function addScaled(
    point: WorldPoint,
    direction: WorldPoint,
    scale: number,
): WorldPoint {
    return {
        x: point.x + direction.x * scale,
        z: point.z + direction.z * scale,
    };
}

function clamp(value: number, minimum: number, maximum: number): number {
    return Math.max(minimum, Math.min(maximum, value));
}

function isReferencedEndpoint(network: RoadNetwork, nodeId: string): boolean {
    return Object.values(network.segments).some(
        (segment) =>
            segment.startNodeId === nodeId || segment.endNodeId === nodeId,
    );
}

function isConstructionEndpoint(
    value: WorldPoint | ConstructionEndpoint,
): value is ConstructionEndpoint {
    return 'position' in value;
}

function samePosition(first: WorldPoint, second: WorldPoint): boolean {
    return distanceBetween(first, second) <= POSITION_EPSILON;
}
