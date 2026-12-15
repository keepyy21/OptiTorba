import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Самодостатня демо-збірка: один JS і один CSS без динамічних чанків, ресурси вбудовані в код.
// Далі scripts/build-demo.mjs вставляє їх у єдиний HTML-фрагмент.
export default defineConfig({
  plugins: [react()],
  base: './',
  define: { 'import.meta.env.VITE_DEMO_BUILD': JSON.stringify('true') },
  build: {
    outDir: 'dist-demo',
    emptyOutDir: true,
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 5000,
    rollupOptions: { output: { codeSplitting: false } },
  },
})
