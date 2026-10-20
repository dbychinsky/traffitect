import {
    createCubicBezierArcLengthLookup,
    evaluateCubicBezierTangent,
    sampleCubicBezierByDistance,
} from '#/geometry/cubicBezier';
import {
    resolveCenterlineGeometry,
    tangentOfCenterline,
    type CenterlineGeometry,
} from '#/geometry/roadCenterlineGeometry';
import type {
    RoadNetwork,
    RoadSegment,
    WorldPoint,
} from '#/geometry/roadGeometryTypes';

const GEOMETRY_EPSILON = 1e-8;
const DEFAULT_LANE_SAMPLE_SPACING = 1;
const STRAIGHT_TURN_THRESHOLD = Math.PI / 8;
const TURN_BOUNDARY_EPSILON = 1e-7;

/** Selects the traffic side used for lane lateral offsets. */
export type TrafficSide = 'right' | 'left';

/** Identifies the direction in which a lane traverses its source segment. */
export type LaneDirection = 'forward' | 'reverse';

/** Classifies a directed movement through a source junction. */
export type LaneTurnKind =
    'straight' | 'left' | 'right' | 'u-turn' | 'ambiguous';

/** One sampled point of a directed lane centerline. */
export interface LaneCenterlinePoint {
    readonly position: WorldPoint;
    readonly tangent: WorldPoint;
    readonly distance: number;
}

/** One derived directed lane owned by a source road segment. */
export interface Lane {
    readonly id: string;
    readonly segmentId: string;
    readonly direction: LaneDirection;
    readonly laneIndex: number;
    readonly entryNodeId: string;
    readonly exitNodeId: string;
    readonly lateralOffset: number;
    readonly centerline: readonly LaneCenterlinePoint[];
    readonly length: number;
}

/** One directed movement from an incoming lane to an outgoing lane. */
export interface LaneConnection {
    readonly id: string;
    readonly fromLaneId: string;
    readonly toLaneId: string;
    readonly junctionNodeId: string;
    readonly turnKind: LaneTurnKind;
    readonly transitionLength: number;
}

/** Typed diagnostics produced while deriving the lane graph. */
export type LaneGraphDiagnosticCode =
    | 'UNKNOWN_NODE'
    | 'UNKNOWN_PROFILE'
    | 'INVALID_PROFILE'
    | 'INVALID_CENTERLINE'
    | 'ZERO_LENGTH_LANE'
    | 'NONPHYSICAL_OFFSET'
    | 'AMBIGUOUS_TURN';

/** One deterministic lane-graph derivation diagnostic. */
export interface LaneGraphDiagnostic {
    readonly code: LaneGraphDiagnosticCode;
    readonly message: string;
    readonly segmentId?: string;
    readonly nodeId?: string;
    readonly laneId?: string;
}

/** Read-only derived directed graph used by M6 lane routing and diagnostics. */
export interface LaneGraph {
    readonly lanes: Readonly<Record<string, Lane>>;
    readonly connections: readonly LaneConnection[];
    readonly outgoingConnectionIds: Readonly<Record<string, readonly string[]>>;
    readonly incomingConnectionIds: Readonly<Record<string, readonly string[]>>;
    readonly lanesByEntryNodeId: Readonly<Record<string, readonly string[]>>;
    readonly lanesByExitNodeId: Readonly<Record<string, readonly string[]>>;
    readonly trafficSide: TrafficSide;
    readonly allowUTurns: boolean;
    readonly diagnostics: readonly LaneGraphDiagnostic[];
}

/** Options controlling deterministic lane graph derivation. */
export interface LaneGraphOptions {
    readonly trafficSide?: TrafficSide;
    readonly allowUTurns?: boolean;
    readonly laneSampleSpacing?: number;
}

/** Successful or diagnostically rejected lane graph derivation. */
export type LaneGraphBuildResult =
    | {
          readonly status: 'valid';
          readonly graph: LaneGraph;
          readonly diagnostics: readonly LaneGraphDiagnostic[];
      }
    | {
          readonly status: 'rejected';
          readonly graph: LaneGraph;
          readonly diagnostics: readonly LaneGraphDiagnostic[];
      };

