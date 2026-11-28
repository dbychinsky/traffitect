import { useEffect, useState } from 'react';

const MOBILE_QUERY: string = '(max-width: 47.99rem), (max-height: 31.99rem)';

/**
 * Tracks portrait and landscape mobile breakpoints without user-agent checks.
 */
export function useMobileViewport(): boolean {
    const [isMobile, setIsMobile] = useState<boolean>(() =>
        typeof window === 'undefined'
            ? false
            : window.matchMedia(MOBILE_QUERY).matches,
    );

    useEffect(() => {
        const mediaQuery: MediaQueryList = window.matchMedia(MOBILE_QUERY);
        const update = (event?: MediaQueryListEvent): void => {
            setIsMobile(event?.matches ?? mediaQuery.matches);
        };

        update();
        mediaQuery.addEventListener('change', update);
        return () => mediaQuery.removeEventListener('change', update);
    }, []);

    return isMobile;
}
