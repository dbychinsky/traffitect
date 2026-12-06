import { useEffect, useState, type ReactElement } from 'react';
import { exportRoadNetworkJson } from '#/state/devNetworkExport';
import styles from './NetworkExportButton.module.css';

type CopyStatus = 'idle' | 'copied' | 'failed';

/** How long a copy result stays visible before the button resets. */
const STATUS_RESET_DELAY_MS: number = 2000;

const STATUS_LABELS: Readonly<Record<CopyStatus, string>> = {
    copied: 'Network copied',
    failed: 'Copy failed',
    idle: 'Copy network',
};

/**
 * Copies the current road network as JSON to the clipboard.
 *
 * It is a development tool for reproducing scenes in tests.
 */
export function NetworkExportButton(): ReactElement {
    const [status, setStatus] = useState<CopyStatus>('idle');

    useEffect(() => {
        if (status === 'idle') {
            return undefined;
        }

        const timer: ReturnType<typeof setTimeout> = setTimeout(
            () => setStatus('idle'),
            STATUS_RESET_DELAY_MS,
        );

        return () => clearTimeout(timer);
    }, [status]);

    async function copyNetwork(): Promise<void> {
        try {
            await navigator.clipboard.writeText(exportRoadNetworkJson());
            setStatus('copied');
        } catch {
            setStatus('failed');
        }
    }

    return (
        <button
            aria-label="Copy road network as JSON"
            className={`${styles.root} network-export-button`}
            type="button"
            onClick={() => void copyNetwork()}
        >
            {STATUS_LABELS[status]}
        </button>
    );
}
