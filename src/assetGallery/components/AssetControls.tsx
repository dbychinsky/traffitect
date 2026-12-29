import type { ReactElement, ReactNode, RefObject } from 'react';
import type { AssetCamera, AssetView } from '#/assetGallery/stage/AssetStage';
import type { AssetPreviewOptions } from '#/assetGallery/stage/assetPreviewOptions';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import {
    VEHICLE_LAMP_IDS,
    type VehicleLampId,
} from '#/scene/vehicles/models/vehicleSignalLamps';
import styles from '#/assetGallery/components/AssetGallery.module.css';

const LAMP_LABELS: Readonly<Record<VehicleLampId, string>> = {
    brake: 'Brake lights',
    headlightFlash: 'Headlight flash',
    left: 'Left turn signal',
    right: 'Right turn signal',
};

const LEVEL_LABELS = {
    0: 'Full',
    1: 'Reduced',
    2: 'Minimal',
} as const;

const ROTATION_STEP: number = Math.PI / 8;
const ZOOM_STEP: number = 0.8;

interface AssetControlsProps {
    readonly cameraRef: RefObject<AssetCamera | null>;
    readonly onChange: (view: AssetView) => void;
    readonly triangleCount: number | null;
    readonly view: AssetView;
}

/** Changes the camera and the look of the model in the viewer. */
export function AssetControls({
    cameraRef,
    onChange,
    triangleCount,
    view,
}: AssetControlsProps): ReactElement {
    const { asset, isWireframe, options } = view;
    const { levels, model, paints = [], variantCount = 1 } = asset;
    const change = (changes: Partial<AssetPreviewOptions>): void =>
        onChange({ ...view, options: { ...options, ...changes } });

    return (
        <div className={styles.controls}>
            <p className={styles.triangles} role="status">
                {triangleCount === null
                    ? 'Counting triangles…'
                    : `${triangleCount.toLocaleString('en-US')} triangles`}
            </p>
            <ControlGroup label="Camera">
                <HudIconButton
                    ariaLabel="Rotate left"
                    icon="undo"
                    onClick={() => cameraRef.current?.rotate(-ROTATION_STEP)}
                />
                <HudIconButton
                    ariaLabel="Rotate right"
                    icon="redo"
                    onClick={() => cameraRef.current?.rotate(ROTATION_STEP)}
                />
                <OptionButton
                    label="Zoom in"
                    onClick={() => cameraRef.current?.zoom(ZOOM_STEP)}
                >
                    +
                </OptionButton>
                <OptionButton
                    label="Zoom out"
                    onClick={() => cameraRef.current?.zoom(1 / ZOOM_STEP)}
                >
                    −
                </OptionButton>
                <OptionButton onClick={() => cameraRef.current?.reset()}>
                    Reset
                </OptionButton>
            </ControlGroup>
            {levels.length > 1 ? (
                <ControlGroup label="Level of detail">
                    {levels.map((level) => (
                        <OptionButton
                            key={level}
                            isPressed={options.level === level}
                            onClick={() => change({ level })}
                        >
                            {`${level} ${LEVEL_LABELS[level]}`}
                        </OptionButton>
                    ))}
                </ControlGroup>
            ) : null}
            <ControlGroup label="Display">
                <OptionButton
                    isPressed={isWireframe}
                    onClick={() =>
                        onChange({ ...view, isWireframe: !isWireframe })
                    }
                >
                    Wireframe
                </OptionButton>
            </ControlGroup>
            {variantCount > 1 ? (
                <ControlGroup label="Variant">
                    {Array.from({ length: variantCount }, (_, variant) => (
                        <OptionButton
                            key={variant}
                            isPressed={options.variant === variant}
                            label={`Variant ${variant + 1}`}
                            onClick={() => change({ variant })}
                        >
                            {variant + 1}
                        </OptionButton>
                    ))}
                </ControlGroup>
            ) : null}
            {paints.length > 1 ? (
                <ControlGroup label="Paint">
                    {paints.map((paint, paintIndex) => (
                        <button
                            key={paint}
                            aria-label={`Paint ${paintIndex + 1}`}
                            aria-pressed={options.paintIndex === paintIndex}
                            className={styles.swatch}
                            style={{ backgroundColor: paint }}
                            type="button"
                            onClick={() => change({ paintIndex })}
                        />
                    ))}
                </ControlGroup>
            ) : null}
            {model.kind === 'vehicle' ? (
                <ControlGroup label="Lights">
                    {VEHICLE_LAMP_IDS.map((id) => (
                        <OptionButton
                            key={id}
                            isPressed={options.lamps[id]}
                            onClick={() =>
                                change({
                                    lamps: {
                                        ...options.lamps,
                                        [id]: !options.lamps[id],
                                    },
                                })
                            }
                        >
                            {LAMP_LABELS[id]}
                        </OptionButton>
                    ))}
                </ControlGroup>
            ) : null}
        </div>
    );
}

function ControlGroup({
    children,
    label,
}: {
    readonly children: ReactNode;
    readonly label: string;
}): ReactElement {
    return (
        <fieldset className={styles.controlGroup}>
            <legend>{label}</legend>
            {children}
        </fieldset>
    );
}

function OptionButton({
    children,
    isPressed,
    label,
    onClick,
}: {
    readonly children: ReactNode;
    readonly isPressed?: boolean;
    readonly label?: string;
    readonly onClick: () => void;
}): ReactElement {
    return (
        <button
            aria-label={label}
            aria-pressed={isPressed}
            className={styles.option}
            type="button"
            onClick={onClick}
        >
            {children}
        </button>
    );
}
