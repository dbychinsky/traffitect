import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { AssetGalleryLink } from '#/components/Hud/AssetGalleryLink';

it('opens the asset gallery in a new tab', () => {
    render(<AssetGalleryLink />);
    const link = screen.getByRole('link', { name: 'Asset Gallery' });

    expect(link).toHaveAttribute('href', '/assets');
    expect(link).toHaveAttribute('target', '_blank');
});
