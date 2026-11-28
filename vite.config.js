import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/* порт 1420 — дефолтный devUrl tauri.conf.json, менять надо оба */
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: '127.0.0.1',
    watch: { ignored: ['**/src-tauri/**'] },
  },
  build: {
    /* webview2 на win10/11 — chrome105+, не выше: esbuild-таргет влияет только
       на синтаксис, всё равно режет esbuild-минификацией */
    target: 'chrome105',
    minify: 'esbuild',
    sourcemap: false,
    rollupOptions: {
      output: {
        /* WebView кэширует библиотеки отдельно от меняющегося кода плеера. */
        manualChunks(id) {
          if (/\/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react'
          if (id.includes('node_modules/framer-motion')) return 'framer-motion'
        },
      },
    },
  },
})
