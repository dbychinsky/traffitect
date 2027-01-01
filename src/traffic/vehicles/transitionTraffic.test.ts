import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import {
    createRoadRenderLayout,
    isVehiclePathWithinPavement,
} from '#/roads/roadGeometry';
import { editTurnLanes } from '#/state/turnLaneEditing';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { createConnectionCoverageRoutes } from '#/traffic/routing/coverageRoutes';
import { DEFAULT_FIXED_STEP_SECONDS } from '#/traffic/vehicles/fixedStep';
import { RoutePlanTrafficSession } from '#/traffic/vehicles/routePlanTrafficSession';
import {
    auditVehicleCollisionStep,
    createVehicleCollisionAudit,
} from '#/traffic/vehicles/vehicleCollisionAudit';

/** A road between two narrow roads, so lanes open and end in both directions. */
function createWidenedRoad(
    profile: RoadProfile,
    isCurved: boolean,
    outerProfile: RoadProfile = 'two-lane',
): RoadNetwork {
    return {
        nodes: [
            { id: 'west', point: { x: -30, z: 0 } },
            { id: 'first', point: { x: -6, z: 0 } },
            { id: 'second', point: { x: 6, z: 0 } },
            {
                id: 'east',
                point: isCurved ? { x: 26, z: 20 } : { x: 30, z: 0 },
            },
        ],
        segments: [
            {
                endNodeId: 'first',
                id: 'a',
                profile: outerProfile,
                startNodeId: 'west',
            },
            { endNodeId: 'second', id: 'b', profile, startNodeId: 'first' },
            {
                ...(isCurved ? { controlPoint: { x: 26, z: 0 } } : {}),
                endNodeId: 'east',
                id: 'c',
                profile: outerProfile,
                startNodeId: 'second',
            },
        ],
    };
}

/** Sends traffic over every connection of a road network. */
function driveThrough(network: RoadNetwork, seconds: number) {
    const layout = createRoadRenderLayout(network);
    const graph = buildLaneGraph(network);
    const session = new RoutePlanTrafficSession(
        graph,
        createConnectionCoverageRoutes(graph),
        { fixedStepSeconds: DEFAULT_FIXED_STEP_SECONDS },
    );
    const used: Set<string> = new Set();
    const last: Map<string, RoadPoint> = new Map();
    let audit = createVehicleCollisionAudit();
    let outside: number = 0;

    session.start();
    for (
        let step: number = 0;
        step < seconds / DEFAULT_FIXED_STEP_SECONDS;
        step += 1
    ) {
        session.advance(DEFAULT_FIXED_STEP_SECONDS);
        const vehicles = session.getVehicles();
        audit = auditVehicleCollisionStep(audit, vehicles, step);
        for (const { id, path, position, ...vehicle } of vehicles) {
            if (position === null || path?.kind !== 'connection') {
                continue;
            }
            used.add(path.id);
            const previous = last.get(id);
            if (
                previous !== undefined &&
                Math.hypot(position.x - previous.x, position.z - previous.z) <
                    0.15
            ) {
                continue;
            }
            if (
                previous !== undefined &&
                !isVehiclePathWithinPavement(
                    layout,
                    [previous, position],
                    vehicle.length,
                    vehicle.width,
                )
            ) {
                outside += 1;
            }
            last.set(id, position);
        }
    }

    return {
        completedCount: session.getCompletedVehicleCount(),
        connectionCount: graph.connections.length,
        firstOverlap: audit.firstOverlap,
        outside,
        usedCount: used.size,
    };
}

/** A junction whose western and northern approach have both turn lanes. */
function createJunctionWithTurnLanes(): RoadNetwork {
    const arms = {
        east: { x: 30, z: 0 },
        north: { x: 0, z: -30 },
        south: { x: 0, z: 30 },
        west: { x: -30, z: 0 },
    };
    const network: RoadNetwork = {
        nodes: [
            { id: 'center', point: { x: 0, z: 0 } },
            ...Object.entries(arms).map(([id, point]) => ({ id, point })),
        ],
        segments: Object.keys(arms).map((id) => ({
            endNodeId: 'center',
            id,
            profile: 'two-lane',
            startNodeId: id,
        })),
    };

    return (
        [
            [{ x: -4, z: 0 }, 'left'],
            [{ x: -4, z: 0 }, 'right'],
            [{ x: 0, z: -4 }, 'left'],
            [{ x: 0, z: -4 }, 'right'],
        ] as const
    ).reduce((current, [point, side]) => {
        const result = editTurnLanes(current, point, side);
        if (result.network === null) throw new Error(String(result.rejection));

        return result.network;
    }, network);
}

describe('traffic through road transitions', () => {
    it.each<[RoadProfile, boolean]>([
        ['four-lane', false],
        ['four-lane', true],
        ['asymmetric-3-forward-2-backward', false],
    ])(
        'drives through a widened %s road and back (curved: %s)',
        (profile, isCurved) => {
            const result = driveThrough(
                createWidenedRoad(profile, isCurved),
                60,
            );

            expect(result.firstOverlap).toBeNull();
            expect(result.outside).toBe(0);
            expect(result.usedCount).toBe(result.connectionCount);
            expect(result.completedCount).toBeGreaterThan(4);
        },
        60_000,
    );

    it.each([false, true])(
        'drives through an exchange of lanes without changing the width (curved: %s)',
        (isCurved) => {
            const result = driveThrough(
                createWidenedRoad(
                    'asymmetric-3-forward-2-backward',
                    isCurved,
                    'asymmetric-2-forward-3-backward',
                ),
                90,
            );

            expect(result.firstOverlap).toBeNull();
            expect(result.outside).toBe(0);
            expect(result.usedCount).toBe(result.connectionCount);
            expect(result.completedCount).toBeGreaterThan(4);
        },
        60_000,
    );

    it('drives past and into the turn lanes of a junction', () => {
        const result = driveThrough(createJunctionWithTurnLanes(), 150);

        expect(result.firstOverlap).toBeNull();
        expect(result.outside).toBe(0);
        expect(result.usedCount).toBe(result.connectionCount);
        expect(result.completedCount).toBeGreaterThan(10);
    }, 60_000);
});
