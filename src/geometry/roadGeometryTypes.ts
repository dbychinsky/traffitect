import type {
    IntegerPoint,
    IntegerPolygon,
    IntegerRegion,
} from '#/geometry/clipper2Adapter';

/** A finite point in the road editor's horizontal X/Z plane. */
export interface WorldPoint {
    readonly x: number;
    readonly z: number;
}

/** A stable source node used by the geometry compiler. */
export interface RoadNode {
    readonly id: string;
    readonly position: WorldPoint;
}

/** Explicit source geometry for one road segment. */
export type RoadSegmentGeometry =
    | { readonly kind: 'straight' }
    | {
          readonly kind: 'cubic-bezier';
          readonly startControl: WorldPoint;
          readonly endControl: WorldPoint;
      };

/** A stable source segment connecting two nodes with one road profile. */
export interface RoadSegment {
    readonly id: string;
    readonly startNodeId: string;
    readonly endNodeId: string;
    readonly profileId: string;
    /** Stable visual lineage used to continue marking phase across topology splits. */
    readonly markingPathId?: string;
    /** Physical distance from the visual lineage origin to this segment start. */
    readonly markingPhaseOffset?: number;
    /** Missing geometry is backward-compatible straight geometry. */
    readonly geometry?: RoadSegmentGeometry;
}

/** A road profile with a positive full pavement width in world units. */
export interface RoadProfile {
    readonly id: string;
    readonly width: number;
}

/** The source graph and profiles supplied to the pure geometry compiler. */
export interface RoadNetwork {
    readonly nodes: Readonly<Record<string, RoadNode>>;
    readonly segments: Readonly<Record<string, RoadSegment>>;
    readonly profiles: Readonly<Record<string, RoadProfile>>;
    readonly identity?: {
        readonly networkId?: string;
    };
}

/** The common world origin used to convert every operand to lattice integers. */
export interface LatticeFrame {
    readonly anchorX: number;
    readonly anchorZ: number;
}

/** A deterministic interval of one source segment between topology nodes. */
export interface CompiledSegmentPiece {
    readonly pieceId: string;
    readonly sourceSegmentId: string;
    readonly startTopologyId: string;
    readonly endTopologyId: string;
    readonly startParameter: number;
    readonly endParameter: number;
}

/** Canonical pavement and split mapping for one source segment. */
export interface CompiledSegmentGeometry {
    readonly sourceSegmentId: string;
    readonly corridor: IntegerPolygon;
    readonly pieces: readonly CompiledSegmentPiece[];
}

/** A deterministic endpoint or centerline intersection in the compiled graph. */
export interface CompiledJunction {
    readonly id: string;
    readonly kind: 'endpoint' | 'crossing' | 't-junction';
    readonly position: WorldPoint;
    readonly segmentIds: readonly string[];
}

/** One nondegenerate triangle in the canonical integer lattice. */
export interface LatticeTriangle {
    readonly componentIndex: number;
    readonly vertices: readonly [IntegerPoint, IntegerPoint, IntegerPoint];
}

/** Authoritative compiled pavement, topology mapping, and renderer triangles. */
export interface CompiledRoadGeometry {
    readonly frame: LatticeFrame;
    readonly required: IntegerRegion;
    readonly produced: IntegerRegion;
    readonly partitioned: IntegerRegion;
    readonly triangles: readonly LatticeTriangle[];
    readonly segments: readonly CompiledSegmentGeometry[];
    readonly junctions: readonly CompiledJunction[];
    readonly sourceToCompiled: readonly {
        readonly sourceSegmentId: string;
        readonly pieceIds: readonly string[];
    }[];
}

/** Stable diagnostic classification emitted by compilation or validation. */
export type GeometryDiagnosticCode =
    | 'INVALID_COORDINATE'
    | 'UNSAFE_LATTICE_COORDINATE'
    | 'UNKNOWN_NODE'
    | 'UNKNOWN_PROFILE'
    | 'INVALID_PROFILE'
    | 'INVALID_SNAP_TARGET'
    | 'INVALID_CURVE'
    | 'DUPLICATE_SEGMENT'
    | 'ZERO_LENGTH_SEGMENT'
    | 'DEGENERATE_CORRIDOR'
    | 'AMBIGUOUS_INTERSECTION'
    | 'UNSUPPORTED_PARALLEL_OVERLAP'
    | 'BOOLEAN_FAILED'
    | 'POSITIVE_AREA_LOST'
    | 'COVERAGE_MISSING'
    | 'COVERAGE_ADDED'
    | 'PARTITION_MISMATCH'
    | 'TRIANGULATION_FAILED'
    | 'TRIANGLE_AREA_MISMATCH'
    | 'DEGENERATE_TRIANGLE';

/** Structured compiler evidence for one source or derived geometry problem. */
export interface GeometryDiagnostic {
    readonly code: GeometryDiagnosticCode;
    readonly severity: 'error' | 'info';
    readonly message: string;
    readonly subject: {
        readonly nodeIds?: readonly string[];
        readonly segmentIds?: readonly string[];
        readonly regionId?: string;
    };
    readonly measure?: number;
    readonly polygons?: readonly IntegerPolygon[];
}

/** Successful compilation with canonical geometry and non-error diagnostics. */
export interface GeometryCompilationSuccess {
    readonly status: 'valid';
    readonly value: CompiledRoadGeometry;
    readonly diagnostics: readonly GeometryDiagnostic[];
}

/** Failed compilation that publishes no partial geometry. */
export interface GeometryCompilationRejected {
    readonly status: 'rejected';
    readonly diagnostics: readonly GeometryDiagnostic[];
}

/** Discriminated result returned by the pure road geometry compiler. */
export type GeometryCompilationResult =
    GeometryCompilationSuccess | GeometryCompilationRejected;
