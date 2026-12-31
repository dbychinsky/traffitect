import type { ReactElement, ReactNode } from 'react';
import type { Asset } from '#/assetGallery/registry/assetTypes';
import {
    getFirstLook,
    moveLook,
    type AssetLook,
} from '#/assetGallery/stage/assetLook';
import type { AssetPreviewOptions } from '#/assetGallery/stage/assetPreviewOptions';
import {
    getLook,
    useThumbnailStore,
} from '#/assetGallery/stage/thumbnailStore';
import { HudIconButton } from '#/components/Hud/HudIconButton';
import {
    VEHICLE_LAMP_IDS,
    VEHICLE_LAMPS_OFF,
    type VehicleLampState,
} from '#/scene/vehicles/models/vehicleSignalLamps';
import { VEHICLE_TYPES } from '#/traffic/vehicles/vehicleTypes';
import styles from '#/assetGallery/components/AssetGallery.module.css';

const LEVEL_LABELS = ['Full', 'Reduced', 'Minimal'] as const;

/** Lists the lights that a vehicle can show in traffic. */
const LIGHTS: readonly (readonly [label: string, lamps: VehicleLampState])[] = [
    ['Off', VEHICLE_LAMPS_OFF],
    ['Brake lights', { ...VEHICLE_LAMPS_OFF, brake: true }],
    ['Left turn signal', { ...VEHICLE_LAMPS_OFF, left: true }],
    ['Right turn signal', { ...VEHICLE_LAMPS_OFF, right: true }],
    ['Hazard lights', { ...VEHICLE_LAMPS_OFF, left: true, right: true }],
    ['Headlight flash', { ...VEHICLE_LAMPS_OFF, headlightFlash: true }],
];

/** In the pictures, the other side is lit while this one is dark. */
const EMERGENCY_LIGHTS: typeof LIGHTS = [
    ...LIGHTS,
    ['Beacons', { ...VEHICLE_LAMPS_OFF, beaconLeft: true }],
];

const ROTATION_STEP: number = Math.PI / 8;
const ZOOM_STEP: number = 0.8;

interface AssetControlsProps {
    readonly asset: Asset;
}

/** Changes the camera and the look of the model on one card. */
export function AssetControls({ asset }: AssetControlsProps): ReactElement {
    const {
        id,
        levels,
        model,
        paints = [],
        variantCount = 1,
        variantNames,
    } = asset;
    const look: AssetLook = useThumbnailStore((state) => getLook(state, asset));
    const { angle, isWireframe, options, zoom } = look;
    const lights: typeof LIGHTS =
        model.kind === 'vehicle' &&
        VEHICLE_TYPES[model.typeId].category === 'emergency-vehicle'
            ? EMERGENCY_LIGHTS
            : LIGHTS;
    const setLook = (next: AssetLook): void =>
        useThumbnailStore.getState().change(id, next);
    const change = (changes: Partial<AssetPreviewOptions>): void =>
        setLook({ ...look, options: { ...options, ...changes } });

    return (
        <div className={styles.controls}>
            <div className={styles.buttons}>
                <HudIconButton
                    ariaLabel="Rotate left"
                    isSmall
                    icon="undo"
                    onClick={() =>
                        setLook(
                            moveLook(look, { angle: angle - ROTATION_STEP }),
                        )
                    }
                />
                <HudIconButton
                    ariaLabel="Rotate right"
                    isSmall
                    icon="redo"
                    onClick={() =>
                        setLook(
                            moveLook(look, { angle: angle + ROTATION_STEP }),
                        )
                    }
                />
                <OptionButton
                    label="Zoom in"
                    onClick={() =>
                        setLook(moveLook(look, { zoom: zoom * ZOOM_STEP }))
                    }
                >
                    +
                </OptionButton>
                <OptionButton
                    label="Zoom out"
                    onClick={() =>
                        setLook(moveLook(look, { zoom: zoom / ZOOM_STEP }))
                    }
                >
                    −
                </OptionButton>
                <OptionButton
                    label="Reset view"
                    onClick={() => setLook(moveLook(look, getFirstLook(asset)))}
                >
                    Reset
                </OptionButton>
            </div>
            <div className={styles.choices}>
                {paints.length > 1 ? (
                    <Choice
                        label="Paint"
                        options={paints.map(({ name }) => name)}
                        swatch={paints[options.paintIndex].color}
                        value={options.paintIndex}
                        onChange={(paintIndex) => change({ paintIndex })}
                    />
                ) : null}
                {model.kind === 'vehicle' ? (
                    <Choice
                        label="Lights"
                        options={lights.map(([label]) => label)}
                        value={lights.findIndex(([, lamps]) =>
                            VEHICLE_LAMP_IDS.every(
                                (lampId) =>
                                    lamps[lampId] === options.lamps[lampId],
                            ),
                        )}
                        onChange={(index) =>
                            change({ lamps: lights[index][1] })
                        }
                    />
                ) : null}
                {levels.length > 1 ? (
                    <Choice
                        label="Detail"
                        options={levels.map(
                            (level) => `${level} ${LEVEL_LABELS[level]}`,
                        )}
                        value={levels.indexOf(options.level)}
                        onChange={(index) => change({ level: levels[index] })}
                    />
                ) : null}
                <Choice
                    label="Display"
                    options={['Solid', 'Wireframe']}
                    value={isWireframe ? 1 : 0}
                    onChange={(index) =>
                        setLook({ ...look, isWireframe: index === 1 })
                    }
                />
                {variantCount > 1 ? (
                    <Choice
                        label="Variant"
                        options={Array.from(
                            { length: variantCount },
                            (_, variant) =>
                                variantNames?.[variant] ?? `${variant + 1}`,
                        )}
                        value={options.variant}
                        onChange={(variant) => change({ variant })}
                    />
                ) : null}
            </div>
        </div>
    );
}

/** Renders a labelled drop-down list whose values are the option indices. */
function Choice({
    label,
    onChange,
    options,
    swatch,
    value,
}: {
    readonly label: string;
    readonly onChange: (index: number) => void;
    readonly options: readonly string[];
    /** Colour of the current option. */
    readonly swatch?: string;
    readonly value: number;
}): ReactElement {
    return (
        <label className={styles.choice}>
            <span>{label}</span>
            <span className={styles.select}>
                {swatch === undefined ? null : (
                    <span
                        className={styles.swatch}
                        style={{ backgroundColor: swatch }}
                    />
                )}
                <select
                    value={value}
                    onChange={(event) =>
                        onChange(Number(event.currentTarget.value))
                    }
                >
                    {options.map((option, index) => (
                        <option key={option} value={index}>
                            {option}
                        </option>
                    ))}
                </select>
            </span>
        </label>
    );
}

function OptionButton({
    children,
    label,
    onClick,
}: {
    readonly children: ReactNode;
    readonly label: string;
    readonly onClick: () => void;
}): ReactElement {
    return (
        <button
            aria-label={label}
            className={styles.option}
            type="button"
            onClick={onClick}
        >
            {children}
        </button>
    );
}
