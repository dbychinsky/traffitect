import { describe, expect, it } from 'vitest';
import type { RoadPoint, RoadProfile } from '#/roads/model';
import type { RoadNetwork } from '#/roads/network';
import {
    createRoadRenderLayout,
    isVehiclePathWithinPavement,
} from '#/roads/roadGeometry';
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
                profile: 'two-lane',
                startNodeId: 'west',
            },
            { endNodeId: 'second', id: 'b', profile, startNodeId: 'first' },
            {
                ...(isCurved ? { controlPoint: { x: 26, z: 0 } } : {}),
                endNodeId: 'east',
                id: 'c',
                profile: 'two-lane',
                startNodeId: 'second',
            },
        ],
    };
}

describe('traffic through road transitions', () => {
    it.each<[RoadProfile, boolean]>([
        ['four-lane', false],
        ['four-lane', true],
        ['asymmetric-3-forward-2-backward', false],
    ])(
        'drives through a widened %s road and back (curved: %s)',
        (profile, isCurved) => {
            const network = createWidenedRoad(profile, isCurved);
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
                step < 60 / DEFAULT_FIXED_STEP_SECONDS;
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
                        Math.hypot(
                            position.x - previous.x,
                            position.z - previous.z,
                        ) < 0.15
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

            expect(audit.firstOverlap).toBeNull();
            expect(outside).toBe(0);
            expect(used.size).toBe(graph.connections.length);
            expect(session.getCompletedVehicleCount()).toBeGreaterThan(4);
        },
        60_000,
    );
});