/** Builds a deterministic directed lane graph without mutating the source network. */
export function deriveLaneGraph(
    network: RoadNetwork,
    options: LaneGraphOptions = {},
): LaneGraphBuildResult {
    const trafficSide = options.trafficSide ?? 'right';
    const allowUTurns = options.allowUTurns ?? false;
    const sampleSpacing = normalizeSampleSpacing(options.laneSampleSpacing);
    const lanes: Record<string, Lane> = {};
    const diagnostics: LaneGraphDiagnostic[] = [];

    for (const segment of sortedSegments(network)) {
        const segmentResult = deriveSegmentLanes(
            network,
            segment,
            trafficSide,
            sampleSpacing,
        );
        diagnostics.push(...segmentResult.diagnostics);
        for (const lane of segmentResult.lanes) {
            lanes[lane.id] = lane;
        }
    }

    const connections = deriveConnections(
        network,
        lanes,
        allowUTurns,
        diagnostics,
    );
    const graph = createLaneGraph(
        lanes,
        connections,
        trafficSide,
        allowUTurns,
        diagnostics,
    );
    const status = diagnostics.length === 0 ? 'valid' : 'rejected';
    return { status, graph, diagnostics: [...diagnostics] };
}

function deriveSegmentLanes(
    network: RoadNetwork,
    segment: RoadSegment,
    trafficSide: TrafficSide,
    sampleSpacing: number,
): {
    readonly lanes: readonly Lane[];
    readonly diagnostics: readonly LaneGraphDiagnostic[];
} {
    const startNode = network.nodes[segment.startNodeId];
    const endNode = network.nodes[segment.endNodeId];
    const profile = network.profiles[segment.profileId];
    if (startNode === undefined || endNode === undefined) {
        return {
            lanes: [],
            diagnostics: [
                {
                    code: 'UNKNOWN_NODE',
                    message: `Segment '${segment.id}' references an unknown node.`,
                    segmentId: segment.id,
                },
            ],
        };
    }
    if (profile === undefined) {
        return {
            lanes: [],
            diagnostics: [
                {
                    code: 'UNKNOWN_PROFILE',
                    message: `Segment '${segment.id}' references an unknown profile.`,
                    segmentId: segment.id,
                },
            ],
        };
    }
    if (!Number.isFinite(profile.width) || profile.width <= 0) {
        return {
            lanes: [],
            diagnostics: [
                {
                    code: 'INVALID_PROFILE',
                    message: `Segment '${segment.id}' has a non-positive width.`,
                    segmentId: segment.id,
                },
            ],
        };
    }

    const geometry = resolveCenterlineGeometry(
        segment,
        startNode.position,
        endNode.position,
    );
    const sourceSamples = sampleCenterline(geometry, sampleSpacing);
    if (sourceSamples.status === 'rejected') {
        return {
            lanes: [],
            diagnostics: [
                {
                    code: 'INVALID_CENTERLINE',
                    message: `Segment '${segment.id}' has no usable centerline.`,
                    segmentId: segment.id,
                },
            ],
        };
    }

    const lateralOffset = profile.width / 4;
    const forward = createLane(
        segment,
        'forward',
        segment.startNodeId,
        segment.endNodeId,
        sourceSamples.samples,
        lateralOffset,
        trafficSide,
    );
    const reverse = createLane(
        segment,
        'reverse',
        segment.endNodeId,
        segment.startNodeId,
        [...sourceSamples.samples].reverse().map(reverseSample),
        lateralOffset,
        trafficSide,
    );
    if (forward.status === 'rejected') {
        return { lanes: [], diagnostics: [forward.diagnostic] };
    }
    if (reverse.status === 'rejected') {
        return { lanes: [], diagnostics: [reverse.diagnostic] };
    }
    return {
        lanes: [forward.lane, reverse.lane],
        diagnostics: [],
    };
}

