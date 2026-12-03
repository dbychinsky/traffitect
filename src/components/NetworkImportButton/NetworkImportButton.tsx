import { useState, type FormEvent, type ReactElement } from 'react';
import { isAsymmetricRoadToolsEnabled } from '#/config/asymmetricRoadFeature';
import { parseRoadNetworkJson } from '#/state/devNetworkExport';
import { useRoadEditorStore } from '#/state/roadEditorStore';
import styles from './NetworkImportButton.module.css';

/**
 * Loads a road network copied from the development JSON export.
 */
export function NetworkImportButton(): ReactElement {
    const replaceNetwork = useRoadEditorStore((state) => state.replaceNetwork);
    const [isOpen, setIsOpen] = useState(false);
    const [json, setJson] = useState('');
    const [error, setError] = useState<string | null>(null);

    function importNetwork(event: FormEvent<HTMLFormElement>): void {
        event.preventDefault();

        try {
            replaceNetwork(
                parseRoadNetworkJson(json, {
                    allowAsymmetricProfiles: isAsymmetricRoadToolsEnabled(),
                }),
            );
            setJson('');
            setError(null);
            setIsOpen(false);
        } catch (reason) {
            setError(
                reason instanceof Error
                    ? reason.message
                    : 'The network could not be imported.',
            );
        }
    }

    function closePanel(): void {
        setIsOpen(false);
        setError(null);
    }

    return (
        <section className={`${styles.root} network-import-button`}>
            <button
                className={styles.toggle}
                type="button"
                onClick={() => {
                    setIsOpen(!isOpen);
                    setError(null);
                }}
            >
                Paste network JSON
            </button>
            {isOpen ? (
                <form className={styles.panel} onSubmit={importNetwork}>
                    <label htmlFor="network-json">Network JSON</label>
                    <textarea
                        id="network-json"
                        aria-describedby={
                            error === null ? undefined : 'network-json-error'
                        }
                        autoFocus
                        className={styles.textarea}
                        placeholder="Paste the JSON copied from Copy network"
                        value={json}
                        onChange={(event) => {
                            setJson(event.target.value);
                            setError(null);
                        }}
                    />
                    {error === null ? null : (
                        <p id="network-json-error" className={styles.error}>
                            {error}
                        </p>
                    )}
                    <div className={styles.actions}>
                        <button type="submit">Load network</button>
                        <button type="button" onClick={closePanel}>
                            Cancel
                        </button>
                    </div>
                </form>
            ) : null}
        </section>
    );
}
