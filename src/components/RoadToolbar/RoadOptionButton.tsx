import type { ReactElement } from 'react';
import { RoadIcon, type RoadIconKind } from '#/components/RoadToolbar/RoadIcon';
import styles from './RoadToolbar.module.css';

interface RoadOptionButtonProps {
    readonly isActive?: boolean;
    readonly ariaLabel: string;
    readonly isDisabled?: boolean;
    readonly icon: RoadIconKind;
    readonly isToggle?: boolean;
    readonly isWide?: boolean;
    readonly onClick?: () => void;
}

/** Renders one icon-based road toolbar option. */
export function RoadOptionButton({
    isActive: active = false,
    ariaLabel,
    isDisabled: disabled = false,
    icon,
    isToggle = true,
    isWide: wide = false,
    onClick,
}: RoadOptionButtonProps): ReactElement {
    return (
        <button
            aria-label={ariaLabel}
            aria-pressed={isToggle ? active : undefined}
            className={
                wide ? `${styles.option} ${styles.wideOption}` : styles.option
            }
            disabled={disabled}
            title={ariaLabel}
            type="button"
            onClick={onClick}
        >
            <RoadIcon kind={icon} />
        </button>
    );
}
