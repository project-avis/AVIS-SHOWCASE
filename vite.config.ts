
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { ditherPresets } from './vite-plugins/ditherPresets';

export default defineConfig({
  base: './',
  cacheDir: './.vite-cache',
  plugins: [react(), ditherPresets()],
  server: {
    host: true, // 或者设为 '0.0.0.0'
    port: 5173  // 你的默认端口
  }
});

