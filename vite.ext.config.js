import { defineConfig } from 'vite'; import react from '@vitejs/plugin-react'; import fs from 'node:fs'; import path from 'node:path';
// Extensions may not start workers from memory, which is how Nym ships its worker. So unpack it, unchanged, into a file.
let source;
const write = { name: 'nym-worker-write', closeBundle() { if (!source) throw new Error('The Nym worker was not unpacked'); fs.writeFileSync('dist-ext/nym-tunnel.js', source.slice(source.indexOf('\n', 10) + 1)); } };
const unpack = () => ({ name: 'nym-worker-file', enforce: 'pre', transform(code, id) { if (!id.replace(/\\/g, '/').endsWith('@nymproject/mix-tunnel/dist/esm/index.js')) return;
  const m = /createBase64WorkerFactory\('([A-Za-z0-9+/=]+)'/.exec(code); if (!m || code.split('new WorkerFactory()').length !== 2) throw new Error('mix-tunnel changed shape: check vite.ext.config.js');
  source = Buffer.from(m[1], 'base64').toString('utf8');
  return { code: code.replace(m[1], '').replace('new WorkerFactory()', "new Worker(new URL('/nym-tunnel.js', self.location.origin).href)"), map: null }; } });
export default defineConfig({ root: 'ext', base: '/', publicDir: 'public', plugins: [react(), write], worker: { format: 'es', plugins: () => [unpack()] }, build: { outDir: path.resolve('dist-ext'), emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, modulePreload: false, rollupOptions: { input: ['ext/check.html', 'ext/offscreen.html'] } } });
