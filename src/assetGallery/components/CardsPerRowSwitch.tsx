import type { ReactElement } from 'react';
import {
    CARDS_PER_ROW_OPTIONS,
    type CardsPerRow,
} from '#/assetGallery/components/useCardsPerRow';
import styles from '#/assetGallery/components/AssetGallery.module.css';

interface CardsPerRowSwitchProps {
    readonly cardsPerRow: CardsPerRow;
    readonly onChoose: (cardsPerRow: CardsPerRow) => void;
}

/** Chooses how many cards a wide window shows in a row. */
export function CardsPerRowSwitch({
    cardsPerRow,
    onChoose,
}: CardsPerRowSwitchProps): ReactElement {
    return (
        <div
            aria-label="Cards per row"
            className={styles.columnSwitch}
            role="group"
        >
            <span aria-hidden="true">Per row</span>
            {CARDS_PER_ROW_OPTIONS.map((option) => (
                <button
                    key={option}
                    aria-pressed={option === cardsPerRow}
                    className={styles.option}
                    type="button"
                    onClick={() => onChoose(option)}
                >
                    {option}
                </button>
            ))}
        </div>
    );
}
