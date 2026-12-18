import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const API_TARGET = process.env.VITE_DEV_PROXY_TARGET || 'http://localhost:8787'

export default defineConfig({
  plugins: [react()],
  // Android WebView 通过虚拟域名映射离线包，使用相对路径
  base: './',
  server: {
    host: true,
    proxy: {
      '/api': { target: API_TARGET, changeOrigin: true },
      '/static': { target: API_TARGET, changeOrigin: true },
    },
  },
  build: {
    // 新旧并存：输出到 web-v2，不覆盖旧版 web/
    outDir: '../app/src/main/assets/web-v2',
    emptyOutDir: true,
    target: 'chrome80',
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
      },
    },
  },
})
