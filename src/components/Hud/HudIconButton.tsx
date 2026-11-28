import type { ReactElement } from 'react';
import { RoadIcon, type RoadIconKind } from '#/components/RoadToolbar/RoadIcon';
import styles from './Hud.module.css';

interface HudIconButtonProps {
    readonly ariaLabel: string;
    readonly icon: RoadIconKind;
    readonly isActive?: boolean;
    readonly isDisabled?: boolean;
    readonly isDragHandle?: boolean;
    readonly isExpanded?: boolean;
    readonly isSmall?: boolean;
    readonly onClick: () => void;
}

/**
 * Renders an accessible square HUD button with the existing road icon set.
 *
 * Pass `isExpanded` for disclosure buttons; otherwise the button exposes a
 * pressed state.
 */
export function HudIconButton({
    ariaLabel,
    icon,
    isActive = false,
    isDisabled = false,
    isDragHandle = false,
    isExpanded,
    isSmall = false,
    onClick,
}: HudIconButtonProps): ReactElement {
    return (
        <button
            aria-expanded={isExpanded}
            aria-label={ariaLabel}
            aria-pressed={isExpanded === undefined ? isActive : undefined}
            className={
                isSmall
                    ? `${styles.iconButton} ${styles.small}`
                    : styles.iconButton
            }
            data-hud-drag-handle={isDragHandle ? true : undefined}
            disabled={isDisabled}
            title={ariaLabel}
            type="button"
            onClick={onClick}
        >
            <RoadIcon kind={icon} />
        </button>
    );
}
