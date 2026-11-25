import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const PUBLIC_URL = '/admin';

export default defineConfig({
  base: PUBLIC_URL,
  define: {
    'process.env.PUBLIC_URL': JSON.stringify(PUBLIC_URL)
  },
  plugins: [react()],
  build: { outDir: 'admin', sourcemap: false },
  server: {
    port: 5174,
    proxy: {
      '/api': { target: 'http://100.125.39.89:8087', changeOrigin: true }
    }
  }
});
