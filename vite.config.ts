import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite';

function offlineYard(): Plugin {
  return {
    name: 'little-digger-offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const template = readFileSync('scripts/sw.js', 'utf8');
      const publicFiles = ['manifest.json', 'icon-192.png', 'icon-512.png', 'fonts/nunito-latin.woff2'];
      const files = [...new Set(['index.html', ...Object.keys(bundle), ...publicFiles])].sort();
      const hash = createHash('sha256').update(template).update(files.join('|'));
      for (const file of publicFiles) hash.update(readFileSync(path.join('public', file)));
      const html = bundle['index.html'];
      if (html?.type === 'asset') hash.update(html.source);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: template
          .replace('__YARD_CACHE__', 'little-digger-' + hash.digest('hex').slice(0, 12))
          .replace('__YARD_FILES__', JSON.stringify(files.map((file) => '/' + file))),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), offlineYard()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  server: {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
    hmr: process.env.DISABLE_HMR !== 'true',
  },
});
