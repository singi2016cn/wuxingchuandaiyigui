import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(dirname, '../dist');
const base = process.env.VITE_BASE || '/';

// GitHub Pages 等静态托管没有服务端重写规则：
// 复制 index.html 为 404.html 兜底 SPA 深链，并写入 .nojekyll 跳过 Jekyll 处理。
function staticHostFallback(): Plugin {
  return {
    name: 'static-host-fallback',
    apply: 'build',
    closeBundle() {
      const indexFile = path.join(outDir, 'index.html');
      if (!fs.existsSync(indexFile)) return;
      fs.copyFileSync(indexFile, path.join(outDir, '404.html'));
      fs.writeFileSync(path.join(outDir, '.nojekyll'), '');
    },
  };
}

export default defineConfig({
  root: dirname,
  base,
  plugins: [react(), staticHostFallback()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    fs: {
      allow: [path.resolve(dirname, '..')],
    },
    proxy: {
      '/api': 'http://localhost:3001',
      '/uploads': 'http://localhost:3001',
    },
  },
  build: {
    outDir,
    emptyOutDir: true,
  },
});
