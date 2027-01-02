import type {
    RoadPoint,
    RoadProfile,
    RoadProfileDefinition,
} from '#/roads/model';
import type { SidewalkType } from '#/roads/sidewalkTypes';
import type { TurningCircle } from '#/roads/turningCircles';

/**
 * Describes one visible road section trimmed to meet intersection geometry.
 */
export interface RoadRenderSection {
    readonly id: string;
    readonly profile: RoadProfile;
    /** Absent for the default sidewalk, like in the road network. */
    readonly sidewalkType?: SidewalkType;
    readonly pathPoints: readonly RoadPoint[];
    /**
     * Part of the road where vehicles stay in their lanes. It can be longer
     * than `pathPoints`, because a lane continues beside a taper.
     */
    readonly lanePathPoints: readonly RoadPoint[];
    readonly startPoint: RoadPoint;
    readonly endPoint: RoadPoint;
    readonly startJunctionId: string | null;
    readonly endJunctionId: string | null;
    readonly hasStartCap: boolean;
    readonly hasEndCap: boolean;
    readonly hasStartJunction: boolean;
    readonly hasEndJunction: boolean;
    readonly hasStartCurvedJunction: boolean;
    readonly hasEndCurvedJunction: boolean;
}

/** Part of a path between two distances from its start. */
export interface PathRange {
    readonly endDistance: number;
    readonly startDistance: number;
}

/** Part of a path where one edge of the pavement moves sideways. */
export interface EdgeTaper extends PathRange {
    /**
     * Part of the taper beside the wide road where vehicles move sideways. It
     * is shorter than a long taper, because drivers leave an ending lane early.
     */
    readonly movement: PathRange;
}

/**
 * Describes how a road becomes wider in front of its turn lanes. Both
 * directions move apart first, and then the turn lanes open.
 */
export interface TurnLaneTransition {
    /** Whether the approaching traffic follows the path of the join. */
    readonly isApproachForward: boolean;
    readonly opening: PathRange;
    readonly shift: PathRange;
    /** Movement of each direction. It is zero without a left-turn lane. */
    readonly shiftWidth: number;
}

/** Describes how a road changes its width along the path of a join. */
export interface RoadTransition {
    /** Moves the line between both directions. */
    readonly center: PathRange;
    readonly left: EdgeTaper;
    readonly right: EdgeTaper;
    /** Replaces all tapers where turn lanes open. */
    readonly turnLanes: TurnLaneTransition | null;
}

/**
 * Describes paved geometry that joins roads at one network node.
 */
export interface RoadJunctionPolygon {
    readonly nodeId: string;
    readonly profile: RoadProfile;
    readonly points: readonly RoadPoint[];
    readonly boundarySegments: readonly JunctionBoundarySegment[];
    /**
     * True when a dense cluster of roads shrank the junction. Its contour may
     * have no road openings because neighbouring road mouths overlap.
     */
    readonly isCompact: boolean;
    readonly pathPoints: readonly RoadPoint[] | null;
    readonly pathProfiles: readonly [RoadProfile, RoadProfile] | null;
    /** Null when both roads of a join have the same width. */
    readonly transition: RoadTransition | null;
}

/**
 * Describes one authoritative part of a multi-road junction pavement boundary.
 */
export type JunctionBoundarySegment =
    JunctionBoundaryLine | JunctionBoundaryArc | JunctionBoundaryBezier;

/**
 * Describes a straight section of a junction pavement boundary.
 */
export interface JunctionBoundaryLine {
    readonly kind: 'line';
    /**
     * Identifies a line that closes an approach mouth instead of the external
     * pavement perimeter.
     */
    readonly isRoadOpening: boolean;
    readonly start: RoadPoint;
    readonly end: RoadPoint;
}

/**
 * Describes a circular corner return between two tangent road edges.
 */
export interface JunctionBoundaryArc {
    readonly kind: 'arc';
    readonly start: RoadPoint;
    readonly end: RoadPoint;
    readonly center: RoadPoint;
    readonly radius: number;
    readonly clockwise: boolean;
    readonly startTangent: RoadPoint;
    readonly endTangent: RoadPoint;
}

/**
 * Describes a tangent-preserving constrained corner return.
 */
export interface JunctionBoundaryBezier {
    readonly kind: 'bezier';
    readonly start: RoadPoint;
    readonly control1: RoadPoint;
    readonly control2: RoadPoint;
    readonly end: RoadPoint;
}

/**
 * Contains geometry-independent data used to render a road network.
 */
export interface RoadRenderLayout {
    readonly sections: readonly RoadRenderSection[];
    readonly junctions: readonly RoadJunctionPolygon[];
    readonly turningCircles?: readonly TurningCircle[];
}

/**
 * Contains the geometry required to test paved surface containment.
 */
export interface RoadPavementLayout {
    readonly sections: readonly RoadPavementSection[];
    readonly junctions: readonly RoadPavementJunction[];
    readonly turningCircles?: readonly Pick<TurningCircle, 'points'>[];
}

/**
 * Describes a paved section without network or editor state.
 */
export interface RoadPavementSection {
    readonly profile: RoadProfileDefinition;
    readonly sidewalkType?: SidewalkType;
    readonly pathPoints: readonly RoadPoint[];
    readonly hasStartCap: boolean;
    readonly hasEndCap: boolean;
}

/**
 * Describes polygon or strip geometry used as junction pavement.
 */
export interface RoadPavementJunction {
    readonly points: readonly RoadPoint[];
    readonly pathPoints: readonly RoadPoint[] | null;
    readonly pathProfiles:
        readonly [RoadProfileDefinition, RoadProfileDefinition] | null;
    readonly transition?: RoadTransition | null;
}

/**
 * Describes the first sampled vehicle corner outside rendered pavement.
 */
export interface VehiclePavementViolation {
    readonly corner: RoadPoint;
    readonly pathDistance: number;
    readonly sampleIndex: number;
}