function sampleCenterline(
    geometry: CenterlineGeometry,
    sampleSpacing: number,
):
    | { readonly status: 'valid'; readonly samples: readonly SourceSample[] }
    | { readonly status: 'rejected' } {
    if (geometry.kind === 'straight') {
        const tangent = tangentOfCenterline(geometry, 0);
        return tangent === undefined
            ? { status: 'rejected' }
            : {
                  status: 'valid',
                  samples: [
                      { position: geometry.start, tangent },
                      { position: geometry.end, tangent },
                  ],
              };
    }
    const lookup = createCubicBezierArcLengthLookup(geometry.curve);
    if (
        !Number.isFinite(lookup.totalLength) ||
        lookup.totalLength <= GEOMETRY_EPSILON
    ) {
        return { status: 'rejected' };
    }
    const sampleCount = Math.max(
        1,
        Math.ceil(lookup.totalLength / sampleSpacing),
    );
    const samples: SourceSample[] = [];
    for (let index = 0; index <= sampleCount; index += 1) {
        const distance = (lookup.totalLength * index) / sampleCount;
        const sample = sampleCubicBezierByDistance(
            geometry.curve,
            lookup,
            distance,
        );
        const tangent = evaluateCubicBezierTangent(
            geometry.curve,
            sample.parameter,
        );
        if (tangent === undefined) {
            return { status: 'rejected' };
        }
        samples.push({ position: sample.position, tangent });
    }
    return { status: 'valid', samples };
}

function createLane(
    segment: RoadSegment,
    direction: LaneDirection,
    entryNodeId: string,
    exitNodeId: string,
    samples: readonly SourceSample[],
    lateralOffset: number,
    trafficSide: TrafficSide,
):
    | { readonly status: 'valid'; readonly lane: Lane }
    | {
          readonly status: 'rejected';
          readonly diagnostic: LaneGraphDiagnostic;
      } {
    const sideSign = trafficSide === 'right' ? 1 : -1;
    const centerline: LaneCenterlinePoint[] = [];
    let length = 0;
    for (const [index, sample] of samples.entries()) {
        const rightNormal = {
            x: -sample.tangent.z * sideSign,
            z: sample.tangent.x * sideSign,
        };
        const position = {
            x: sample.position.x + rightNormal.x * lateralOffset,
            z: sample.position.z + rightNormal.z * lateralOffset,
        };
        if (index > 0) {
            length += distanceBetween(
                centerline[index - 1]!.position,
                position,
            );
        }
        centerline.push({
            position,
            tangent: sample.tangent,
            distance: length,
        });
    }
    if (!Number.isFinite(length) || length <= GEOMETRY_EPSILON) {
        return {
            status: 'rejected',
            diagnostic: {
                code: 'ZERO_LENGTH_LANE',
                message: `Segment '${segment.id}' produced a zero-length lane.`,
                segmentId: segment.id,
                laneId: laneId(segment.id, direction),
            },
        };
    }
    if (!centerline.every(isFiniteLanePoint)) {
        return {
            status: 'rejected',
            diagnostic: {
                code: 'NONPHYSICAL_OFFSET',
                message: `Segment '${segment.id}' produced a non-finite lane offset.`,
                segmentId: segment.id,
                laneId: laneId(segment.id, direction),
            },
        };
    }
    return {
        status: 'valid',
        lane: {
            id: laneId(segment.id, direction),
            segmentId: segment.id,
            direction,
            laneIndex: 0,
            entryNodeId,
            exitNodeId,
            lateralOffset,
            centerline,
            length,
        },
    };
}

function deriveConnections(
    network: RoadNetwork,
    lanes: Readonly<Record<string, Lane>>,
    allowUTurns: boolean,
    diagnostics: LaneGraphDiagnostic[],
): readonly LaneConnection[] {
    const connections: LaneConnection[] = [];
    for (const nodeId of Object.keys(network.nodes).sort()) {
        const incoming = Object.values(lanes)
            .filter((lane) => lane.exitNodeId === nodeId)
            .sort(compareLanes);
        const outgoing = Object.values(lanes)
            .filter((lane) => lane.entryNodeId === nodeId)
            .sort(compareLanes);
        for (const fromLane of incoming) {
            for (const toLane of outgoing) {
                if (fromLane.segmentId === toLane.segmentId && !allowUTurns) {
                    continue;
                }
                const turnKind = classifyTurn(fromLane, toLane);
                if (turnKind === 'ambiguous') {
                    diagnostics.push({
                        code: 'AMBIGUOUS_TURN',
                        message: `Movement at node '${nodeId}' has an ambiguous heading.`,
                        nodeId,
                        laneId: fromLane.id,
                    });
                    continue;
                }
                connections.push({
                    id: connectionId(nodeId, fromLane.id, toLane.id),
                    fromLaneId: fromLane.id,
                    toLaneId: toLane.id,
                    junctionNodeId: nodeId,
                    turnKind,
                    transitionLength: distanceBetween(
                        fromLane.centerline.at(-1)!.position,
                        toLane.centerline[0]!.position,
                    ),
                });
            }
        }
    }
    return connections.sort(compareConnections);
}

