import { Text } from '@react-three/drei';
import type { ComponentProps, ReactElement } from 'react';
import fontUrl from './noto-sans-regular.woff';

/**
 * Draws a text in the scene with the font of the project.
 *
 * Without a font, `Text` downloads one from a public server, so signs would be
 * empty without a network. The font contains only Latin letters.
 */
export function SceneText(props: ComponentProps<typeof Text>): ReactElement {
    return <Text font={fontUrl} {...props} />;
}
