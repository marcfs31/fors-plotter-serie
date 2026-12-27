import { defineConfig } from '@playwright/test'

export default defineConfig({ testDir: 'e2e', testIgnore: process.env['ARDUINO_IDE'] ? 'app.spec.ts' : 'ide.spec.ts', timeout: 60_000, workers: 3, fullyParallel: true, reporter: 'list' })
