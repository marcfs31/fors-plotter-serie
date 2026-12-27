import { builtinModules } from 'node:module'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** The Arduino IDE extension: `--mode page` builds what it shows, `--mode host` what runs in the IDE. */
export default defineConfig(({ mode }) =>
  mode === 'host'
    ? {
        build: {
          outDir: 'dist-ide/out',
          target: 'node20',
          minify: false,
          lib: { entry: 'src/ide/extension.ts', formats: ['cjs'], fileName: () => 'extension.js' },
          rollupOptions: { external: ['vscode', 'serialport', /^node:/, ...builtinModules] }
        }
      }
    : {
        plugins: [react()],
        base: './',
        define: { 'process.env.NODE_ENV': '"production"' },
        build: {
          outDir: 'dist-ide/media',
          target: 'chrome120',
          cssCodeSplit: false,
          rollupOptions: {
            input: 'src/ide/page.ts',
            output: { format: 'iife', entryFileNames: 'page.js', assetFileNames: (a) => (a.names[0]?.endsWith('.css') ? 'page.css' : '[name][extname]') }
          }
        }
      }
)
