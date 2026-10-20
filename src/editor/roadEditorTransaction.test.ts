import { describe, expect, it } from 'vitest';
import {
    evaluateCubicBezier,
    evaluateCubicBezierDerivative,
} from '#/geometry/cubicBezier';
import { createEmptyRoadNetwork } from '#/state/roadEditorStore';
import {
    applyRoadAngleAssistance,
    applyRoadTangentAssistance,
    createRoadCubicCurve,
    getRoadAngleAssistance,
    getRoadCurveAngleAssistance,
    snapConstructionEndpoint,
    transactRoadConstruction,
} from './roadEditorTransaction';

describe('road editor transactions', () => {
    it('commits a straight road with stable source IDs', () => {
        const result = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );

        expect(result.status).toBe('valid');
        if (result.status !== 'valid') {
            return;
        }
        expect(Object.keys(result.candidate.nodes)).toEqual([
            'node-1',
            'node-2',
        ]);
        expect(Object.keys(result.candidate.segments)).toEqual(['segment-1']);
        expect(result.compilation.value.triangles).toHaveLength(2);
    });

    it('reuses explicitly snapped endpoint node IDs without creating duplicates', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const second = transactRoadConstruction(
            first.candidate,
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
            { x: 10, z: 10 },
            'local',
        );

        expect(second.status).toBe('valid');
        if (second.status !== 'valid') {
            return;
        }
        expect(second.candidate.segments['segment-2']?.startNodeId).toBe(
            'node-2',
        );
        expect(Object.keys(second.candidate.nodes)).toEqual([
            'node-1',
            'node-2',
            'node-3',
        ]);
    });

    it('creates a compiled crossing from a second road', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: -10, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }
        const second = transactRoadConstruction(
            first.candidate,
            { position: { x: 0, z: -10 } },
            { x: 0, z: 10 },
            'local',
        );

        expect(second.status).toBe('valid');
        if (second.status !== 'valid') {
            return;
        }
        expect(second.compilation.value.junctions[0]?.kind).toBe('crossing');
        expect(
            second.compilation.value.segments.flatMap((item) => item.pieces),
        ).toHaveLength(4);
    });

    it('does not snap a branch endpoint to an existing centerline', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: -10, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }
        const snapped = snapConstructionEndpoint(first.candidate, {
            x: 0.2,
            z: 0.1,
        });
        const second = transactRoadConstruction(
            first.candidate,
            snapped,
            { x: 0, z: 10 },
            'local',
        );

        expect(snapped).toEqual({ position: { x: 0.2, z: 0.1 } });
        expect(second.status).toBe('valid');
        if (second.status !== 'valid') {
            return;
        }
        expect(second.compilation.value.junctions).toEqual([]);
    });

    it('splits a straight target and attaches a branch to the new junction', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: -10, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const second = transactRoadConstruction(
            {
                ...first.candidate,
                segments: {
                    ...first.candidate.segments,
                    'segment-1': {
                        ...first.candidate.segments['segment-1']!,
                        markingPathId: 'main-road',
                        markingPhaseOffset: 3,
                    },
                },
            },
            { position: { x: 0, z: 10 } },
            {
                position: { x: 0, z: 0 },
                join: { segmentId: 'segment-1', parameter: 0.5 },
            },
            'local',
        );

        expect(second.status).toBe('valid');
        if (second.status !== 'valid') {
            return;
        }
        expect(second.replacedSegments).toEqual({
            'segment-1': ['segment-1', 'segment-2'],
        });
        expect(second.candidate.nodes['node-3']?.position).toEqual({
            x: 0,
            z: 0,
        });
        expect(second.candidate.segments).toMatchObject({
            'segment-1': {
                startNodeId: 'node-1',
                endNodeId: 'node-3',
                markingPathId: 'main-road',
                markingPhaseOffset: 3,
            },
            'segment-2': {
                startNodeId: 'node-3',
                endNodeId: 'node-2',
                markingPathId: 'main-road',
                markingPhaseOffset: 13,
            },
            'segment-3': { startNodeId: 'node-4', endNodeId: 'node-3' },
        });
        expect(second.compilation.value.junctions).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    kind: 'endpoint',
                    segmentIds: expect.arrayContaining([
                        'segment-1',
                        'segment-2',
                        'segment-3',
                    ]),
                }),
            ]),
        );
    });

    it('splits a cubic target while preserving the original curve', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: -10, z: 0 } },
            { x: 10, z: 0 },
            'local',
            {
                kind: 'cubic-bezier',
                startControl: { x: -4, z: 8 },
                endControl: { x: 4, z: 8 },
            },
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const original = {
            start: { x: -10, z: 0 },
            startControl: { x: -4, z: 8 },
            endControl: { x: 4, z: 8 },
            end: { x: 10, z: 0 },
        };
        const splitParameter = 0.4;
        const splitPoint = evaluateCubicBezier(original, splitParameter);
        const second = transactRoadConstruction(
            first.candidate,
            { position: { x: 0, z: -10 } },
            {
                position: splitPoint,
                join: { segmentId: 'segment-1', parameter: splitParameter },
            },
            'local',
        );

        expect(second.status).toBe('valid');
        if (second.status !== 'valid') {
            return;
        }
        const firstChild = second.candidate.segments['segment-1'];
        const secondChild = second.candidate.segments['segment-2'];
        expect(firstChild?.geometry?.kind).toBe('cubic-bezier');
        expect(secondChild?.geometry?.kind).toBe('cubic-bezier');
        if (
            firstChild?.geometry?.kind !== 'cubic-bezier' ||
            secondChild?.geometry?.kind !== 'cubic-bezier'
        ) {
            return;
        }
        const firstChildPoint = evaluateCubicBezier(
            {
                start: { x: -10, z: 0 },
                startControl: firstChild.geometry.startControl,
                endControl: firstChild.geometry.endControl,
                end: splitPoint,
            },
            0.5,
        );
        const expectedFirstChildPoint = evaluateCubicBezier(
            original,
            splitParameter * 0.5,
        );
        expect(firstChildPoint.x).toBeCloseTo(expectedFirstChildPoint.x, 12);
        expect(firstChildPoint.z).toBeCloseTo(expectedFirstChildPoint.z, 12);
        const secondChildPoint = evaluateCubicBezier(
            {
                start: splitPoint,
                startControl: secondChild.geometry.startControl,
                endControl: secondChild.geometry.endControl,
                end: { x: 10, z: 0 },
            },
            0.5,
        );
        const expectedSecondChildPoint = evaluateCubicBezier(
            original,
            splitParameter + (1 - splitParameter) * 0.5,
        );
        expect(secondChildPoint.x).toBeCloseTo(expectedSecondChildPoint.x, 12);
        expect(secondChildPoint.z).toBeCloseTo(expectedSecondChildPoint.z, 12);
    });

    it('keeps a cubic branch geometry when joining a straight interior', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: -10, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const second = transactRoadConstruction(
            first.candidate,
            { position: { x: 0, z: 10 } },
            {
                position: { x: 0, z: 0 },
                join: { segmentId: 'segment-1', parameter: 0.5 },
            },
            'local',
            {
                kind: 'cubic-bezier',
                startControl: { x: 2, z: 7 },
                endControl: { x: 1, z: 2 },
            },
        );

        expect(second.status).toBe('valid');
        if (second.status !== 'valid') {
            return;
        }
        expect(second.candidate.segments['segment-3']?.geometry).toEqual({
            kind: 'cubic-bezier',
            startControl: { x: 2, z: 7 },
            endControl: { x: 1, z: 2 },
        });
    });

    it('connects a curve to a straight road at an existing endpoint', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 10, z: 0 },
            'local',
            {
                kind: 'cubic-bezier',
                startControl: { x: 3, z: 0 },
                endControl: { x: 7, z: 0 },
            },
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const second = transactRoadConstruction(
            first.candidate,
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
            { x: 10, z: 10 },
            'local',
        );

        expect(second.status).toBe('valid');
        if (second.status !== 'valid') {
            return;
        }
        expect(second.candidate.segments['segment-2']).toMatchObject({
            startNodeId: 'node-2',
            endNodeId: 'node-3',
        });
    });

    it('connects a curve to a curve with smooth endpoint tangents', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 10, z: 0 },
            'local',
            {
                kind: 'cubic-bezier',
                startControl: { x: 3, z: 0 },
                endControl: { x: 7, z: 0 },
            },
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const curve = createRoadCubicCurve(
            first.candidate,
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
            { x: 13, z: 5 },
            { position: { x: 20, z: 5 } },
            true,
        );
        const second = transactRoadConstruction(
            first.candidate,
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
            { position: { x: 20, z: 5 } },
            'local',
            {
                kind: 'cubic-bezier',
                startControl: curve.startControl,
                endControl: curve.endControl,
            },
        );

        expect(second.status).toBe('valid');
        if (second.status !== 'valid') {
            return;
        }
        expect(second.candidate.segments['segment-2']).toMatchObject({
            startNodeId: 'node-2',
            geometry: { kind: 'cubic-bezier' },
        });
        const derivative = evaluateCubicBezierDerivative(curve, 0);
        expect(derivative.x).toBeGreaterThan(0);
        expect(derivative.z).toBeCloseTo(0, 8);
    });

    it('reuses stable IDs while repeatedly splitting a child segment', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: -10, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }
        const second = transactRoadConstruction(
            first.candidate,
            { position: { x: 0, z: 10 } },
            {
                position: { x: 0, z: 0 },
                join: { segmentId: 'segment-1', parameter: 0.5 },
            },
            'local',
        );
        expect(second.status).toBe('valid');
        if (second.status !== 'valid') {
            return;
        }
        const third = transactRoadConstruction(
            second.candidate,
            { position: { x: 0, z: -10 } },
            {
                position: { x: -5, z: 0 },
                join: { segmentId: 'segment-1', parameter: 0.5 },
            },
            'local',
        );

        expect(third.status).toBe('valid');
        if (third.status !== 'valid') {
            return;
        }
        expect(Object.keys(third.candidate.segments)).toEqual([
            'segment-1',
            'segment-2',
            'segment-3',
            'segment-4',
            'segment-5',
        ]);
        expect(third.replacedSegments).toEqual({
            'segment-1': ['segment-1', 'segment-4'],
        });
    });

    it('rejects a join that would create a degenerate near-endpoint child', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: -10, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const result = transactRoadConstruction(
            first.candidate,
            { position: { x: 0, z: 10 } },
            {
                position: { x: -9.8, z: 0 },
                join: { segmentId: 'segment-1', parameter: 0.01 },
            },
            'local',
        );

        expect(result).toMatchObject({
            status: 'rejected',
            diagnostics: [{ code: 'INVALID_SNAP_TARGET' }],
        });
        expect(result.candidate).toBe(first.candidate);
    });

    it('rejects a snapped junction that leaves a road shorter than its width', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const result = transactRoadConstruction(
            first.candidate,
            { position: { x: 1, z: 10 } },
            {
                position: { x: 1, z: 0 },
                join: { segmentId: 'segment-1', parameter: 0.1 },
            },
            'local',
        );

        expect(result).toMatchObject({
            status: 'rejected',
            diagnostics: [{ code: 'INVALID_SNAP_TARGET' }],
        });
        expect(result.candidate).toBe(first.candidate);
    });

    it('assists a free endpoint near straight continuation without moving the anchor', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const assisted = applyRoadAngleAssistance(
            first.candidate,
            {
                position: { x: 10, z: 0 },
                nodeId: 'node-2',
            },
            { x: 20, z: 1 },
        );

        expect(assisted.x).toBeCloseTo(20.0498756, 6);
        expect(assisted.z).toBe(0);
    });

    it('assists against every road at an intersection, not only the lowest-ID one', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }
        const diagonal = Math.PI / 6;
        const second = transactRoadConstruction(
            first.candidate,
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
            {
                x: 10 + Math.cos(diagonal) * 10,
                z: Math.sin(diagonal) * 10,
            },
            'local',
        );
        expect(second.status).toBe('valid');
        if (second.status !== 'valid') {
            return;
        }

        const pointerAngle = diagonal + (3 * Math.PI) / 180;
        const assisted = applyRoadAngleAssistance(
            second.candidate,
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
            {
                x: 10 + Math.cos(pointerAngle) * 20,
                z: Math.sin(pointerAngle) * 20,
            },
        );

        expect(Math.atan2(assisted.z, assisted.x - 10)).toBeCloseTo(
            diagonal,
            6,
        );
    });

    it('reports the tangent-based angle assistance used by a curve preview', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const assistance = getRoadAngleAssistance(
            first.candidate,
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
            { x: 20, z: 1 },
        );

        expect(assistance).toMatchObject({
            position: { x: expect.closeTo(20.0498756, 6), z: 0 },
            angle: 0,
            anchor: { x: 10, z: 0 },
        });
        expect(assistance?.tangent.x).toBeCloseTo(-1, 8);
        expect(assistance?.tangent.z).toBeCloseTo(0, 8);
    });

    it('captures a Curve control-point tangent near a cardinal angle', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const assistance = getRoadCurveAngleAssistance(
            first.candidate,
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
            { x: 14, z: 0.4 },
            { x: 14, z: 0.4 },
            'curve-control',
        );

        expect(assistance).toMatchObject({
            stage: 'curve-control',
            position: { x: expect.closeTo(14.01995, 4), z: 0 },
            pivot: { x: 10, z: 0 },
            angle: 0,
        });
        expect(assistance?.currentTangent.z).toBeGreaterThan(0);
    });

    it('captures the Curve endpoint tangent instead of its endpoint chord', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const assistance = getRoadCurveAngleAssistance(
            first.candidate,
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
            { x: 14, z: 5 },
            { x: 20, z: 5.5 },
            'curve-end',
        );

        expect(assistance).toMatchObject({
            stage: 'curve-end',
            position: {
                x: expect.closeTo(20.0208, 4),
                z: expect.closeTo(5, 4),
            },
            pivot: { x: 14, z: 5 },
            angle: 0,
        });
        expect(assistance?.currentTangent.z).toBeGreaterThan(0);
    });

    it('aligns an opt-in cubic continuation to a straight endpoint tangent', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const curve = {
            start: { x: 10, z: 0 },
            startControl: { x: 12, z: 4 },
            endControl: { x: 18, z: 4 },
            end: { x: 20, z: 0 },
        };
        const smoothed = applyRoadTangentAssistance(
            first.candidate,
            curve,
            { position: curve.start, nodeId: 'node-2' },
            'start',
        );
        const derivative = evaluateCubicBezierDerivative(smoothed, 0);

        expect(smoothed.start).toEqual(curve.start);
        expect(derivative.z).toBeCloseTo(0, 8);
        expect(derivative.x).toBeGreaterThan(0);
        expect(smoothed.endControl).toEqual(curve.endControl);
    });

    it('aligns a smooth cubic continuation to a snapped straight interior tangent', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: -10, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }

        const curve = createRoadCubicCurve(
            first.candidate,
            {
                position: { x: 0, z: 0 },
                join: { segmentId: 'segment-1', parameter: 0.5 },
            },
            { x: 1, z: 6 },
            { position: { x: 10, z: 10 } },
            true,
        );
        const derivative = evaluateCubicBezierDerivative(curve, 0);

        expect(derivative.x).toBeGreaterThan(0);
        expect(derivative.z).toBeCloseTo(0, 8);
    });

    it('keeps a free curve handle unchanged when smooth continuation is off', () => {
        const curve = createRoadCubicCurve(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 1, z: 6 },
            { position: { x: 10, z: 10 } },
            false,
        );

        expect(curve.startControl).toEqual({ x: 2 / 3, z: 4 });
    });

    it('does not smooth an opt-in continuation at a degree-three junction', () => {
        const first = transactRoadConstruction(
            createEmptyRoadNetwork(),
            { position: { x: 0, z: 0 } },
            { x: 10, z: 0 },
            'local',
        );
        expect(first.status).toBe('valid');
        if (first.status !== 'valid') {
            return;
        }
        const second = transactRoadConstruction(
            first.candidate,
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
            { x: 10, z: 10 },
            'local',
        );
        expect(second.status).toBe('valid');
        if (second.status !== 'valid') {
            return;
        }
        const third = transactRoadConstruction(
            second.candidate,
            { position: { x: 10, z: 0 }, nodeId: 'node-2' },
            { x: 20, z: 0 },
            'local',
        );
        expect(third.status).toBe('valid');
        if (third.status !== 'valid') {
            return;
        }

        const curve = {
            start: { x: 10, z: 0 },
            startControl: { x: 12, z: 4 },
            endControl: { x: 18, z: 4 },
            end: { x: 20, z: 0 },
        };
        expect(
            applyRoadTangentAssistance(
                third.candidate,
                curve,
                { position: curve.start, nodeId: 'node-2' },
                'start',
            ),
        ).toEqual(curve);
    });

    it('rejects zero-length construction without changing the source network', () => {
        const network = createEmptyRoadNetwork();
        const result = transactRoadConstruction(
            network,
            { position: { x: 0, z: 0 } },
            { x: 0, z: 0 },
            'local',
        );

        expect(result.status).toBe('rejected');
        if (result.status === 'rejected') {
            expect(result.diagnostics.map((item) => item.code)).toContain(
                'ZERO_LENGTH_SEGMENT',
            );
        }
        expect(network.segments).toEqual({});
        expect(Object.keys(result.candidate.segments)).toHaveLength(1);
    });
});
