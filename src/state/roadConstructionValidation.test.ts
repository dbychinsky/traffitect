import { describe, expect, it, vi, type Mock } from 'vitest';
import {
    createRoadNetwork,
    insertRoadSegment,
    type RoadNetwork,
    type InsertRoadSegmentResult,
    type RoadNode,
} from '#/roads/network';
import type { RoadPoint, RoadPreviewValidation } from '#/roads/model';
import {
    createMemoizedRoadConstructionValidator,
    validateRoadConstruction,
    type RoadConstructionCandidate,
} from '#/state/roadConstructionValidation';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { findShortestRoute } from '#/traffic/routing/routeFinder';

describe('validateRoadConstruction', () => {
    it.each([
        'one-way-one-lane',
        'one-way-two-lane',
        'one-way-four-lane',
    ] as const)('accepts crossing one-way roads with profile %s', (profile) => {
        const first = insertRoadSegment(
            createRoadNetwork(),
            null,
            { x: -20, z: 0 },
            null,
            { x: 20, z: 0 },
            profile,
        );
        if (!first.success) throw new Error('Failed to create road fixture.');
        const candidate: RoadConstructionCandidate = {
            startNodeId: null,
            startPoint: { x: 0, z: -20 },
            endNodeId: null,
            endPoint: { x: 0, z: 20 },
            profile,
        };
        expect(validateRoadConstruction(first.network, candidate)).toEqual({
            isValid: true,
        });
        const crossing = insertRoadSegment(
            first.network,
            null,
            candidate.startPoint,
            null,
            candidate.endPoint,
            profile,
        );
        if (!crossing.success) throw new Error('Failed to insert crossing.');
        const graph = buildLaneGraph(crossing.network);
        const startLanes = graph.lanes.filter(
            (lane) => lane.startNodeId === crossing.segments[0].startNodeId,
        );
        const endLanes = graph.lanes.filter(
            (lane) => lane.endNodeId === crossing.segments.at(-1)?.endNodeId,
        );
        for (const startLane of startLanes) {
            const endLane = endLanes.find(
                (lane) => lane.index === startLane.index,
            );
            expect(endLane).toBeDefined();
            if (endLane === undefined) continue;
            expect(
                findShortestRoute(
                    graph,
                    { laneId: startLane.id, distance: 0 },
                    { laneId: endLane.id, distance: 0 },
                ).success,
            ).toBe(true);
        }
    });

    it.each([-90, -45, 0, 45, 90])(
        'accepts a four-lane road that continues a four-lane road at %s degrees',
        (degrees) => {
            const first: InsertRoadSegmentResult = insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -20, z: 0 },
                null,
                { x: 10, z: 0 },
                'four-lane',
            );

            if (!first.success) {
                throw new Error('Failed to create validation fixture.');
            }

            const endNode: RoadNode | undefined = first.network.nodes.find(
                (node) => node.point.x === 10,
            );
            const radians: number = (degrees * Math.PI) / 180;

            expect(endNode).toBeDefined();
            expect(
                validateRoadConstruction(first.network, {
                    endNodeId: null,
                    endPoint: {
                        x: 10 + Math.cos(radians) * 6.9,
                        z: Math.sin(radians) * 6.9,
                    },
                    profile: 'four-lane',
                    startNodeId: endNode?.id ?? null,
                    startPoint: endNode?.point ?? { x: 10, z: 0 },
                }),
            ).toEqual({ isValid: true });
        },
    );

    it('accepts a curved connection between two different roads', () => {
        const network: RoadNetwork = createTwoRoadNetwork();

        expect(
            validateRoadConstruction(network, {
                controlPoint: { x: -3, z: 3 },
                endNodeId: null,
                endPoint: { x: 0, z: 5 },
                profile: 'two-lane',
                startNodeId: null,
                startPoint: { x: -5, z: 0 },
            }),
        ).toEqual({ isValid: true });
    });

    it('accepts a one-way straight ramp between two different roads', () => {
        const network: RoadNetwork = createTwoRoadNetwork();

        expect(
            validateRoadConstruction(network, {
                endNodeId: null,
                endPoint: { x: 0, z: 5 },
                profile: 'one-way-one-lane',
                startNodeId: null,
                startPoint: { x: 5, z: 0 },
            }),
        ).toEqual({ isValid: true });
    });

    it('rejects a curved connection to the same road segment', () => {
        const networkResult: InsertRoadSegmentResult = insertRoadSegment(
            createRoadNetwork(),
            null,
            { x: -10, z: 0 },
            null,
            { x: 10, z: 0 },
        );

        if (!networkResult.success) {
            throw new Error('Failed to create validation fixture.');
        }

        expect(
            validateRoadConstruction(networkResult.network, {
                controlPoint: { x: 0, z: 8 },
                endNodeId: null,
                endPoint: { x: 5, z: 0 },
                profile: 'two-lane',
                startNodeId: null,
                startPoint: { x: -5, z: 0 },
            }),
        ).toEqual({ isValid: false, reason: 'same-road-segment' });
    });

    it('rejects a curve from a shared node back to one of its segments', () => {
        const network: RoadNetwork = createJoinedRoadNetwork();
        const sharedNode: RoadNode | undefined = network.nodes.find(
            (node) => node.point.x === 0 && node.point.z === 0,
        );

        if (sharedNode === undefined) {
            throw new Error('Failed to find the shared node fixture.');
        }

        for (const endPoint of [
            { x: -5, z: 0 },
            { x: 5, z: 0 },
        ]) {
            expect(
                validateRoadConstruction(network, {
                    controlPoint: { x: endPoint.x / 2, z: 6 },
                    endNodeId: null,
                    endPoint,
                    profile: 'two-lane',
                    startNodeId: sharedNode.id,
                    startPoint: sharedNode.point,
                }),
            ).toEqual({ isValid: false, reason: 'same-road-segment' });
        }
    });

    it('accepts a curve from a shared node to a different road', () => {
        const joinedNetwork: RoadNetwork = createJoinedRoadNetwork();
        const separateRoad: InsertRoadSegmentResult = insertRoadSegment(
            joinedNetwork,
            null,
            { x: -10, z: 12 },
            null,
            { x: 10, z: 12 },
        );

        if (!separateRoad.success) {
            throw new Error('Failed to create separate road fixture.');
        }

        const sharedNode: RoadNode | undefined =
            separateRoad.network.nodes.find(
                (node) => node.point.x === 0 && node.point.z === 0,
            );

        if (sharedNode === undefined) {
            throw new Error('Failed to find the shared node fixture.');
        }

        expect(
            validateRoadConstruction(separateRoad.network, {
                controlPoint: { x: 4, z: 6 },
                endNodeId: null,
                endPoint: { x: 5, z: 12 },
                profile: 'two-lane',
                startNodeId: sharedNode.id,
                startPoint: sharedNode.point,
            }),
        ).toEqual({ isValid: true });
    });

    it('rejects a one-way curve with no reachable lane route', () => {
        const firstRoad: InsertRoadSegmentResult = insertRoadSegment(
            createRoadNetwork(),
            null,
            { x: 10, z: 0 },
            null,
            { x: 20, z: 0 },
            'one-way-one-lane',
        );
        if (!firstRoad.success) {
            throw new Error('Failed to create first route fixture.');
        }

        const secondRoad: InsertRoadSegmentResult = insertRoadSegment(
            firstRoad.network,
            null,
            { x: 0, z: -10 },
            null,
            { x: 0, z: 5 },
            'one-way-one-lane',
        );
        if (!secondRoad.success) {
            throw new Error('Failed to create second route fixture.');
        }

        expect(
            validateRoadConstruction(secondRoad.network, {
                controlPoint: { x: 5, z: 5 },
                endNodeId: null,
                endPoint: { x: 0, z: 5 },
                profile: 'one-way-one-lane',
                startNodeId: null,
                startPoint: { x: 10, z: 0 },
            }),
        ).toEqual({ isValid: false, reason: 'invalid-route' });
    });
});

