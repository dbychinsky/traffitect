import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

/**
 * Copies the page to `assets/index.html`.
 *
 * A static host has no fallback to the main page, so the address of the asset
 * gallery needs a file of its own.
 */
const assetGalleryRoute: Plugin = {
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
        const page = bundle['index.html'];
        if (page?.type !== 'asset') this.error('The main page is missing.');

        this.emitFile({
            fileName: 'assets/index.html',
            source: page.source,
            type: 'asset',
        });
    },
    name: 'asset-gallery-route',
};

export default defineConfig({
    base: process.env.GITHUB_ACTIONS === 'true' ? '/traffitect/' : '/',
    plugins: [react(), assetGalleryRoute],
    resolve: {
        alias: {
            '#': fileURLToPath(new URL('./src', import.meta.url)),
        },
    },
    build: {
        modulePreload: false,
        rolldownOptions: {
            output: {
                codeSplitting: {
                    groups: [
                        {
                            name: 'three',
                            test: /[\\/]node_modules[\\/]three[\\/]/,
                        },
                        {
                            name: 'react-three',
                            test: /[\\/]node_modules[\\/](@react-three|three-stdlib|zustand)[\\/]/,
                        },
                    ],
                },
            },
        },
    },
});
