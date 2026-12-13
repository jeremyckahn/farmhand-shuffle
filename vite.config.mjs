/* c8 ignore start */
import react from '@vitejs/plugin-react'
import { defineConfig, mergeConfig } from 'vite'
import {
  defineConfig as vitestDefineConfig,
  configDefaults,
} from 'vitest/config'

const viteConfig = defineConfig({
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call
  plugins: [react()],
})

const vitestConfig = vitestDefineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setupTests.ts',
    restoreMocks: true,
    exclude: [...configDefaults.exclude, '.claude/**', 'scripts/**'],
    coverage: {
      reporter: ['text', 'html'],
      exclude: [
        'node_modules',
        'src/setupTests.ts',
        'storybook-static',
        'dist',
        'dist-lib',
        'src/ui/components/*/*.stories.ts',
        'src/ui/components/*/*.stories.tsx',
        'src/__mocks__',
        '.storybook',
      ],
    },
  },
})

export default mergeConfig(viteConfig, vitestConfig)
