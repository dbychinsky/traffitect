import type { RoadNetwork } from '#/roads/network';

/**
 * Captures the acute junction built through the Canvas road editor for M8.1.
 *
 * The network has a four-lane main road and three curved two-lane branches.
 */
export const ACUTE_EDITOR_JUNCTION_NETWORK: RoadNetwork = {
    nodes: [
        {
            id: 'node-1',
            point: { x: -12.813680506322438, z: 12.056676578326787 },
        },
        {
            id: 'node-2',
            point: { x: 16.057578574733448, z: -7.190829475710455 },
        },
        {
            id: 'node-3',
            point: { x: -3.3049711758896994, z: 5.717537024704966 },
        },
        {
            id: 'node-4',
            point: { x: -9.146608989313204, z: -11.879361304360941 },
        },
        {
            id: 'node-5',
            point: { x: 3.2642557709037643, z: 1.3380523935093267 },
        },
        {
            id: 'node-6',
            point: { x: 4.080689135204443, z: -13.418366029813058 },
        },
        {
            id: 'node-7',
            point: { x: 8.519637328338543, z: -2.165535311447189 },
        },
        {
            id: 'node-8',
            point: { x: -2.480946725228982, z: -12.083777213696102 },
        },
    ],
    segments: [
        {
            id: 'segment-1',
            startNodeId: 'node-1',
            endNodeId: 'node-3',
            profile: 'four-lane',
        },
        {
            id: 'segment-2',
            startNodeId: 'node-3',
            endNodeId: 'node-5',
            profile: 'four-lane',
        },
        {
            id: 'segment-4',
            startNodeId: 'node-5',
            endNodeId: 'node-7',
            profile: 'four-lane',
        },
        {
            id: 'segment-6',
            startNodeId: 'node-7',
            endNodeId: 'node-2',
            profile: 'four-lane',
        },
        {
            id: 'segment-3',
            startNodeId: 'node-3',
            endNodeId: 'node-4',
            profile: 'two-lane',
            controlPoint: { x: -6.194623441654059, z: -2.9870281590804098 },
        },
        {
            id: 'segment-5',
            startNodeId: 'node-5',
            endNodeId: 'node-6',
            profile: 'two-lane',
            controlPoint: { x: 2.0674358279081932, z: -4.488797216631589 },
        },
        {
            id: 'segment-7',
            startNodeId: 'node-7',
            endNodeId: 'node-8',
            profile: 'two-lane',
            controlPoint: { x: 4.869879258736612, z: -6.357092837183874 },
        },
    ],
};