function createLaneGraph(
    lanes: Readonly<Record<string, Lane>>,
    connections: readonly LaneConnection[],
    trafficSide: TrafficSide,
    allowUTurns: boolean,
    diagnostics: readonly LaneGraphDiagnostic[],
): LaneGraph {
    const outgoingConnectionIds: Record<string, string[]> = {};
    const incomingConnectionIds: Record<string, string[]> = {};
    for (const connection of connections) {
        (outgoingConnectionIds[connection.fromLaneId] ??= []).push(
            connection.id,
        );
        (incomingConnectionIds[connection.toLaneId] ??= []).push(connection.id);
    }
    const lanesByEntryNodeId = groupLanes(lanes, (lane) => lane.entryNodeId);
    const lanesByExitNodeId = groupLanes(lanes, (lane) => lane.exitNodeId);
    return {
        lanes,
        connections,
        outgoingConnectionIds,
        incomingConnectionIds,
        lanesByEntryNodeId,
        lanesByExitNodeId,
        trafficSide,
        allowUTurns,
        diagnostics,
    };
}

function groupLanes(
    lanes: Readonly<Record<string, Lane>>,
    keySelector: (lane: Lane) => string,
): Readonly<Record<string, readonly string[]>> {
    const groups: Record<string, string[]> = {};
    for (const lane of Object.values(lanes).sort(compareLanes)) {
        (groups[keySelector(lane)] ??= []).push(lane.id);
    }
    return groups;
}

function classifyTurn(fromLane: Lane, toLane: Lane): LaneTurnKind {
    const fromTangent = fromLane.centerline.at(-1)!.tangent;
    const toTangent = toLane.centerline[0]!.tangent;
    const dot = fromTangent.x * toTangent.x + fromTangent.z * toTangent.z;
    const cross = fromTangent.x * toTangent.z - fromTangent.z * toTangent.x;
    const angle = Math.atan2(cross, dot);
    const absoluteAngle = Math.abs(angle);
    if (
        Math.abs(absoluteAngle - STRAIGHT_TURN_THRESHOLD) <=
        TURN_BOUNDARY_EPSILON
    ) {
        return 'ambiguous';
    }
    if (absoluteAngle <= STRAIGHT_TURN_THRESHOLD) {
        return 'straight';
    }
    if (absoluteAngle >= Math.PI - STRAIGHT_TURN_THRESHOLD) {
        return 'u-turn';
    }
    return angle > 0 ? 'right' : 'left';
}

function reverseSample(sample: SourceSample): SourceSample {
    return {
        position: sample.position,
        tangent: { x: -sample.tangent.x, z: -sample.tangent.z },
    };
}

function sortedSegments(network: RoadNetwork): RoadSegment[] {
    return Object.values(network.segments).sort(compareSegments);
}

function compareSegments(first: RoadSegment, second: RoadSegment): number {
    return first.id.localeCompare(second.id);
}

function compareLanes(first: Lane, second: Lane): number {
    return first.id.localeCompare(second.id);
}

function compareConnections(
    first: LaneConnection,
    second: LaneConnection,
): number {
    return first.id.localeCompare(second.id);
}

function laneId(segmentId: string, direction: LaneDirection): string {
    return `${segmentId}:${direction}:0`;
}

function connectionId(
    nodeId: string,
    fromLaneId: string,
    toLaneId: string,
): string {
    return `${nodeId}:${fromLaneId}->${toLaneId}`;
}

function normalizeSampleSpacing(value: number | undefined): number {
    return value !== undefined && Number.isFinite(value) && value > 0
        ? value
        : DEFAULT_LANE_SAMPLE_SPACING;
}

function distanceBetween(first: WorldPoint, second: WorldPoint): number {
    return Math.hypot(first.x - second.x, first.z - second.z);
}

function isFiniteLanePoint(point: LaneCenterlinePoint): boolean {
    return (
        Number.isFinite(point.position.x) &&
        Number.isFinite(point.position.z) &&
        Number.isFinite(point.tangent.x) &&
        Number.isFinite(point.tangent.z) &&
        Number.isFinite(point.distance)
    );
}

interface SourceSample {
    readonly position: WorldPoint;
    readonly tangent: WorldPoint;
}
