import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BrandHeader } from '#/components/BrandHeader/BrandHeader';

describe('BrandHeader', () => {
    it('shows the project name and initial scene status', () => {
        render(<BrandHeader />);

        expect(
            screen.getByRole('heading', { name: 'Traffitect' }),
        ).toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent('Preparing scene');
    });
});
