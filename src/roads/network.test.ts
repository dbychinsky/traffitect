import { describe, expect, it } from 'vitest';
import {
    addCurvedRoadSegment,
    addRoadSegment,
    createRoadNetwork,
    findNearestRoadConnection,
    findNearestRoadDirection,
    findNearestRoadNode,
    findNearestRoadSegment,
    findRoadDirectionAtHit,
    getConnectedNodeIds,
    insertCurvedRoadSegment,
    insertRoadSegment,
    removeRoadSection,
    resolveRoadSegmentPoints,
    type AddRoadSegmentResult,
    type InsertCurvedRoadSegmentResult,
    type InsertRoadSegmentResult,
    type RoadConnection,
    type RoadNode,
    type RoadSegment,
    type RoadSegmentHit,
    type RemoveRoadSectionResult,
    type RoadNetwork,
} from '#/roads/network';
import type { RoadPoint } from '#/roads/model';
import type { TrafficSign } from '#/roads/trafficSigns';

type AddedRoadSegment = Extract<
    AddRoadSegmentResult,
    { readonly success: true }
>;
type InsertedCurvedRoadSegment = Extract<
    InsertCurvedRoadSegmentResult,
    { readonly success: true }
>;
type InsertedRoadSegment = Extract<
    InsertRoadSegmentResult,
    { readonly success: true }
>;

const FIRST_POINT: RoadPoint = { x: 0, z: 0 };
const SECOND_POINT: RoadPoint = { x: 10, z: 0 };

