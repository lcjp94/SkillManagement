import { defineConfig } from '@playwright/test'

// Démonstration filmée : à lancer à la main (npm run demo), jamais avec les parcours de test.
export default defineConfig({
  testDir: 'e2e-demo',
  timeout: 600_000,
  workers: 1
})
