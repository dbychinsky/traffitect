import { act, fireEvent, render } from '@testing-library/react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useRoadEditorStore } from '#/state/roadEditorStore';

const mockCamera = {
    position: {
        distanceTo: () => 10,
    },
};

vi.mock('@react-three/fiber', () => ({
    Canvas: ({ children }: { readonly children: ReactNode }) => (
        <div
            data-testid="r3f-canvas"
            onPointerDownCapture={addThreeEventFields}
            onPointerMoveCapture={addThreeEventFields}
            onPointerUpCapture={addThreeEventFields}
        >
            {children}
        </div>
    ),
    useFrame: vi.fn(),
    useThree: () => ({
        camera: mockCamera,
        gl: {
            domElement: document.createElement('canvas'),
        },
    }),
}));

vi.mock('@react-three/drei', () => ({
    OrbitControls: () => null,
}));

vi.mock('#/editor/roadEndpointSnapping', () => ({
    ROAD_ENDPOINT_SNAP_RADIUS_PX: 14,
    findNearestRoadEndpointSnap: () => ({
        kind: 'endpoint',
        nodeId: 'node-1',
        position: { x: 0, z: 0 },
        distancePixels: 0,
    }),
}));

import { CityScene } from './CityScene';

describe('CityScene integration', () => {
    beforeEach(() => {
        useRoadEditorStore.getState().reset();
    });

    it('keeps route selection active when ground click has no destination', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.selectTool('route');

        const { container } = render(<CityScene />);
        const ground = getGroundMesh(container);

        act(() => {
            selectGroundPoint(ground);
        });

        act(() => {
            editor.selectRouteNode('node-1');
            selectGroundPoint(ground);
        });

        expect(useRoadEditorStore.getState().routeConstructionStatus).toBe(
            'selecting',
        );
    });

    it('clears the snap marker after Reset editor changes the accepted network', () => {
        const { container } = render(<CityScene />);
        const ground = getGroundMesh(container);

        act(() => {
            fireEvent.pointerMove(ground, {
                clientX: 100,
                clientY: 100,
            });
        });
        expect(
            container.querySelector('[name="road-editor-snap-target"]'),
        ).not.toBeNull();

        act(() => {
            useRoadEditorStore.getState().reset();
        });

        expect(
            container.querySelector('[name="road-editor-snap-target"]'),
        ).toBeNull();
    });

    it('clears the snap marker when tool or Magnetic snapping changes', () => {
        const { container } = render(<CityScene />);
        const ground = getGroundMesh(container);
        const getMarker = (): Element | null =>
            container.querySelector('[name="road-editor-snap-target"]');

        act(() => {
            fireEvent.pointerMove(ground, {
                clientX: 100,
                clientY: 100,
            });
        });
        expect(getMarker()).not.toBeNull();

        act(() => {
            useRoadEditorStore.getState().selectTool('select');
        });
        expect(getMarker()).toBeNull();

        act(() => {
            useRoadEditorStore.getState().selectTool('road');
        });
        act(() => {
            fireEvent.pointerMove(ground, {
                clientX: 100,
                clientY: 100,
            });
        });
        expect(getMarker()).not.toBeNull();

        act(() => {
            useRoadEditorStore.getState().setSnapToRoadEndpoints(false);
        });
        expect(getMarker()).toBeNull();
    });

    it('does not let a route marker pointer event complete ground construction', () => {
        const editor = useRoadEditorStore.getState();
        editor.beginConstruction({ x: 0, z: 0 });
        editor.commitConstruction({ x: 10, z: 0 });
        editor.selectTool('route');
        editor.selectRouteNode('node-1');
        const { container } = render(<CityScene />);
        const marker = container.querySelector('[name="route-node-marker"]');
        if (!(marker instanceof HTMLElement)) {
            throw new Error(
                'The mocked R3F scene did not render a route marker.',
            );
        }

        act(() => {
            fireEvent.pointerDown(marker, {
                button: 0,
                buttons: 1,
            });
            fireEvent.pointerUp(marker, {
                button: 0,
            });
        });

        expect(useRoadEditorStore.getState().routeConstructionStatus).toBe(
            'selecting',
        );
    });
});

function addThreeEventFields(event: ReactPointerEvent<HTMLElement>): void {
    const point = { x: 5, y: 0, z: 5 };
    Object.defineProperties(event, {
        camera: { configurable: true, value: mockCamera },
        delta: { configurable: true, value: 0 },
        point: { configurable: true, value: point },
    });
    Object.defineProperty(event.nativeEvent, 'point', {
        configurable: true,
        value: point,
    });
}

function selectGroundPoint(ground: HTMLElement): void {
    fireEvent.pointerDown(ground, {
        button: 0,
        buttons: 1,
        clientX: 100,
        clientY: 100,
    });
    fireEvent.pointerUp(ground, {
        button: 0,
        clientX: 100,
        clientY: 100,
    });
}

function getGroundMesh(container: HTMLElement): HTMLElement {
    const meshes = container.querySelectorAll('mesh');
    const ground = meshes.item(meshes.length - 1);
    if (!(ground instanceof HTMLElement)) {
        throw new Error('The mocked R3F scene did not render a ground mesh.');
    }
    return ground;
}
