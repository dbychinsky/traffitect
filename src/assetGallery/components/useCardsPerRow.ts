import { useState } from 'react';
import { APP_PREFERENCE_STORAGE_KEYS } from '#/state/appPreferences';

/** Numbers of cards in a row that the user can choose. */
export const CARDS_PER_ROW_OPTIONS = [3, 5] as const;

export type CardsPerRow = (typeof CARDS_PER_ROW_OPTIONS)[number];

const DEFAULT_CARDS_PER_ROW: CardsPerRow = 5;

/** Holds the chosen number of cards in a row and keeps it across reloads. */
export function useCardsPerRow(): readonly [
    cardsPerRow: CardsPerRow,
    choose: (cardsPerRow: CardsPerRow) => void,
] {
    const [cardsPerRow, setCardsPerRow] =
        useState<CardsPerRow>(readCardsPerRow);
    const choose = (next: CardsPerRow): void => {
        writeCardsPerRow(next);
        setCardsPerRow(next);
    };

    return [cardsPerRow, choose];
}

function readCardsPerRow(): CardsPerRow {
    try {
        const stored: string | null = window.localStorage.getItem(
            APP_PREFERENCE_STORAGE_KEYS.assetGalleryCardsPerRow,
        );

        return (
            CARDS_PER_ROW_OPTIONS.find((option) => `${option}` === stored) ??
            DEFAULT_CARDS_PER_ROW
        );
    } catch {
        return DEFAULT_CARDS_PER_ROW;
    }
}

function writeCardsPerRow(cardsPerRow: CardsPerRow): void {
    try {
        window.localStorage.setItem(
            APP_PREFERENCE_STORAGE_KEYS.assetGalleryCardsPerRow,
            `${cardsPerRow}`,
        );
    } catch {
        // The choice still applies until the page is closed.
    }
}
