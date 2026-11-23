import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '#/App';
import '#/styles/tokens/tokens.css';
import '#/styles/index.css';
import { registerDevNetworkExport } from '#/state/devNetworkExport';

registerDevNetworkExport();

const rootElement: HTMLElement | null = document.getElementById('root');

if (rootElement === null) {
    throw new Error('The application root element was not found.');
}

createRoot(rootElement).render(
    <StrictMode>
        <App />
    </StrictMode>,
);
