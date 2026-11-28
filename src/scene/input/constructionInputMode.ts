/**
 * Identifies an experimental touch construction interaction model.
 */
export type ConstructionInputMode = 'fixed-crosshair' | 'offset-pointer';

/**
 * Selects the temporary development-only touch construction model.
 */
export interface ConstructionInputState {
    readonly mode: ConstructionInputMode;
    readonly offsetDistance: number;
    selectMode: (mode: ConstructionInputMode) => void;
    setOffsetDistance: (distance: number) => void;
}
