import { defineConfig } from 'vite'; import react from '@vitejs/plugin-react';
// The browser itself refuses a direct call to any BNB Chain server: none is listed here.
// wss: is Nym's entry gateways (picked at random), validator.nymtech.net is Nym's own directory.
const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src blob: 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self' data: blob: https://validator.nymtech.net wss:; base-uri 'none'; form-action 'none'";
export default defineConfig({ base: './', plugins: [react(), { name: 'csp', apply: 'build', transformIndexHtml: (h) => h.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}">`) }], worker: { format: 'es' }, build: { rollupOptions: { input: ['index.html', 'try.html'] }, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 20000 } });
