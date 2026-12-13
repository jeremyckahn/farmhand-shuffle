/* Dedicated vitest config for `scripts/dump-machine-state.test.ts`.
 *
 * The dump spec is a regeneration tool, not a test suite member: the root
 * vite.config.mjs excludes `scripts/**` from the normal test run, and this
 * config runs the spec explicitly via
 * `npm run generate:state-machine-map`.
 */
import { fileURLToPath } from 'node:url'

import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Pin the project root to the repo so the include pattern resolves the
    // same way regardless of the config file's location.
    root: fileURLToPath(new URL('..', import.meta.url)),
    include: ['scripts/dump-machine-state.test.ts'],
    environment: 'node',
  },
})
