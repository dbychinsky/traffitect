import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
    base: process.env.GITHUB_ACTIONS === 'true' ? '/traffitect/' : '/',
    plugins: [react()],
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
