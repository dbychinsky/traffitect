import { useEffect, useState } from 'react';
import {
    getBrowserInterfaceCapabilities,
    resolveInterfaceLayout,
    type InterfaceLayout,
} from '#/components/Hud/interfaceLayout';
import { useInterfaceLayoutStore } from '#/state/interfaceLayoutStore';

/**
 * Resolves the effective HUD layout from the stored preference and browser capability changes.
 */
export function useInterfaceLayout(): InterfaceLayout {
    const preference = useInterfaceLayoutStore((state) => state.preference);
    const [layout, setLayout] = useState<InterfaceLayout>(() =>
        resolveInterfaceLayout(preference, getBrowserInterfaceCapabilities()),
    );

    useEffect(() => {
        function updateLayout(): void {
            setLayout(
                resolveInterfaceLayout(
                    preference,
                    getBrowserInterfaceCapabilities(),
                ),
            );
        }

        updateLayout();
        window.addEventListener('resize', updateLayout);
        window.addEventListener('orientationchange', updateLayout);

        return () => {
            window.removeEventListener('resize', updateLayout);
            window.removeEventListener('orientationchange', updateLayout);
        };
    }, [preference]);

    return layout;
}
