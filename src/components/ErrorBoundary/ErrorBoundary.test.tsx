import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '#/components/ErrorBoundary';

function Broken(): never {
    throw new Error('Broken view');
}

describe('ErrorBoundary', () => {
    afterEach(() => vi.restoreAllMocks());

    it('renders its content while nothing fails', () => {
        render(
            <ErrorBoundary onSave={vi.fn()}>
                <p>City</p>
            </ErrorBoundary>,
        );

        expect(screen.getByText('City')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('offers to save the map and to reload after a failure', () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const onSave = vi.fn();
        render(
            <ErrorBoundary onSave={onSave}>
                <Broken />
            </ErrorBoundary>,
        );

        expect(screen.getByRole('alert')).toHaveTextContent(
            'Something went wrong',
        );
        expect(
            screen.getByRole('button', { name: 'Reload' }),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Save map' }));
        expect(onSave).toHaveBeenCalledOnce();
    });
});
