import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';
import type {
    GeometryCompilationResult,
    GeometryDiagnostic,
    RoadNetwork,
    WorldPoint,
} from '#/geometry/roadGeometryTypes';

const NODE_SNAP_RADIUS = 0.75;
const CENTERLINE_SNAP_RADIUS = 0.65;
const POSITION_EPSILON = 1e-6;

export interface ConstructionEndpoint {
    readonly position: WorldPoint;
    readonly nodeId?: string;
}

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
      }
    | {
          readonly status: 'rejected';
          readonly candidate: RoadNetwork;
          readonly diagnostics: readonly GeometryDiagnostic[];
      };

/** Snaps an editor point to a nearby node or centerline without mutating the network. */
export function snapConstructionEndpoint(
    network: RoadNetwork,
    point: WorldPoint,
): ConstructionEndpoint {
    const nodeSnap = nearestNode(network, point);
    if (nodeSnap !== undefined) {
        return nodeSnap;
    }
    const centerlineSnap = nearestCenterline(network, point);
    return centerlineSnap ?? { position: point };
}

/** Compiles one candidate road and returns an atomic publish decision. */
export function transactRoadConstruction(
    network: RoadNetwork,
    start: ConstructionEndpoint,
    endPoint: WorldPoint,
    profileId: string,
): RoadTransactionResult {
    const end: ConstructionEndpoint = snapConstructionEndpoint(
        network,
        endPoint,
    );
    const candidate = createCandidate(network, start, end, profileId);
    const duplicateDiagnostic = findDuplicateDiagnostic(
        network,
        start,
        end,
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
    return { status: 'valid', candidate, compilation };
}

function createCandidate(
    network: RoadNetwork,
    start: ConstructionEndpoint,
    end: ConstructionEndpoint,
    profileId: string,
): RoadNetwork {
    const nodes: Record<string, RoadNetwork['nodes'][string]> = {
        ...network.nodes,
    };
    const startNodeId = ensureNode(nodes, start, 'node');
    const endNodeId = ensureNode(nodes, end, 'node');
    const segmentId = nextStableId(network.segments, 'segment');
    return {
        ...network,
        nodes,
        segments: {
            ...network.segments,
            [segmentId]: {
                id: segmentId,
                startNodeId,
                endNodeId,
                profileId,
            },
        },
    };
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

function nearestNode(
    network: RoadNetwork,
    point: WorldPoint,
): ConstructionEndpoint | undefined {
    let best:
        | { readonly distance: number; readonly endpoint: ConstructionEndpoint }
        | undefined;
    for (const node of Object.values(network.nodes)) {
        const distance = distanceBetween(point, node.position);
        if (
            distance <= NODE_SNAP_RADIUS &&
            (best === undefined || distance < best.distance)
        ) {
            best = {
                distance,
                endpoint: { position: node.position, nodeId: node.id },
            };
        }
    }
    return best?.endpoint;
}

function nearestCenterline(
    network: RoadNetwork,
    point: WorldPoint,
): ConstructionEndpoint | undefined {
    let best:
        | { readonly distance: number; readonly endpoint: ConstructionEndpoint }
        | undefined;
    for (const segment of Object.values(network.segments)) {
        const start = network.nodes[segment.startNodeId]?.position;
        const end = network.nodes[segment.endNodeId]?.position;
        if (start === undefined || end === undefined) {
            continue;
        }
        const projection = projectPoint(point, start, end);
        if (
            projection.distance <= CENTERLINE_SNAP_RADIUS &&
            (best === undefined || projection.distance < best.distance)
        ) {
            best = {
                distance: projection.distance,
                endpoint: { position: projection.point },
            };
        }
    }
    return best?.endpoint;
}

function projectPoint(
    point: WorldPoint,
    start: WorldPoint,
    end: WorldPoint,
): { readonly point: WorldPoint; readonly distance: number } {
    const directionX = end.x - start.x;
    const directionZ = end.z - start.z;
    const lengthSquared = directionX ** 2 + directionZ ** 2;
    const parameter =
        lengthSquared <= POSITION_EPSILON
            ? 0
            : Math.max(
                  0,
                  Math.min(
                      1,
                      ((point.x - start.x) * directionX +
                          (point.z - start.z) * directionZ) /
                          lengthSquared,
                  ),
              );
    const projected = {
        x: start.x + directionX * parameter,
        z: start.z + directionZ * parameter,
    };
    return { point: projected, distance: distanceBetween(point, projected) };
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

function samePosition(first: WorldPoint, second: WorldPoint): boolean {
    return distanceBetween(first, second) <= POSITION_EPSILON;
}
