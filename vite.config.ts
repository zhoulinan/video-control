import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

const apiTarget = process.env.VITE_API_TARGET ?? 'http://127.0.0.1:8901'

export default defineConfig({
  root: resolve(__dirname, 'src/frontend'),
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 8902,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 8902,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    // root 是 src/frontend，前端测试落在项目根 tests/frontend（绝对路径避免相对 root 混淆）
    include: ['../../tests/frontend/**/*.test.{ts,tsx}'],
  },
})
