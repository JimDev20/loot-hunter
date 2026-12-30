import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';

/** Built pages may run only our own code and talk only to our own database, so injected code cannot steal a login. */
const contentPolicy = (db: string): Plugin => ({
  name: 'content-policy', apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', injectTo: 'head-prepend', attrs: { 'http-equiv': 'Content-Security-Policy', content: [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'", // wasm and blob: are the text reader
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    `img-src 'self' data: blob: ${db}`,
    `connect-src 'self' data: blob: ${db}`,
    "object-src 'none'", "frame-src 'none'", "base-uri 'none'", "form-action 'self'",
  ].join('; ') } }],
});

// './' lets the build run from any GitHub Pages path.
export default defineConfig(({ mode }) => {
  const url = loadEnv(mode, process.cwd()).VITE_SUPABASE_URL;
  return { base: './', plugins: [react(), tailwind(), contentPolicy(url ? new URL(url).origin : '')] };
});
