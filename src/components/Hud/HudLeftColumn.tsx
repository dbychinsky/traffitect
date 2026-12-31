import { useState, type ReactElement, type ReactNode } from 'react';
import { BrandHeader } from '#/components/BrandHeader';
import { AssetGalleryLink } from '#/components/Hud/AssetGalleryLink';
import { GameModeMenu } from '#/components/Hud/GameModeMenu';
import { ScenarioButtons } from '#/components/Hud/ScenarioButtons';
import { TrafficFlowLegend } from '#/components/Hud/TrafficFlowLegend';
import styles from './Hud.module.css';

interface HudLeftColumnProps {
    readonly children: ReactNode;
}

/**
 * Stacks the game title, the map menu, and docked information windows at the
 * left edge.
 */
export function HudLeftColumn({ children }: HudLeftColumnProps): ReactElement {
    const [isMenuOpen, setMenuOpen] = useState(false);

    return (
        <>
            <div className={styles.titleBar} data-hud-window-obstacle>
                <BrandHeader isCompact />
                <GameModeMenu isOpen={isMenuOpen} onOpenChange={setMenuOpen} />
                <AssetGalleryLink />
                <ScenarioButtons />
            </div>
            <TrafficFlowLegend className={styles.flowLegend} />
            <div className={`${styles.column} ${styles.leftColumn}`}>
                {children}
            </div>
        </>
    );
}
