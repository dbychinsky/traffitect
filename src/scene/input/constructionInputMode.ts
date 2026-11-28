/**
 * Identifies a supported touch construction interaction model.
 */
export type ConstructionInputMode = 'fixed-crosshair' | 'offset-pointer';

/**
 * Holds player preferences for touch construction presentation.
 */
export interface ConstructionInputState {
    readonly mode: ConstructionInputMode;
    readonly offsetDistance: number;
    readonly isPointerVisible: boolean;
    selectMode: (mode: ConstructionInputMode) => void;
    setOffsetDistance: (distance: number) => void;
    setPointerVisible: (isVisible: boolean) => void;
}
