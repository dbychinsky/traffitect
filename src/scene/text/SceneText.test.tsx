import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { SceneText } from '#/scene/text/SceneText';

vi.mock('@react-three/drei', () => ({
    Text: ({ font }: { readonly font?: string }) => <span>{font}</span>,
}));

it('uses the font of the project instead of a public server', () => {
    const { container } = render(<SceneText>STOP</SceneText>);

    expect(container.textContent).toMatch(/^\/.*noto-sans-regular.*\.woff$/);
});
