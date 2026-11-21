import type { RoadPoint, RoadProfile } from '#/roads/model';

/**
 * Describes one visible road section trimmed to meet intersection geometry.
 */
export interface RoadRenderSection {
    readonly id: string;
    readonly profile: RoadProfile;
    readonly pathPoints: readonly RoadPoint[];
    readonly startPoint: RoadPoint;
    readonly endPoint: RoadPoint;
    readonly hasStartCap: boolean;
    readonly hasEndCap: boolean;
    readonly hasStartJunction: boolean;
    readonly hasEndJunction: boolean;
    readonly hasStartCurvedJunction: boolean;
    readonly hasEndCurvedJunction: boolean;
}

/**
 * Describes paved geometry that joins roads at one network node.
 */
export interface RoadJunctionPolygon {
    readonly nodeId: string;
    readonly profile: RoadProfile;
    readonly points: readonly RoadPoint[];
    readonly pathPoints: readonly RoadPoint[] | null;
    readonly pathProfiles: readonly [RoadProfile, RoadProfile] | null;
}

/**
 * Contains geometry-independent data used to render a road network.
 */
export interface RoadRenderLayout {
    readonly sections: readonly RoadRenderSection[];
    readonly junctions: readonly RoadJunctionPolygon[];
}

/**
 * Describes the first sampled vehicle corner outside rendered pavement.
 */
export interface VehiclePavementViolation {
    readonly corner: RoadPoint;
    readonly pathDistance: number;
    readonly sampleIndex: number;
}
