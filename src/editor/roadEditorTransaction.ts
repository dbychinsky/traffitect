import { compileRoadGeometry } from '#/geometry/roadGeometryCompiler';
import type {
    GeometryCompilationResult,
    GeometryDiagnostic,
    RoadNetwork,
    WorldPoint,
} from '#/geometry/roadGeometryTypes';

const POSITION_EPSILON = 1e-6;

export interface ConstructionEndpoint {
    readonly position: WorldPoint;
    readonly nodeId?: string;
}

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
    const candidate = createCandidate(network, start, end, profileId, geometry);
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
    geometry: RoadConstructionGeometry,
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
                ...(geometry.kind === 'cubic-bezier' ? { geometry } : {}),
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
