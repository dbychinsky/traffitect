import {
    useEffect,
    useRef,
    type KeyboardEvent,
    type ReactElement,
} from 'react';
import { GameModePanel } from '#/components/Hud/GameModePanel';
import { RoadIcon } from '#/components/RoadToolbar/RoadIcon';
import { useGameModeStore } from '#/gameplay/gameModeStore';
import styles from './GameModeMenu.module.css';

interface GameModeMenuProps {
    readonly isOpen: boolean;
    readonly onOpenChange: (isOpen: boolean) => void;
}

/**
 * Names the current map and opens its scenario options.
 */
export function GameModeMenu({
    isOpen,
    onOpenChange,
}: GameModeMenuProps): ReactElement {
    const modeName: string = useGameModeStore((state) =>
        state.mode === 'sandbox' ? 'Sandbox' : state.scenario.name,
    );

    const rootRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!isOpen) {
            return;
        }

        function closeFromOutside(event: PointerEvent): void {
            if (
                event.target instanceof Node &&
                rootRef.current?.contains(event.target) !== true
            ) {
                onOpenChange(false);
            }
        }

        // HUD panels stop pointer events, so only the capture phase sees them.
        window.addEventListener('pointerdown', closeFromOutside, true);
        return () =>
            window.removeEventListener('pointerdown', closeFromOutside, true);
    }, [isOpen, onOpenChange]);

    function closeWithEscape(event: KeyboardEvent<HTMLElement>): void {
        if (event.key === 'Escape' && isOpen) {
            event.stopPropagation();
            onOpenChange(false);
        }
    }

    return (
        <div ref={rootRef} className={styles.root} onKeyDown={closeWithEscape}>
            <button
                aria-expanded={isOpen}
                aria-label={`Game mode: ${modeName}`}
                className={styles.toggle}
                type="button"
                onClick={() => onOpenChange(!isOpen)}
            >
                <span className={styles.label}>{modeName}</span>
                <RoadIcon kind={isOpen ? 'chevron-up' : 'chevron-down'} />
            </button>
            {isOpen ? (
                <GameModePanel
                    className={styles.panel}
                    onModeChange={() => onOpenChange(false)}
                />
            ) : null}
        </div>
    );
}
