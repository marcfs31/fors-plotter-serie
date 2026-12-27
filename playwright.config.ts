import { defineConfig } from '@playwright/test'

export default defineConfig({ testDir: 'e2e', timeout: 60_000, workers: 3, fullyParallel: true, reporter: 'list' })
