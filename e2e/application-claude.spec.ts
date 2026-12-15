// L'application Claude (discussion), dans l'application compilée, sur un faux dossier personnel : ajouter une connexion
// locale à son fichier de réglages puis la retirer, préparer un skill en fichier ZIP puis supprimer le fichier.
import { expect, test } from '@playwright/test'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { auditerAccessibilite, cocher, demarrer, lancer, verifierEcran } from './aide'

test.setTimeout(180_000)

// Tel que l'application Claude l'écrit : deux espaces, ses propres rubriques, une fin de ligne
const ORIGINE = '{\n  "coworkUserFilesPath": "C:\\\\Users\\\\x\\\\Documents",\n  "preferences": {\n    "menuBarEnabled": false\n  }\n}\n'

test('une connexion locale s’ajoute à l’application Claude et se retire ; un skill se prépare en ZIP', async () => {
  const accueil = mkdtempSync(join(tmpdir(), 'sm-e2e-appclaude-'))
  const config = join(accueil, 'AppData', 'Local', 'Claude-Data', 'claude_pzs8sxrjxfjjc', 'claude_desktop_config.json')
  mkdirSync(join(config, '..'), { recursive: true })
  writeFileSync(config, ORIGINE)
  // Node.js et son gestionnaire de paquets : ce que la connexion demande pour se lancer
  mkdirSync(join(accueil, 'bin', 'node_modules', 'npm', 'bin'), { recursive: true })
  copyFileSync(process.execPath, join(accueil, 'bin', 'node.exe'))
  writeFileSync(join(accueil, 'bin', 'node_modules', 'npm', 'bin', 'npm-cli.js'), '')

  const s = await lancer({ accueil })
  const { page } = s
  const [dossierZip] = s.dossiers
  try {
    await demarrer(page)
    await page.getByRole('button', { name: /Créer « Mon premier projet »/ }).click()
    await page.getByRole('link', { name: 'État des lieux' }).click()

    const rubrique = page.getByRole('region', { name: /^Application Claude \(discussion\)/ })
    await rubrique.getByRole('button', { name: 'Ajouter une connexion locale…' }).click()
    const boite = page.getByRole('dialog', { name: 'Ajouter une connexion à l’application Claude' })
    await verifierEcran(page, 'Application Claude – liste')
    await auditerAccessibilite(page, 'Application Claude – liste')
    await boite.locator('.case-carte', { hasText: 'Playwright' }).click()
    await expect(boite.getByRole('button', { name: 'Ajouter', exact: true })).toBeDisabled()
    await verifierEcran(page, 'Application Claude – accord')
    await auditerAccessibilite(page, 'Application Claude – accord')
    await cocher(boite.getByRole('checkbox', { name: /Je fais confiance à cet éditeur/ }))
    await boite.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(boite.getByText(/Fermez complètement l’application Claude/)).toBeVisible({ timeout: 30_000 })
    await verifierEcran(page, 'Application Claude – ajoutée')
    const ecrit = JSON.parse(readFileSync(config, 'utf8')) as { mcpServers: Record<string, unknown>; preferences: unknown }
    expect(ecrit.mcpServers).toEqual({ playwright: { command: 'npx', args: ['-y', '@playwright/mcp@0.0.87'] } })
    expect(ecrit.preferences).toEqual({ menuBarEnabled: false })
    await boite.getByRole('button', { name: 'Terminé' }).click()

    await expect(rubrique.getByText('Ajoutée par SkillManagement')).toBeVisible()
    await rubrique.getByRole('button', { name: 'Retirer la connexion de l’application Claude : playwright' }).click()
    await expect(rubrique.getByText('Ajoutée par SkillManagement')).toHaveCount(0)
    expect(readFileSync(config, 'utf8')).toBe(ORIGINE)

    const zips = page.getByRole('region', { name: /^Skills pour la discussion/ })
    await zips.getByRole('button', { name: 'Préparer des skills…' }).click()
    const preparation = page.getByRole('dialog', { name: 'Préparer des skills pour l’application Claude' })
    await preparation.getByLabel('Chercher un skill').fill('SEO Technique')
    await cocher(preparation.getByRole('checkbox', { name: /SEO Technique/ }))
    await expect(preparation.getByRole('button', { name: 'Préparer les fichiers' })).toBeDisabled()
    await preparation.getByRole('button', { name: /Choisir le dossier des fichiers/ }).click()
    await expect(preparation.getByText(dossierZip!)).toBeVisible()
    await verifierEcran(page, 'Skills ZIP – choix')
    await auditerAccessibilite(page, 'Skills ZIP – choix')
    await preparation.getByRole('button', { name: 'Préparer les fichiers' }).click()
    await expect(preparation.getByRole('heading', { name: 'Prêts à envoyer' })).toBeVisible({ timeout: 30_000 })
    await expect(preparation.getByRole('heading', { name: 'Pour les envoyer' })).toBeVisible()
    expect(existsSync(join(dossierZip!, 'seo-technique.zip'))).toBe(true)
    await verifierEcran(page, 'Skills ZIP – prêts')
    await auditerAccessibilite(page, 'Skills ZIP – prêts')
    await preparation.getByRole('button', { name: 'Terminé' }).click()

    await expect(zips.getByText('seo-technique.zip')).toBeVisible()
    await zips.getByText('Comment retirer un skill envoyé').click()
    await verifierEcran(page, 'Skills ZIP – liste')
    await auditerAccessibilite(page, 'Skills ZIP – liste')
    await zips.getByRole('button', { name: 'Supprimer le fichier préparé : SEO Technique' }).click()
    await expect(zips.getByText('seo-technique.zip')).toHaveCount(0)
    expect(existsSync(join(dossierZip!, 'seo-technique.zip'))).toBe(false)
  } finally {
    await s.fermer()
    rmSync(accueil, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
})