describe('createMemoizedRoadConstructionValidator', () => {
    const candidate: RoadConstructionCandidate = {
        controlPoint: { x: 0, z: 4 },
        endNodeId: null,
        endPoint: { x: 5, z: 0 },
        profile: 'two-lane',
        startNodeId: null,
        startPoint: { x: -5, z: 0 },
    };

    it('reuses the result for the same network and an equal candidate', () => {
        const validate: Mock<() => RoadPreviewValidation> = vi.fn(
            (): RoadPreviewValidation => ({
                isValid: true,
            }),
        );
        const memoizedValidate: (
            network: RoadNetwork,
            candidate: RoadConstructionCandidate,
        ) => RoadPreviewValidation =
            createMemoizedRoadConstructionValidator(validate);
        const network: RoadNetwork = createRoadNetwork();

        const firstResult: RoadPreviewValidation = memoizedValidate(
            network,
            candidate,
        );
        const secondResult: RoadPreviewValidation = memoizedValidate(network, {
            ...candidate,
            controlPoint: { x: 0, z: 4 },
            endPoint: { x: 5, z: 0 },
        });

        expect(secondResult).toBe(firstResult);
        expect(validate).toHaveBeenCalledTimes(1);
    });

    it('validates again when the network or candidate changes', () => {
        const validate: Mock<() => RoadPreviewValidation> = vi.fn(
            (): RoadPreviewValidation => ({
                isValid: true,
            }),
        );
        const memoizedValidate: (
            network: RoadNetwork,
            candidate: RoadConstructionCandidate,
        ) => RoadPreviewValidation =
            createMemoizedRoadConstructionValidator(validate);
        const network: RoadNetwork = createRoadNetwork();

        memoizedValidate(network, candidate);
        memoizedValidate(network, { ...candidate, endPoint: { x: 5, z: 1 } });
        memoizedValidate(network, { ...candidate, endNodeId: 'node-1' });
        memoizedValidate(network, { ...candidate, profile: 'four-lane' });
        memoizedValidate(network, {
            endNodeId: candidate.endNodeId,
            endPoint: candidate.endPoint,
            profile: candidate.profile,
            startNodeId: candidate.startNodeId,
            startPoint: candidate.startPoint,
        });
        memoizedValidate(createRoadNetwork(), candidate);

        expect(validate).toHaveBeenCalledTimes(6);
    });
});

