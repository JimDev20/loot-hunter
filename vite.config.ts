import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

// './' lets the build run from any GitHub Pages path.
export default defineConfig({ base: './', plugins: [react(), tailwind()] });
