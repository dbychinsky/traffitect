import { render, screen } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SceneErrorBoundary } from '#/scene/SceneErrorBoundary';

vi.mock('@react-three/drei', () => ({
    Html: ({ children }: { readonly children: ReactNode }): ReactElement => (
        <div>{children}</div>
    ),
}));

function Thrower({ shouldThrow }: { readonly shouldThrow: boolean }) {
    if (shouldThrow) {
        throw new Error('invalid road strip');
    }

    return <span>scene part</span>;
}

describe('SceneErrorBoundary', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('shows a message instead of the failed scene part', () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        render(
            <SceneErrorBoundary label="Road network" resetKey="a">
                <Thrower shouldThrow />
            </SceneErrorBoundary>,
        );

        expect(screen.getByRole('alert')).toHaveTextContent(
            'Road network failed to render',
        );
    });

    it('renders the scene part again after the reset key changes', () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);

        const { rerender } = render(
            <SceneErrorBoundary label="Road network" resetKey="a">
                <Thrower shouldThrow />
            </SceneErrorBoundary>,
        );

        expect(screen.getByRole('alert')).toBeInTheDocument();

        rerender(
            <SceneErrorBoundary label="Road network" resetKey="b">
                <Thrower shouldThrow={false} />
            </SceneErrorBoundary>,
        );

        expect(screen.getByText('scene part')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('keeps rendering children while nothing fails', () => {
        render(
            <SceneErrorBoundary label="Road network" resetKey="a">
                <Thrower shouldThrow={false} />
            </SceneErrorBoundary>,
        );

        expect(screen.getByText('scene part')).toBeInTheDocument();
    });
});
