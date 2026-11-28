import type { ReactElement } from 'react';
import { useInterfaceLayout } from '#/components/Hud/useInterfaceLayout';
import type { InterfaceMode } from '#/components/Hud/interfaceLayout';
import { useInterfaceLayoutStore } from '#/state/interfaceLayoutStore';
import styles from './InterfaceModeControl.module.css';

const INTERFACE_MODE_OPTIONS: readonly InterfaceMode[] = [
    'auto',
    'desktop',
    'mobile',
];

/**
 * Lets players override automatic HUD selection without reloading the application.
 */
export function InterfaceModeControl(): ReactElement {
    const preference: InterfaceMode = useInterfaceLayoutStore(
        (state) => state.preference,
    );
    const setPreference = useInterfaceLayoutStore(
        (state) => state.setPreference,
    );
    const effectiveLayout = useInterfaceLayout();

    return (
        <label className={styles.root}>
            <span>Interface</span>
            <select
                aria-label="Interface mode"
                value={preference}
                onChange={(event) =>
                    setPreference(event.target.value as InterfaceMode)
                }
            >
                {INTERFACE_MODE_OPTIONS.map((mode) => (
                    <option key={mode} value={mode}>
                        {getInterfaceModeLabel(mode)}
                    </option>
                ))}
            </select>
            <output className={styles.effective}>
                {preference === 'auto'
                    ? `Auto: ${getInterfaceModeLabel(effectiveLayout)}`
                    : getInterfaceModeLabel(effectiveLayout)}
            </output>
        </label>
    );
}

function getInterfaceModeLabel(mode: InterfaceMode): string {
    return mode.charAt(0).toUpperCase() + mode.slice(1);
}