describe('road network', () => {
    it('creates two nodes and one segment for an isolated road', () => {
        const result: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );

        expect(result.network.nodes).toHaveLength(2);
        expect(result.network.segments).toEqual([
            {
                id: 'segment-1',
                startNodeId: 'node-1',
                endNodeId: 'node-2',
                profile: 'two-lane',
            },
        ]);
    });

    it('stores one-way direction from the start node to the end node', () => {
        const result: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
                'one-way-two-lane',
            ),
        );

        expect(result.segment).toEqual({
            id: 'segment-1',
            startNodeId: 'node-1',
            endNodeId: 'node-2',
            profile: 'one-way-two-lane',
        });
    });

    it('reuses an existing endpoint node when continuing a road', () => {
        const firstRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );
        const continuedRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                firstRoad.network,
                firstRoad.segment.endNodeId,
                SECOND_POINT,
                null,
                { x: 20, z: 0 },
            ),
        );

        expect(continuedRoad.network.nodes).toHaveLength(3);
        expect(continuedRoad.segment.startNodeId).toBe(
            firstRoad.segment.endNodeId,
        );
    });

    it('reuses both existing endpoint nodes when connecting roads', () => {
        const firstRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );
        const secondRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(firstRoad.network, null, { x: 20, z: 0 }, null, {
                x: 30,
                z: 0,
            }),
        );
        const connectingRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                secondRoad.network,
                firstRoad.segment.endNodeId,
                SECOND_POINT,
                secondRoad.segment.startNodeId,
                { x: 20, z: 0 },
            ),
        );

        expect(connectingRoad.network.nodes).toHaveLength(4);
        expect(connectingRoad.segment.startNodeId).toBe(
            firstRoad.segment.endNodeId,
        );
        expect(connectingRoad.segment.endNodeId).toBe(
            secondRoad.segment.startNodeId,
        );
    });

    it('forms one connected component for three connected roads', () => {
        const firstRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );
        const secondRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                firstRoad.network,
                firstRoad.segment.endNodeId,
                SECOND_POINT,
                null,
                { x: 20, z: 0 },
            ),
        );
        const thirdRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                secondRoad.network,
                secondRoad.segment.endNodeId,
                { x: 20, z: 0 },
                null,
                { x: 30, z: 0 },
            ),
        );

        expect(
            getConnectedNodeIds(
                thirdRoad.network,
                firstRoad.segment.startNodeId,
            ),
        ).toHaveLength(4);
    });

    it('keeps unrelated roads in separate components', () => {
        const firstRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );
        const secondRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(firstRoad.network, null, { x: 0, z: 10 }, null, {
                x: 10,
                z: 10,
            }),
        );

        expect(
            getConnectedNodeIds(
                secondRoad.network,
                firstRoad.segment.startNodeId,
            ),
        ).toHaveLength(2);
        expect(
            getConnectedNodeIds(
                secondRoad.network,
                secondRoad.segment.startNodeId,
            ),
        ).toHaveLength(2);
    });

    it('does not connect roads that only cross in the middle', () => {
        const horizontalRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(createRoadNetwork(), null, { x: -5, z: 0 }, null, {
                x: 5,
                z: 0,
            }),
        );
        const verticalRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                horizontalRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 5 },
            ),
        );

        expect(
            getConnectedNodeIds(
                verticalRoad.network,
                horizontalRoad.segment.startNodeId,
            ),
        ).toHaveLength(2);
    });

    it('splits both roads into a connected X intersection', () => {
        const horizontalRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(createRoadNetwork(), null, { x: -5, z: 0 }, null, {
                x: 5,
                z: 0,
            }),
        );
        const intersection: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                horizontalRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 5 },
            ),
        );

        expect(intersection.network.nodes).toHaveLength(5);
        expect(intersection.network.segments).toHaveLength(4);
        expect(intersection.network.segments[0].id).toBe('segment-1');
        expect(
            getConnectedNodeIds(
                intersection.network,
                horizontalRoad.segment.startNodeId,
            ),
        ).toHaveLength(5);
    });

    it('keeps a sign on the far approach when its road is split', () => {
        const road: AddedRoadSegment = expectSuccess(
            addRoadSegment(createRoadNetwork(), null, { x: -5, z: 0 }, null, {
                x: 5,
                z: 0,
            }),
        );
        const sign: TrafficSign = {
            headingRadians: 0,
            id: 'traffic-sign:node-2:segment-1',
            nodeId: road.segment.endNodeId,
            position: { x: 4.5, z: 0.8 },
            segmentId: road.segment.id,
            type: 'stop',
        };
        const result: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                { ...road.network, trafficSigns: [sign] },
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 5 },
            ),
        );
        const farSegment: RoadSegment | undefined =
            result.network.segments.find(
                (segment) => segment.endNodeId === road.segment.endNodeId,
            );

        expect(farSegment).toBeDefined();
        expect(result.network.trafficSigns).toEqual([
            {
                ...sign,
                id: `traffic-sign:${sign.nodeId}:${farSegment?.id}`,
                segmentId: farSegment?.id,
            },
        ]);
    });

    it('preserves signs when inserting an unrelated curved road', () => {
        const road: AddedRoadSegment = expectSuccess(
            addRoadSegment(createRoadNetwork(), null, { x: -5, z: 0 }, null, {
                x: 5,
                z: 0,
            }),
        );
        const sign: TrafficSign = {
            headingRadians: 0,
            id: 'traffic-sign:node-2:segment-1',
            nodeId: road.segment.endNodeId,
            position: { x: 4.5, z: 0.8 },
            segmentId: road.segment.id,
            type: 'yield',
        };
        const result: InsertedCurvedRoadSegment = expectCurvedInsertionSuccess(
            insertCurvedRoadSegment(
                { ...road.network, trafficSigns: [sign] },
                null,
                { x: 10, z: 0 },
                { x: 15, z: 5 },
                null,
                { x: 20, z: 0 },
            ),
        );

        expect(result.network.trafficSigns).toEqual([sign]);
    });

    it('preserves road profiles when an intersection splits a segment', () => {
        const wideRoad: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                null,
                { x: 5, z: 0 },
                'four-lane',
            ),
        );
        const intersection: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                wideRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 5 },
                'two-lane',
            ),
        );

        expect(
            intersection.network.segments.filter(
                (segment) => segment.profile === 'four-lane',
            ),
        ).toHaveLength(2);
        expect(intersection.segments).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ profile: 'two-lane' }),
            ]),
        );
    });

    it('keeps a curved segment intact when a straight road crosses its chord', () => {
        const curvedRoad: AddedRoadSegment = expectSuccess(
            addCurvedRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                { x: 0, z: 5 },
                null,
                { x: 5, z: 0 },
            ),
        );
        const crossingRoad: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(curvedRoad.network, null, { x: 0, z: -5 }, null, {
                x: 0,
                z: 1,
            }),
        );

        expect(crossingRoad.network.segments).toHaveLength(2);
        expect(crossingRoad.network.segments[0]).toEqual(
            expect.objectContaining({
                controlPoint: { x: 0, z: 5 },
            }),
        );
    });

    it('splits a straight road when a curved road starts from its midpoint', () => {
        const straightRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                null,
                { x: 5, z: 0 },
                'four-lane',
            ),
        );
        const curvedRoad: InsertedCurvedRoadSegment =
            expectCurvedInsertionSuccess(
                insertCurvedRoadSegment(
                    straightRoad.network,
                    null,
                    { x: 0, z: 0 },
                    { x: 0, z: 3 },
                    null,
                    { x: 5, z: 3 },
                    'two-lane',
                ),
            );

        expect(curvedRoad.network.nodes).toHaveLength(4);
        expect(curvedRoad.network.segments).toHaveLength(3);
        expect(
            curvedRoad.network.segments.filter(
                (segment) => segment.profile === 'four-lane',
            ),
        ).toHaveLength(2);
        expect(curvedRoad.segments[0]).toEqual(
            expect.objectContaining({
                controlPoint: { x: 0, z: 3 },
                profile: 'two-lane',
            }),
        );
    });

    it('splits both roads when two curved roads cross', () => {
        const firstCurve: AddedRoadSegment = expectSuccess(
            addCurvedRoadSegment(
                createRoadNetwork(),
                null,
                { x: -10, z: 0 },
                { x: 0, z: 10 },
                null,
                { x: 10, z: 0 },
            ),
        );
        const secondCurve: InsertedCurvedRoadSegment =
            expectCurvedInsertionSuccess(
                insertCurvedRoadSegment(
                    firstCurve.network,
                    null,
                    { x: -4, z: 12 },
                    { x: 6, z: 2 },
                    null,
                    { x: 4, z: -4 },
                ),
            );

        expect(secondCurve.network.nodes).toHaveLength(5);
        expect(secondCurve.network.segments).toHaveLength(4);
        expect(
            secondCurve.network.segments.every(
                (segment) => segment.controlPoint !== undefined,
            ),
        ).toBe(true);
    });

    it('splits both roads when a curved road crosses a straight road', () => {
        const straightRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(createRoadNetwork(), null, { x: 0, z: -3 }, null, {
                x: 0,
                z: 3,
            }),
        );
        const curvedRoad: InsertedCurvedRoadSegment =
            expectCurvedInsertionSuccess(
                insertCurvedRoadSegment(
                    straightRoad.network,
                    null,
                    { x: -5, z: -5 },
                    { x: 0, z: 5 },
                    null,
                    { x: 5, z: -5 },
                ),
            );

        expect(curvedRoad.network.nodes).toHaveLength(5);
        expect(curvedRoad.network.segments).toHaveLength(4);
        expect(curvedRoad.segments).toHaveLength(2);
        expect(
            curvedRoad.network.nodes.some(
                (node) => node.point.x === 0 && node.point.z === 0,
            ),
        ).toBe(true);
    });

    it('splits an existing curve when a straight road crosses it twice', () => {
        const curve: AddedRoadSegment = expectSuccess(
            addCurvedRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                { x: 0, z: 8 },
                null,
                { x: 5, z: 0 },
                'four-lane',
            ),
        );
        const result: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(curve.network, null, { x: -8, z: 3 }, null, {
                x: 8,
                z: 3,
            }),
        );
        expect(result.network.segments).toHaveLength(6);
        expect(
            result.network.segments.filter((s) => s.controlPoint !== undefined),
        ).toHaveLength(3);
        expect(
            getConnectedNodeIds(result.network, result.network.nodes[0].id),
        ).toHaveLength(6);
        expect(
            result.network.nodes
                .filter((n) => Math.abs(n.point.z - 3) < 1e-8)
                .map((n) => n.point.x)
                .sort((a, b) => a - b),
        ).toEqual([-8, -2.5, 2.5, 8]);
    });

    it('snaps to the actual curved surface rather than its chord', () => {
        const curve: AddedRoadSegment = expectSuccess(
            addCurvedRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                { x: 0, z: 8 },
                null,
                { x: 5, z: 0 },
            ),
        );
        const connection: RoadConnection | null = findNearestRoadConnection(
            curve.network,
            {
                x: 0,
                z: 4.2,
            },
        );
        expect(connection?.point.x).toBeCloseTo(0, 6);
        expect(connection?.point.z).toBeCloseTo(4, 6);
        expect(
            findNearestRoadConnection(curve.network, { x: 0, z: 0 }),
        ).toBeNull();
    });

    it.each(['straight', 'curved'] as const)(
        'connects a new %s road to the middle of a curve',
        (shape) => {
            const curve: AddedRoadSegment = expectSuccess(
                addCurvedRoadSegment(
                    createRoadNetwork(),
                    null,
                    { x: -5, z: 0 },
                    { x: 0, z: 8 },
                    null,
                    { x: 5, z: 0 },
                    'four-lane',
                ),
            );
            const result: InsertedRoadSegment = expectInsertionSuccess(
                shape === 'straight'
                    ? insertRoadSegment(
                          curve.network,
                          null,
                          { x: 0, z: 8 },
                          null,
                          { x: 0, z: 4 },
                      )
                    : insertCurvedRoadSegment(
                          curve.network,
                          null,
                          { x: 4, z: 8 },
                          { x: 0, z: 8 },
                          null,
                          { x: 0, z: 4 },
                      ),
            );
            expect(result.network.segments).toHaveLength(3);
            expect(result.network.nodes).toHaveLength(4);
            const joint: RoadNode = result.network.nodes.find(
                (n) =>
                    Math.abs(n.point.x) < 1e-8 &&
                    Math.abs(n.point.z - 4) < 1e-8,
            )!;
            expect(
                result.network.segments.filter(
                    (s) =>
                        s.startNodeId === joint.id || s.endNodeId === joint.id,
                ),
            ).toHaveLength(3);
            expect(
                result.network.segments
                    .filter((s) => s.profile === 'four-lane')
                    .map((s) => s.controlPoint),
            ).toEqual([
                { x: expect.closeTo(-2.5, 10), z: expect.closeTo(4, 10) },
                { x: expect.closeTo(2.5, 10), z: expect.closeTo(4, 10) },
            ]);
        },
    );

    it('handles a tangent contact once and preserves a connected graph', () => {
        const curve: AddedRoadSegment = expectSuccess(
            addCurvedRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                { x: 0, z: 8 },
                null,
                { x: 5, z: 0 },
            ),
        );
        const result: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(curve.network, null, { x: -8, z: 4 }, null, {
                x: 8,
                z: 4,
            }),
        );
        expect(result.network.nodes).toHaveLength(5);
        expect(result.network.segments).toHaveLength(4);
        expect(
            getConnectedNodeIds(result.network, result.network.nodes[0].id),
        ).toHaveLength(5);
    });

    it('does not reject a curve because an intersection creates a short piece', () => {
        const straight: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -4.95, z: -5 },
                null,
                { x: -4.95, z: 5 },
            ),
        );
        const result: InsertedRoadSegment = expectInsertionSuccess(
            insertCurvedRoadSegment(
                straight.network,
                null,
                { x: -5, z: 0 },
                { x: 0, z: 8 },
                null,
                { x: 5, z: 0 },
            ),
        );
        expect(result.network.segments).toHaveLength(4);
        expect(result.segments).toHaveLength(2);
    });

    it('rejects a duplicate curve atomically but permits a different path between the same nodes', () => {
        const original: InsertedRoadSegment = expectInsertionSuccess(
            insertCurvedRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                { x: 0, z: 8 },
                null,
                { x: 5, z: 0 },
            ),
        );
        const before: string = JSON.stringify(original.network);
        expect(
            insertCurvedRoadSegment(
                original.network,
                null,
                { x: 5, z: 0 },
                { x: 0, z: 8 },
                null,
                { x: -5, z: 0 },
            ),
        ).toEqual({ success: false, error: 'duplicate-segment' });
        expect(
            insertCurvedRoadSegment(
                original.network,
                'missing',
                { x: -5, z: 0 },
                { x: 0, z: 8 },
                null,
                { x: 5, z: 0 },
            ),
        ).toEqual({ success: false, error: 'invalid-node' });
        const other: InsertedRoadSegment = expectInsertionSuccess(
            insertCurvedRoadSegment(
                original.network,
                null,
                { x: -5, z: 0 },
                { x: 0, z: -8 },
                null,
                { x: 5, z: 0 },
            ),
        );
        expect(other.network.nodes).toHaveLength(2);
        expect(other.network.segments).toHaveLength(2);
        expect(JSON.stringify(original.network)).toBe(before);
    });

    it('allows a curve to cross the same straight road twice', () => {
        const straight: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                createRoadNetwork(),
                null,
                { x: -8, z: 3 },
                null,
                { x: 8, z: 3 },
            ),
        );
        const result: InsertedCurvedRoadSegment = expectCurvedInsertionSuccess(
            insertCurvedRoadSegment(
                straight.network,
                null,
                { x: -5, z: 0 },
                { x: 0, z: 8 },
                null,
                { x: 5, z: 0 },
                'four-lane',
            ),
        );
        expect(result.network.segments).toHaveLength(6);
        expect(result.segments.map((s) => s.controlPoint)).toEqual([
            { x: -3.75, z: 2 },
            { x: 0, z: 5 },
            { x: 3.75, z: 2 },
        ]);
    });

    it.each([false, true])(
        'rejects a repeated curve after splitting it at an intersection (reversed: %s)',
        (isReversed) => {
            const original: InsertedRoadSegment = expectInsertionSuccess(
                insertCurvedRoadSegment(
                    createRoadNetwork(),
                    null,
                    { x: -5, z: 0 },
                    { x: 0, z: 8 },
                    null,
                    { x: 5, z: 0 },
                ),
            );
            const split: InsertedRoadSegment = expectInsertionSuccess(
                insertRoadSegment(
                    original.network,
                    null,
                    { x: 0, z: -4 },
                    null,
                    { x: 0, z: 8 },
                ),
            );
            const before: string = JSON.stringify(split.network);
            const result: InsertRoadSegmentResult = insertCurvedRoadSegment(
                split.network,
                null,
                { x: isReversed ? 5 : -5, z: 0 },
                { x: 0, z: 8 },
                null,
                { x: isReversed ? -5 : 5, z: 0 },
            );

            expect(result).toEqual({
                success: false,
                error: 'duplicate-segment',
            });
            expect(JSON.stringify(split.network)).toBe(before);
        },
    );

    it.each([
        {
            name: 'contained',
            start: { x: -2.5, z: 3 },
            control: { x: -1.25, z: 4 },
            end: { x: 0, z: 4 },
        },
        {
            name: 'partially overlapping',
            start: { x: -2.5, z: 3 },
            control: { x: 1.25, z: 6 },
            end: { x: 5, z: 0 },
        },
        {
            name: 'covering',
            start: { x: -5, z: 0 },
            control: { x: 0, z: 8 },
            end: { x: 5, z: 0 },
        },
    ])(
        'rejects a $name interval of the same quadratic curve',
        ({ start, control, end }) => {
            const original: InsertedRoadSegment = expectInsertionSuccess(
                insertCurvedRoadSegment(
                    createRoadNetwork(),
                    null,
                    { x: -5, z: 0 },
                    { x: -1.25, z: 6 },
                    null,
                    { x: 2.5, z: 3 },
                ),
            );
            const before: string = JSON.stringify(original.network);

            expect(
                insertCurvedRoadSegment(
                    original.network,
                    null,
                    start,
                    control,
                    null,
                    end,
                ),
            ).toEqual({ success: false, error: 'duplicate-segment' });
            expect(JSON.stringify(original.network)).toBe(before);
        },
    );

    it('allows adjacent intervals of the same quadratic curve', () => {
        const first: InsertedRoadSegment = expectInsertionSuccess(
            insertCurvedRoadSegment(
                createRoadNetwork(),
                null,
                { x: -5, z: 0 },
                { x: -2.5, z: 4 },
                null,
                { x: 0, z: 4 },
            ),
        );
        const second: InsertedRoadSegment = expectInsertionSuccess(
            insertCurvedRoadSegment(
                first.network,
                null,
                { x: 0, z: 4 },
                { x: 2.5, z: 4 },
                null,
                { x: 5, z: 0 },
            ),
        );

        expect(second.network.segments).toHaveLength(2);
        expect(
            getConnectedNodeIds(second.network, first.network.nodes[0].id),
        ).toHaveLength(3);
    });

    it.each(['straight-first', 'curve-first', 'curves-only'] as const)(
        'rejects collinear road overlaps atomically (%s)',
        (constructionOrder) => {
            const original: InsertedRoadSegment = expectInsertionSuccess(
                constructionOrder === 'straight-first'
                    ? insertRoadSegment(
                          createRoadNetwork(),
                          null,
                          { x: -5, z: 0 },
                          null,
                          { x: 5, z: 0 },
                      )
                    : insertCurvedRoadSegment(
                          createRoadNetwork(),
                          null,
                          { x: -5, z: 0 },
                          { x: 0, z: 0 },
                          null,
                          { x: 5, z: 0 },
                      ),
            );
            const before: string = JSON.stringify(original.network);
            const intervals: readonly (readonly [RoadPoint, RoadPoint])[] = [
                [
                    { x: -5, z: 0 },
                    { x: 5, z: 0 },
                ],
                [
                    { x: 5, z: 0 },
                    { x: -5, z: 0 },
                ],
                [
                    { x: 0, z: 0 },
                    { x: 10, z: 0 },
                ],
            ];

            for (const [start, end] of intervals) {
                const result: InsertRoadSegmentResult =
                    constructionOrder === 'curve-first'
                        ? insertRoadSegment(
                              original.network,
                              null,
                              start,
                              null,
                              end,
                          )
                        : insertCurvedRoadSegment(
                              original.network,
                              null,
                              start,
                              { x: 3, z: 0 },
                              null,
                              end,
                          );

                expect(result).toEqual({
                    success: false,
                    error: 'duplicate-segment',
                });
                expect(JSON.stringify(original.network)).toBe(before);
            }
        },
    );

    it.each([false, true])(
        'rejects collinear overlap beyond a curve endpoint (curve first: %s)',
        (isCurveFirst) => {
            const curve: InsertedRoadSegment = expectInsertionSuccess(
                insertCurvedRoadSegment(
                    createRoadNetwork(),
                    null,
                    { x: 0, z: 0 },
                    { x: 20, z: 0 },
                    null,
                    { x: 10, z: 0 },
                ),
            );
            const straight: InsertedRoadSegment = expectInsertionSuccess(
                insertRoadSegment(
                    createRoadNetwork(),
                    null,
                    { x: 12, z: 0 },
                    null,
                    { x: 16, z: 0 },
                ),
            );
            const result: InsertRoadSegmentResult = isCurveFirst
                ? insertRoadSegment(
                      curve.network,
                      null,
                      { x: 12, z: 0 },
                      null,
                      { x: 16, z: 0 },
                  )
                : insertCurvedRoadSegment(
                      straight.network,
                      null,
                      { x: 0, z: 0 },
                      { x: 20, z: 0 },
                      null,
                      { x: 10, z: 0 },
                  );

            expect(result).toEqual({
                success: false,
                error: 'duplicate-segment',
            });
        },
    );

    it('rejects overlap with a returning curve piece whose endpoints share a node', () => {
        const curve: InsertedRoadSegment = expectInsertionSuccess(
            insertCurvedRoadSegment(
                createRoadNetwork(),
                null,
                { x: 0, z: 0 },
                { x: 20, z: 0 },
                null,
                { x: 10, z: 0 },
            ),
        );
        const split: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(curve.network, null, { x: 12, z: -2 }, null, {
                x: 12,
                z: 2,
            }),
        );
        const before: string = JSON.stringify(split.network);

        expect(
            insertRoadSegment(split.network, null, { x: 12, z: 0 }, null, {
                x: 14,
                z: 0,
            }),
        ).toEqual({ success: false, error: 'duplicate-segment' });
        expect(JSON.stringify(split.network)).toBe(before);
    });

    it('does not treat a collinear control point as the extent of the road', () => {
        const curve: InsertedRoadSegment = expectInsertionSuccess(
            insertCurvedRoadSegment(
                createRoadNetwork(),
                null,
                { x: 0, z: 0 },
                { x: 20, z: 0 },
                null,
                { x: 10, z: 0 },
            ),
        );
        const separateRoad: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(curve.network, null, { x: 15, z: 0 }, null, {
                x: 18,
                z: 0,
            }),
        );

        expect(separateRoad.network.segments).toHaveLength(2);
        expect(
            getConnectedNodeIds(
                separateRoad.network,
                curve.network.nodes[0].id,
            ),
        ).toHaveLength(2);
    });

    it.each([false, true])(
        'allows collinear endpoint contact (curve first: %s)',
        (isCurveFirst) => {
            const first: InsertedRoadSegment = expectInsertionSuccess(
                isCurveFirst
                    ? insertCurvedRoadSegment(
                          createRoadNetwork(),
                          null,
                          { x: -5, z: 0 },
                          { x: 0, z: 0 },
                          null,
                          { x: 5, z: 0 },
                      )
                    : insertRoadSegment(
                          createRoadNetwork(),
                          null,
                          { x: -5, z: 0 },
                          null,
                          { x: 5, z: 0 },
                      ),
            );
            const second: InsertedRoadSegment = expectInsertionSuccess(
                isCurveFirst
                    ? insertRoadSegment(
                          first.network,
                          null,
                          { x: 5, z: 0 },
                          null,
                          { x: 10, z: 0 },
                      )
                    : insertCurvedRoadSegment(
                          first.network,
                          null,
                          { x: 5, z: 0 },
                          { x: 7, z: 0 },
                          null,
                          { x: 10, z: 0 },
                      ),
            );

            expect(second.network.segments).toHaveLength(2);
            expect(
                getConnectedNodeIds(second.network, first.network.nodes[0].id),
            ).toHaveLength(3);
        },
    );

    it('splits a road when a new road ends in its middle', () => {
        const horizontalRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(createRoadNetwork(), null, { x: -5, z: 0 }, null, {
                x: 5,
                z: 0,
            }),
        );
        const intersection: InsertedRoadSegment = expectInsertionSuccess(
            insertRoadSegment(
                horizontalRoad.network,
                null,
                { x: 0, z: -5 },
                null,
                { x: 0, z: 0 },
            ),
        );

        expect(intersection.network.nodes).toHaveLength(4);
        expect(intersection.network.segments).toHaveLength(3);
    });

    it('removes six metres toward the nearest node and keeps the remainder', () => {
        const road: AddedRoadSegment = expectSuccess(
            addRoadSegment(createRoadNetwork(), null, FIRST_POINT, null, {
                x: 20,
                z: 0,
            }),
        );
        const hit: RoadSegmentHit | null = findNearestRoadSegment(
            road.network,
            { x: 10, z: 0 },
        );

        expect(hit).not.toBeNull();
        const result: RemoveRoadSectionResult = removeRoadSection(
            road.network,
            road.segment.id,
            hit!.point,
        );

        expect(result.success).toBe(true);
        if (!result.success) {
            return;
        }

        expect(result.removedLength).toBeCloseTo(6, 6);
        expect(result.network.segments).toHaveLength(1);
        expect(result.network.nodes.map((node) => node.point)).toEqual(
            expect.arrayContaining([
                { x: 10, z: 0 },
                { x: 20, z: 0 },
            ]),
        );
    });

    it('removes only the available length when the nearest node is closer than six metres', () => {
        const road: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );
        const result: RemoveRoadSectionResult = removeRoadSection(
            road.network,
            road.segment.id,
            {
                x: 2,
                z: 0,
            },
        );

        expect(result.success).toBe(true);
        if (!result.success) {
            return;
        }

        expect(result.removedLength).toBeCloseTo(2, 6);
        expect(result.network.nodes.map((node) => node.point)).toEqual(
            expect.arrayContaining([
                { x: 2, z: 0 },
                { x: 10, z: 0 },
            ]),
        );
    });

    it.each([
        {
            name: 'straight',
            create: () =>
                expectSuccess(
                    addRoadSegment(
                        createRoadNetwork(),
                        null,
                        FIRST_POINT,
                        null,
                        { x: 6, z: 0 },
                    ),
                ),
        },
        {
            name: 'curved',
            create: () =>
                expectSuccess(
                    addCurvedRoadSegment(
                        createRoadNetwork(),
                        null,
                        FIRST_POINT,
                        { x: 1.5, z: 0.8 },
                        null,
                        { x: 3, z: 0 },
                    ),
                ),
        },
    ])(
        'removes the whole $name segment when it is at most six metres',
        ({ create }) => {
            const road: AddedRoadSegment = create();
            const result: RemoveRoadSectionResult = removeRoadSection(
                road.network,
                road.segment.id,
                {
                    x: 1.5,
                    z: 0,
                },
            );

            expect(result.success).toBe(true);
            if (!result.success) {
                return;
            }

            expect(result.removedLength).toBeLessThanOrEqual(6);
            expect(result.network.segments).toEqual([]);
            expect(result.network.nodes).toEqual([]);
        },
    );

    it('removes a section from a curved road by its path length', () => {
        const road: AddedRoadSegment = expectSuccess(
            addCurvedRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                { x: 10, z: 10 },
                null,
                { x: 20, z: 0 },
            ),
        );
        const hit: RoadSegmentHit | null = findNearestRoadSegment(
            road.network,
            { x: 10, z: 5 },
        );

        expect(hit).not.toBeNull();
        const result: RemoveRoadSectionResult = removeRoadSection(
            road.network,
            road.segment.id,
            hit!.point,
        );

        expect(result.success).toBe(true);
        if (!result.success) {
            return;
        }

        expect(result.removedLength).toBeCloseTo(6, 1);
        expect(result.network.segments[0].controlPoint).toBeDefined();
    });

    it('never removes more than six metres when a larger length is requested', () => {
        const road: AddedRoadSegment = expectSuccess(
            addRoadSegment(createRoadNetwork(), null, FIRST_POINT, null, {
                x: 20,
                z: 0,
            }),
        );
        const result: RemoveRoadSectionResult = removeRoadSection(
            road.network,
            road.segment.id,
            { x: 10, z: 0 },
            20,
        );

        expect(result.success).toBe(true);
        if (!result.success) {
            return;
        }

        expect(result.removedLength).toBeCloseTo(6, 6);
    });

    it('finds a projected connection in the middle of a road', () => {
        const road: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );

        expect(
            findNearestRoadConnection(road.network, { x: 5, z: 0.3 }),
        ).toEqual({ point: { x: 5, z: 0 }, nodeId: null });
    });

    it('finds the direction of the nearest nearby road', () => {
        const road: AddedRoadSegment = expectSuccess(
            addRoadSegment(createRoadNetwork(), null, { x: 0, z: 0 }, null, {
                x: 10,
                z: 10,
            }),
        );

        expect(
            findNearestRoadDirection(road.network, { x: 5, z: 2 }),
        ).toBeCloseTo(Math.PI / 4);
        expect(findNearestRoadDirection(road.network, { x: 5, z: 20 })).toBe(
            null,
        );
    });

    it('reaches a parallel road several road widths away', () => {
        const road: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                { x: 0, z: 0 },
                null,
                { x: 20, z: 0 },
                'four-lane',
            ),
        );

        expect(
            findNearestRoadDirection(road.network, { x: 10, z: 6.7 }),
        ).toBeCloseTo(0);
        expect(findNearestRoadDirection(road.network, { x: 10, z: 12 })).toBe(
            null,
        );
    });

    it('uses the tangent at the selected point of a curved road', () => {
        const road: AddedRoadSegment = expectSuccess(
            addCurvedRoadSegment(
                createRoadNetwork(),
                null,
                { x: 0, z: 0 },
                { x: 5, z: 10 },
                null,
                { x: 10, z: 0 },
            ),
        );
        const hit: RoadSegmentHit | null = findNearestRoadSegment(
            road.network,
            { x: 5, z: 5.2 },
        );

        expect(hit).not.toBeNull();
        expect(findRoadDirectionAtHit(road.network, hit!)).toBeCloseTo(0);
        expect(findNearestRoadDirection(road.network, { x: 5, z: 5.2 })).toBe(
            findRoadDirectionAtHit(road.network, hit!),
        );
    });

    it('finds a connection from the paved surface of a four-lane road', () => {
        const road: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
                'four-lane',
            ),
        );

        expect(
            findNearestRoadConnection(road.network, { x: 5, z: 1.1 }),
        ).toEqual({ point: { x: 5, z: 0 }, nodeId: null });
    });

    it('prioritizes a nearby endpoint over a projected midpoint', () => {
        const road: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );

        expect(
            findNearestRoadConnection(road.network, { x: 0.8, z: 0 }),
        ).toEqual({
            point: FIRST_POINT,
            nodeId: road.network.nodes[0].id,
        });
    });

    it('connects to a junction next to the road axis point under the pointer', () => {
        const network: RoadNetwork = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
                'four-lane',
            ),
        ).network;

        // The pointer is on the pavement edge, too far from the node itself.
        expect(findNearestRoadConnection(network, { x: 0.3, z: 1.1 })).toEqual({
            point: FIRST_POINT,
            nodeId: network.nodes[0].id,
        });
    });

    it('starts and ends a road at the junctions next to its end points', () => {
        const firstRoad: RoadNetwork = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        ).network;
        const network: RoadNetwork = expectSuccess(
            addRoadSegment(firstRoad, null, { x: 0, z: 8 }, null, {
                x: 10,
                z: 8,
            }),
        ).network;
        const [firstStart, , secondStart] = network.nodes;

        const result = insertRoadSegment(
            network,
            null,
            { x: 0.3, z: 0 },
            null,
            { x: 0.3, z: 8 },
        );

        expect(result.success && result.segments).toEqual([
            expect.objectContaining({
                startNodeId: firstStart.id,
                endNodeId: secondStart.id,
            }),
        ]);
        expect(result.success && result.network.nodes).toHaveLength(4);
    });

    it('rejects zero-length segments without changing the network', () => {
        const network: RoadNetwork = createRoadNetwork();
        const result: AddRoadSegmentResult = addRoadSegment(
            network,
            null,
            FIRST_POINT,
            null,
            FIRST_POINT,
        );

        expect(result).toEqual({
            success: false,
            error: 'zero-length-segment',
        });
        expect(network).toEqual(createRoadNetwork());
    });

    it('rejects duplicate segments in either direction', () => {
        const firstRoad: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );
        const duplicate: AddRoadSegmentResult = addRoadSegment(
            firstRoad.network,
            firstRoad.segment.endNodeId,
            SECOND_POINT,
            firstRoad.segment.startNodeId,
            FIRST_POINT,
        );

        expect(duplicate).toEqual({
            success: false,
            error: 'duplicate-segment',
        });
        expect(firstRoad.network.segments).toHaveLength(1);
    });

    it('rejects invalid node references atomically', () => {
        const network: RoadNetwork = createRoadNetwork();
        const result: AddRoadSegmentResult = addRoadSegment(
            network,
            'node-missing',
            FIRST_POINT,
            null,
            SECOND_POINT,
        );

        expect(result).toEqual({ success: false, error: 'invalid-node' });
        expect(network).toEqual(createRoadNetwork());
    });

    it('resolves preview and committed segment points from the same nodes', () => {
        const result: AddedRoadSegment = expectSuccess(
            addRoadSegment(
                createRoadNetwork(),
                null,
                FIRST_POINT,
                null,
                SECOND_POINT,
            ),
        );
        const segmentPoints: readonly [RoadPoint, RoadPoint] | null =
            resolveRoadSegmentPoints(result.network, result.segment);

        expect(segmentPoints).toEqual([FIRST_POINT, SECOND_POINT]);
        expect(findNearestRoadNode(result.network, { x: 10.2, z: 0 })).toBe(
            result.network.nodes[1],
        );
    });
});

function expectSuccess(result: AddRoadSegmentResult): AddedRoadSegment {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(
            `Expected a successful network operation, got ${result.error}`,
        );
    }

    return result;
}

function expectInsertionSuccess(
    result: InsertRoadSegmentResult,
): InsertedRoadSegment {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(
            `Expected a successful network insertion, got ${result.error}`,
        );
    }

    return result;
}

function expectCurvedInsertionSuccess(
    result: InsertCurvedRoadSegmentResult,
): InsertedCurvedRoadSegment {
    expect(result.success).toBe(true);

    if (!result.success) {
        throw new Error(
            `Expected a successful curved insertion, got ${result.error}`,
        );
    }

    return result;
}