/**
 * Creates two collinear segments that share a node at the origin.
 */
function createJoinedRoadNetwork(): RoadNetwork {
    const westRoad: InsertRoadSegmentResult = insertRoadSegment(
        createRoadNetwork(),
        null,
        { x: -10, z: 0 },
        null,
        { x: 0, z: 0 },
    );

    if (!westRoad.success) {
        throw new Error('Failed to create west road fixture.');
    }

    const sharedNodeId: string = westRoad.segments[0]?.endNodeId ?? null;
    const eastRoad: InsertRoadSegmentResult = insertRoadSegment(
        westRoad.network,
        sharedNodeId,
        { x: 0, z: 0 },
        null,
        { x: 10, z: 0 },
    );

    if (!eastRoad.success || eastRoad.network.segments.length !== 2) {
        throw new Error('Failed to create east road fixture.');
    }

    return eastRoad.network;
}

function createTwoRoadNetwork(): RoadNetwork {
    const horizontalRoad: InsertRoadSegmentResult = insertRoadSegment(
        createRoadNetwork(),
        null,
        { x: -10, z: 0 },
        null,
        { x: 10, z: 0 },
    );

    if (!horizontalRoad.success) {
        throw new Error('Failed to create horizontal road fixture.');
    }

    const verticalRoad: InsertRoadSegmentResult = insertRoadSegment(
        horizontalRoad.network,
        null,
        { x: 0, z: -10 },
        null,
        { x: 0, z: 10 },
    );

    if (!verticalRoad.success) {
        throw new Error('Failed to create vertical road fixture.');
    }

    return verticalRoad.network;
}

describe('minimum junction angle', () => {
    const DEGREES_TO_RADIANS: number = Math.PI / 180;
    const ACUTE: RoadPreviewValidation = {
        isValid: false,
        reason: 'junction-too-acute',
    };

    function createMainRoad(): RoadNetwork {
        const result: InsertRoadSegmentResult = insertRoadSegment(
            createRoadNetwork(),
            null,
            { x: -40, z: 0 },
            null,
            { x: 40, z: 0 },
            'two-lane',
        );
        if (!result.success) throw new Error('Failed to create the main road.');

        return result.network;
    }

    function pointAt(degrees: number, distance: number): RoadPoint {
        return {
            x: distance * Math.cos(degrees * DEGREES_TO_RADIANS),
            z: distance * Math.sin(degrees * DEGREES_TO_RADIANS),
        };
    }

    function createCandidate(
        startPoint: RoadPoint,
        endPoint: RoadPoint,
        controlPoint?: RoadPoint,
    ): RoadConstructionCandidate {
        return {
            startNodeId: null,
            startPoint,
            endNodeId: null,
            endPoint,
            profile: 'two-lane',
            ...(controlPoint === undefined ? {} : { controlPoint }),
        };
    }

    it.each([5, 10, 19, 161, 175])(
        'rejects a road that joins another road at %s degrees',
        (degrees) => {
            expect(
                validateRoadConstruction(
                    createMainRoad(),
                    createCandidate({ x: 0, z: 0 }, pointAt(degrees, 35)),
                ),
            ).toEqual(ACUTE);
        },
    );

    it.each([20, 21, 45, 90, 160])(
        'accepts a road that joins another road at %s degrees',
        (degrees) => {
            expect(
                validateRoadConstruction(
                    createMainRoad(),
                    createCandidate({ x: 0, z: 0 }, pointAt(degrees, 35)),
                ),
            ).toEqual({ isValid: true });
        },
    );

    it('rejects a crossing that is too sharp', () => {
        expect(
            validateRoadConstruction(
                createMainRoad(),
                createCandidate(pointAt(195, 35), pointAt(15, 35)),
            ),
        ).toEqual(ACUTE);
    });

    it('measures a curved road by its direction at the junction', () => {
        const endPoint: RoadPoint = { x: 25, z: 35 };

        expect(
            validateRoadConstruction(
                createMainRoad(),
                createCandidate({ x: 0, z: 0 }, endPoint, pointAt(10, 25)),
            ),
        ).toEqual(ACUTE);
        expect(
            validateRoadConstruction(
                createMainRoad(),
                createCandidate({ x: 0, z: 0 }, endPoint, pointAt(30, 25)),
            ),
        ).toEqual({ isValid: true });
    });

    it('keeps a network with an existing sharp junction editable', () => {
        const sharp: InsertRoadSegmentResult = insertRoadSegment(
            createMainRoad(),
            null,
            { x: 0, z: 0 },
            null,
            pointAt(12, 35),
            'two-lane',
        );
        if (!sharp.success) throw new Error('Failed to create a sharp road.');

        expect(
            validateRoadConstruction(
                sharp.network,
                createCandidate({ x: 0, z: 0 }, { x: 0, z: -30 }),
            ),
        ).toEqual({ isValid: true });
    });
});
