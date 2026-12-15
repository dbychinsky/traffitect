import { describe, expect, it } from 'vitest';
import type { RoadProfile } from '#/roads/model';
import {
    addCurvedRoadSegment,
    addRoadSegment,
    createRoadNetwork,
} from '#/roads/network';
import {
    createRoadRenderLayout,
    isVehiclePathWithinPavement,
} from '#/roads/roadGeometry';
import { buildLaneGraph, type Lane } from '#/traffic/lanes/laneGraph';
import {
    buildLaneChangeTrajectory,
    type LaneChangeTrajectoryRequest,
} from '#/traffic/lanes/laneChangeTrajectory';
import { VEHICLE_TYPES } from '#/traffic/vehicles/vehicleTypes';
import {
    createPathSection,
    createVehiclePathMetrics,
    sampleVehiclePath,
} from '#/traffic/vehicles/vehiclePath';

describe('lane change trajectory geometry', () => {
    it('matches a continuation path trimmed at the target handoff', () => {
        const request = createRequest(
            'one-way-four-lane',
            true,
            'forward',
            0,
            1,
        );
        const first = buildLaneChangeTrajectory(request);
        expect(first.success).toBe(true);
        if (!first.success) return;
        const target = request.graph.lanes.find(
            (lane) => lane.id === request.targetLaneId,
        )!;
        const full = createVehiclePathMetrics(target.centerline)!;
        const section = createPathSection(
            target.centerline,
            first.targetEndDistance,
            full.length,
        )!;
        const trimmed = createVehiclePathMetrics(section)!;
        const result = buildLaneChangeTrajectory({
            ...request,
            exitPath: {
                metrics: trimmed,
                laneStartDistance: first.targetEndDistance,
            },
        });
        expect(result.success).toBe(true);
        if (!result.success) return;
        const maneuver = createVehiclePathMetrics(result.points)!;
        const actual = sampleVehiclePath(maneuver, maneuver.length);
        const expected = sampleVehiclePath(trimmed, 0);
        expect(actual.headingRadians).toBeCloseTo(expected.headingRadians, 8);
        expect(actual.position.x).toBeCloseTo(expected.position.x, 8);
        expect(actual.position.z).toBeCloseTo(expected.position.z, 8);
    });
    it('matches the active trimmed route path heading at a curved entry', () => {
        const request = createRequest(
            'one-way-four-lane',
            true,
            'forward',
            0,
            1,
        );
        const source = request.graph.lanes.find(
            (lane) => lane.id === request.sourceLaneId,
        )!;
        const full = createVehiclePathMetrics(source.centerline)!;
        const section = createPathSection(
            source.centerline,
            11.99,
            full.length,
        )!;
        const trimmed = createVehiclePathMetrics(section)!;
        const actual = sampleVehiclePath(
            trimmed,
            request.startDistance - 11.99,
        );
        const result = buildLaneChangeTrajectory({
            ...request,
            entryPath: {
                metrics: trimmed,
                distance: request.startDistance - 11.99,
            },
        });
        expect(result.success).toBe(true);
        if (!result.success) return;
        const maneuver = createVehiclePathMetrics(result.points)!;
        const entry = sampleVehiclePath(maneuver, 0);
        expect(entry.headingRadians).toBeCloseTo(actual.headingRadians, 8);
    });
    it('matches sampled curved lane headings and positions at both handoffs', () => {
        const request = createRequest(
            'one-way-four-lane',
            true,
            'forward',
            0,
            1,
        );
        const result = buildLaneChangeTrajectory(request);
        expect(result.success).toBe(true);
        if (!result.success) return;
        const source = request.graph.lanes.find(
            (lane) => lane.id === request.sourceLaneId,
        )!;
        const target = request.graph.lanes.find(
            (lane) => lane.id === request.targetLaneId,
        )!;
        const sourceSample = sampleVehiclePath(
            createVehiclePathMetrics(source.centerline)!,
            request.startDistance,
        );
        const targetSample = sampleVehiclePath(
            createVehiclePathMetrics(target.centerline)!,
            result.targetEndDistance,
        );
        const maneuver = createVehiclePathMetrics(result.points)!;
        const entry = sampleVehiclePath(maneuver, 0);
        const exit = sampleVehiclePath(maneuver, maneuver.length);
        expect(entry.position.x).toBeCloseTo(sourceSample.position.x, 8);
        expect(entry.position.z).toBeCloseTo(sourceSample.position.z, 8);
        expect(entry.headingRadians).toBeCloseTo(
            sourceSample.headingRadians,
            8,
        );
        expect(exit.position.x).toBeCloseTo(targetSample.position.x, 8);
        expect(exit.position.z).toBeCloseTo(targetSample.position.z, 8);
        expect(exit.headingRadians).toBeCloseTo(targetSample.headingRadians, 8);
    });
    it.each([
        ['four-lane', false, 'forward', 0, 1],
        ['four-lane', false, 'backward', 1, 0],
        ['one-way-four-lane', true, 'forward', 0, 1],
        ['asymmetric-2-forward-3-backward', true, 'backward', 1, 0],
    ] as const)(
        'builds a forward contained trajectory for %s curved=%s %s %i to %i',
        (profile, curved, direction, sourceIndex, targetIndex) => {
            const request: LaneChangeTrajectoryRequest = createRequest(
                profile,
                curved,
                direction,
                sourceIndex,
                targetIndex,
            );
            const result = buildLaneChangeTrajectory(request);
            expect(result.success).toBe(true);
            if (!result.success) return;
            expect(result.points[0]).toEqual(result.controlPoints[0]);
            expect(result.points.at(-1)).toEqual(result.controlPoints[3]);
            expect(
                isVehiclePathWithinPavement(
                    { junctions: [], sections: request.layout.sections },
                    result.points,
                    request.vehicleLength,
                    request.vehicleWidth,
                ),
            ).toBe(true);
            expect(buildLaneChangeTrajectory(request)).toEqual(result);
            const source: Lane = request.graph.lanes.find(
                (lane) => lane.id === request.sourceLaneId,
            )!;
            const target: Lane = request.graph.lanes.find(
                (lane) => lane.id === request.targetLaneId,
            )!;
            const sourceMetrics = createVehiclePathMetrics(source.centerline)!;
            const targetMetrics = createVehiclePathMetrics(target.centerline)!;
            const expectedStart = sampleVehiclePath(
                sourceMetrics,
                request.startDistance,
            ).position;
            const expectedEnd = sampleVehiclePath(
                targetMetrics,
                result.targetEndDistance,
            ).position;
            expect(result.points[0].x).toBeCloseTo(expectedStart.x, 8);
            expect(result.points[0].z).toBeCloseTo(expectedStart.z, 8);
            expect(result.points.at(-1)!.x).toBeCloseTo(expectedEnd.x, 8);
            expect(result.points.at(-1)!.z).toBeCloseTo(expectedEnd.z, 8);
            if (curved) {
                expect(pathLength(source.centerline)).not.toBeCloseTo(
                    pathLength(target.centerline),
                    5,
                );
            }
            const start = source.centerline[0];
            const finish = source.centerline.at(-1)!;
            const travel = { x: finish.x - start.x, z: finish.z - start.z };
            for (let index = 1; index < result.points.length; index += 1) {
                const current = result.points[index];
                const previous = result.points[index - 1];
                expect(
                    (current.x - previous.x) * travel.x +
                        (current.z - previous.z) * travel.z,
                ).toBeGreaterThan(0);
            }
            const headings: number[] = result.points
                .slice(1)
                .map((point, index) =>
                    Math.atan2(
                        point.z - result.points[index].z,
                        point.x - result.points[index].x,
                    ),
                );
            for (let index = 1; index < headings.length; index += 1) {
                const delta = headings[index] - headings[index - 1];
                expect(
                    Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))),
                ).toBeLessThan(0.1);
            }
            const controls = result.controlPoints;
            const entry = Math.atan2(
                controls[1].z - controls[0].z,
                controls[1].x - controls[0].x,
            );
            const exit = Math.atan2(
                controls[3].z - controls[2].z,
                controls[3].x - controls[2].x,
            );
            expect(Math.abs(Math.sin(headings[0] - entry))).toBeLessThan(0.01);
            expect(Math.abs(Math.sin(headings.at(-1)! - exit))).toBeLessThan(
                0.01,
            );
        },
    );

    it('rejects non-adjacent and opposing lanes', () => {
        const request = createRequest(
            'one-way-four-lane',
            false,
            'forward',
            0,
            1,
        );
        const nonAdjacent = request.graph.lanes.find(
            (lane) => lane.index === 2,
        )!;
        expect(
            buildLaneChangeTrajectory({
                ...request,
                targetLaneId: nonAdjacent.id,
            }),
        ).toEqual({
            success: false,
            reason: 'non-adjacent-lanes',
        });
        const twoWay = createRequest('four-lane', false, 'forward', 0, 1);
        const opposing = twoWay.graph.lanes.find(
            (lane) => lane.direction === 'backward',
        )!;
        expect(
            buildLaneChangeTrajectory({ ...twoWay, targetLaneId: opposing.id }),
        ).toEqual({
            success: false,
            reason: 'non-adjacent-lanes',
        });
    });

    it('rejects insufficient distance and oversized footprints', () => {
        const request = createRequest('four-lane', false, 'forward', 0, 1);
        expect(
            buildLaneChangeTrajectory({ ...request, startDistance: 39 }),
        ).toEqual({
            success: false,
            reason: 'insufficient-distance',
        });
        expect(
            buildLaneChangeTrajectory({ ...request, vehicleWidth: 10 }),
        ).toEqual({
            success: false,
            reason: 'outside-pavement',
        });
    });

    it('rejects malformed or mismatched road geometry', () => {
        const request = createRequest('four-lane', false, 'forward', 0, 1);
        const wrongPath = createVehiclePathMetrics([
            { x: 0, z: 100 },
            { x: 40, z: 100 },
        ])!;
        expect(
            buildLaneChangeTrajectory({
                ...request,
                entryPath: { metrics: wrongPath, distance: 12 },
            }),
        ).toEqual({ success: false, reason: 'invalid-geometry' });
        const graph = {
            ...request.graph,
            lanes: request.graph.lanes.map((lane) =>
                lane.id === request.targetLaneId
                    ? {
                          ...lane,
                          centerline: [
                              { x: NaN, z: 0 },
                              { x: 1, z: 0 },
                          ],
                      }
                    : lane,
            ),
        };
        expect(buildLaneChangeTrajectory({ ...request, graph })).toEqual({
            success: false,
            reason: 'invalid-geometry',
        });
        expect(
            buildLaneChangeTrajectory({
                ...request,
                layout: { ...request.layout, sections: [] },
            }),
        ).toEqual({ success: false, reason: 'invalid-geometry' });
        expect(
            buildLaneChangeTrajectory({ ...request, startDistance: NaN }),
        ).toEqual({ success: false, reason: 'invalid-request' });
    });
});

