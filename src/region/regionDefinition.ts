import type {
    LegacyRoadNetworkRecord,
    LegacyWorldPosition,
} from '#/geometry/legacyRoadNetworkAdapter';
import type { WorldPoint } from '#/geometry/roadGeometryTypes';

/** Rectangular authored limits used for the Region 01 ground and camera frame. */
export interface RegionBounds {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
}

/** Derived ground dimensions for one authored region. */
export interface RegionGround {
    readonly width: number;
    readonly depth: number;
    readonly center: WorldPoint;
}

/** Camera spawn, target, distance, and above-ground orbit limits. */
export interface RegionCameraFrame {
    readonly position: LegacyWorldPosition;
    readonly target: LegacyWorldPosition;
    readonly minDistance: number;
    readonly maxDistance: number;
    readonly minPolarAngle: number;
    readonly maxPolarAngle: number;
}

/** A data-only scenery placement mapped to an available current scene asset. */
export interface RegionSceneryPlacement {
    readonly id: string;
    readonly kind: 'house' | 'tree';
    readonly asset: 'low-poly-house' | 'low-poly-tree';
    readonly position: LegacyWorldPosition;
    readonly size: readonly [number, number];
    readonly rotationY: number;
    readonly variation: number;
}

/** Complete authored region data before it is loaded into the editor store. */
export interface AuthoredRegionDefinition {
    readonly id: string;
    readonly name: string;
    readonly bounds: RegionBounds;
    readonly ground: RegionGround;
    readonly sourceNetwork: LegacyRoadNetworkRecord;
    readonly scenery: readonly RegionSceneryPlacement[];
    readonly camera: RegionCameraFrame;
}

const REGION_01_BOUNDS: RegionBounds = {
    minX: -14,
    maxX: 14,
    minZ: -13,
    maxZ: 13,
};

const REGION_01_SOURCE_NETWORK: LegacyRoadNetworkRecord = {
    nodes: {
        'node-1': { id: 'node-1', position: position(-11, -6) },
        'node-2': { id: 'node-2', position: position(0, -6) },
        'node-3': { id: 'node-3', position: position(11, -6) },
        'node-4': { id: 'node-4', position: position(0, 3) },
        'node-5': { id: 'node-5', position: position(-9, 3) },
        'node-6': { id: 'node-6', position: position(9, 3) },
        'node-7': { id: 'node-7', position: position(0, 12) },
    },
    segments: {
        'segment-1': {
            id: 'segment-1',
            startNodeId: 'node-1',
            endNodeId: 'node-2',
            profileId: 'highway',
        },
        'segment-2': {
            id: 'segment-2',
            startNodeId: 'node-2',
            endNodeId: 'node-3',
            profileId: 'highway',
        },
        'segment-3': {
            id: 'segment-3',
            startNodeId: 'node-2',
            endNodeId: 'node-4',
            profileId: 'local',
        },
        'segment-4': {
            id: 'segment-4',
            startNodeId: 'node-5',
            endNodeId: 'node-4',
            profileId: 'local',
        },
        'segment-5': {
            id: 'segment-5',
            startNodeId: 'node-4',
            endNodeId: 'node-6',
            profileId: 'local',
        },
        'segment-6': {
            id: 'segment-6',
            startNodeId: 'node-4',
            endNodeId: 'node-7',
            profileId: 'local',
        },
    },
    nextNodeIndex: 8,
    nextSegmentIndex: 7,
};

/** The legacy Region 01 authored data adapted to current available assets. */
export const REGION_01: AuthoredRegionDefinition = {
    id: 'region-01',
    name: 'Region 01 - Junction Test Ground',
    bounds: REGION_01_BOUNDS,
    ground: {
        width: 28,
        depth: 26,
        center: { x: 0, z: 0 },
    },
    sourceNetwork: REGION_01_SOURCE_NETWORK,
    scenery: [
        scenery('house-west-highway', 'house', -9.5, -2.4, [1.4, 1.2], 0.12, 0),
        scenery(
            'house-east-highway',
            'house',
            9.5,
            -2.4,
            [1.2, 1.35],
            -0.18,
            1,
        ),
        scenery('house-west-local', 'house', -10.5, 8.2, [1.5, 1.15], 0.24, 2),
        scenery('house-east-local', 'house', 10.4, 8.8, [1.3, 1.25], -0.2, 1),
        scenery('tree-west-background', 'tree', -11.8, -10.2, [1, 1], 0, 0),
        scenery('tree-east-background', 'tree', 11.6, -10.8, [1, 1], 0, 1),
        scenery('tree-west-local', 'tree', -11.5, 11.2, [1, 1], 0, 2),
    ],
    camera: {
        position: cameraPosition(17, 19, 17),
        target: cameraPosition(0, 0, 2),
        minDistance: 4,
        maxDistance: 32,
        minPolarAngle: 0.08,
        maxPolarAngle: Math.PI / 2 - 0.05,
    },
};

function position(x: number, z: number, y: number = 0): LegacyWorldPosition {
    return { x, y, z };
}

function cameraPosition(x: number, y: number, z: number): LegacyWorldPosition {
    return { x, y, z };
}

function scenery(
    id: string,
    kind: RegionSceneryPlacement['kind'],
    x: number,
    z: number,
    size: readonly [number, number],
    rotationY: number,
    variation: number,
): RegionSceneryPlacement {
    return {
        id,
        kind,
        asset: kind === 'house' ? 'low-poly-house' : 'low-poly-tree',
        position: position(x, z),
        size,
        rotationY,
        variation,
    };
}
