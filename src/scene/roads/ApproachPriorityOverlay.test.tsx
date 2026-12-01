import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PERPENDICULAR_T_JUNCTION_NETWORK } from '#/roads/junctionRounding.fixture';
import { sceneColors } from '#/shared/theme/colors';
import { buildLaneGraph } from '#/traffic/lanes/laneGraph';
import { useApproachPriorityStore } from '#/state/approachPriorityStore';
import { ApproachPriorityOverlay } from '#/scene/roads/ApproachPriorityOverlay';

vi.mock('@react-three/drei', () => ({
    Line: ({ color }: { readonly color: string }) => (
        <span data-priority-line data-color={color} />
    ),
    Text: ({ children }: { readonly children: ReactNode }) => (
        <span>{children}</span>
    ),
}));

describe('ApproachPriorityOverlay', () => {
    it('labels the selected approach independently of its priority control', () => {
        useApproachPriorityStore.setState({
            isActive: true,
            nodeId: 'junction',
            segmentId: 'main-west',
        });
        const graph = buildLaneGraph(PERPENDICULAR_T_JUNCTION_NETWORK);

        render(
            <ApproachPriorityOverlay
                graph={graph}
                network={PERPENDICULAR_T_JUNCTION_NETWORK}
            />,
        );

        expect(screen.getAllByText('SELECTED').length).toBeGreaterThan(0);
        expect(
            document.querySelectorAll(
                `[data-priority-line][data-color="${sceneColors.laneHover}"]`,
            ).length,
        ).toBeGreaterThan(0);
    });
});
