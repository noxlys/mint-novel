import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    // 目录弹层回归需要实际的 CSS 继承关系。
    css: { include: [/\/styles\/global\.css$/, /\/(StoryCataloguePage|BottomSheet)\.module\.css$/] },
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
  },
})