function pathLength(points: Lane['centerline']): number {
    return points
        .slice(1)
        .reduce(
            (sum, point, index) =>
                sum +
                Math.hypot(
                    point.x - points[index].x,
                    point.z - points[index].z,
                ),
            0,
        );
}

function createRequest(
    profile: RoadProfile,
    curved: boolean,
    direction: Lane['direction'],
    sourceIndex: number,
    targetIndex: number,
): LaneChangeTrajectoryRequest {
    const start = { x: 0, z: 0 };
    const end = { x: 40, z: 0 };
    const result = curved
        ? addCurvedRoadSegment(
              createRoadNetwork(),
              null,
              start,
              { x: 20, z: 5 },
              null,
              end,
              profile,
          )
        : addRoadSegment(createRoadNetwork(), null, start, null, end, profile);
    if (!result.success) throw new Error('Expected valid road');
    const graph = buildLaneGraph(result.network);
    const source = graph.lanes.find(
        (lane) => lane.direction === direction && lane.index === sourceIndex,
    );
    const target = graph.lanes.find(
        (lane) => lane.direction === direction && lane.index === targetIndex,
    );
    if (source === undefined || target === undefined)
        throw new Error('Expected lanes');
    return {
        graph,
        layout: createRoadRenderLayout(result.network),
        sourceLaneId: source.id,
        targetLaneId: target.id,
        startDistance: 12,
        longitudinalDistance: 6,
        vehicleLength: VEHICLE_TYPES.sedan.length,
        vehicleWidth: VEHICLE_TYPES.sedan.width,
    };
}
