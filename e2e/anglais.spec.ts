// Interface en anglais : chaque écran s'affiche dans la langue choisie, sans reste de français, et la langue se règle depuis les Réglages.
import { expect, test, type Page } from '@playwright/test'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cocher, lancer, lire, poserFauxClaude, poserFauxInstallateur, texteInterface, verifierEcran, exe, dossierApplicationClaude } from './aide'

test.setTimeout(240_000)

// Des signes qui n'existent pas en anglais : lettres accentuées et mots français courants
const FRANCAIS = /[àâçéèêëîïôûùüœ]|\b(vous|votre|vos|pour|avec|dans|une|des|les|sont|sur|ou)\b/i

async function sansFrancais(page: Page, ecran: string): Promise<void> {
  // Le nom de chaque langue s'écrit dans cette langue : « Français » reste en français dans les Réglages
  const texte = (await texteInterface(page)).replace(/\bFrançais\b/g, '')
  const trouve = texte.match(new RegExp(`.{0,30}(${FRANCAIS.source}).{0,30}`, 'i'))
  expect(trouve?.[0] ?? null, `texte français sur « ${ecran} »`).toBeNull()
  await verifierEcran(page, ecran, { mesure: ecran === 'Dashboard' })
}

test('l\'application s\'utilise entièrement en anglais, et la langue se règle depuis les Réglages', async () => {
  const s = await lancer({ dossiers: 1, langue: 'en' })
  const { page } = s
  try {
    // --- Parcours de démarrage
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Which AI assistants do you use?')
    await expect(page.getByText('No key or account is needed.')).toBeVisible()
    await sansFrancais(page, 'Start – assistants')
    await cocher(page.getByRole('checkbox', { name: 'Claude Code', exact: true }))
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByLabel('First name').fill('Camille')
    await sansFrancais(page, 'Start – name')
    await page.getByRole('button', { name: 'Continue' }).click()
    await sansFrancais(page, 'Start – profession')
    await cocher(page.getByRole('radio', { name: /Legal \/ law/ }))
    await page.getByRole('button', { name: 'Continue' }).click()
    await sansFrancais(page, 'Start – comfort')
    await cocher(page.getByRole('radio', { name: /^Beginner/ }))
    await page.getByRole('button', { name: 'Continue' }).click()
    await sansFrancais(page, 'Start – goals')
    await cocher(page.getByRole('checkbox', { name: 'Legal work', exact: true }))
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Here is what we suggest')
    await expect(page.getByText(/\d+ skills? selected/)).toBeVisible()
    await sansFrancais(page, 'Start – suggestion')

    // --- Fiche du projet : le premier projet porte un nom français enregistré, affiché en anglais
    await page.getByRole('button', { name: /Create “My first project”/ }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('My first project')
    await expect(page.getByText('Never applied')).toBeVisible()
    await sansFrancais(page, 'Project – installations')
    await page.getByRole('tab', { name: 'Skills' }).click()
    await sansFrancais(page, 'Project – skills')
    await page.getByRole('tab', { name: 'Folder layout' }).click()
    await sansFrancais(page, 'Project – folder layout')
    await page.getByRole('tab', { name: 'History' }).click()
    await sansFrancais(page, 'Project – history')

    // --- Aperçu avant installation
    await page.getByRole('tab', { name: 'Installations' }).click()
    await page.getByRole('button', { name: 'Choose a folder and install' }).click()
    const dialogue = page.getByRole('dialog', { name: 'Install in Claude Code' })
    await expect(dialogue).toBeVisible()
    await sansFrancais(page, 'Preview before installing')
    await page.keyboard.press('Escape')

    // --- Écrans principaux
    for (const [lien, h1, nom] of [
      ['Projects', 'Projects', 'Projects'],
      ['Library', 'Library', 'Library'],
      ['Inventory', 'Inventory', 'Inventory'],
      ['Dashboard', 'Dashboard', 'Dashboard'],
      ['Settings', 'Settings', 'Settings']
    ] as const) {
      await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: lien }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(h1)
      await page.waitForTimeout(600)
      await sansFrancais(page, nom)
    }

    // --- Le catalogue et les réponses du processus principal sont traduits, les identifiants restent intacts
    const catalogue = await lire<{ slug: string; name: string; description: string; category: string }[]>(page, 'catalogue.liste')
    const premier = catalogue.find((k) => k.slug === 'revue-contrat')
    expect(premier?.name).toBe('Contract review')
    expect(premier?.category).toBe('juridique')
    // Le contenu du skill (ce que l'assistant lira) est en anglais, avec le même identifiant
    const detail = await lire<{ slug: string; content: string }>(page, 'catalogue.detail', { slug: 'revue-contrat' })
    expect(detail.slug).toBe('revue-contrat')
    expect(detail.content).toContain('# Contract review')
    expect(detail.content).not.toMatch(/[àâçéèêëîïôùûœ]/i)
    const refus = await lire<{ message?: string }>(page, 'projets.liste', {}).catch((e: Error) => ({ message: e.message }))
    expect(refus).toBeTruthy()

    // --- Réglages : repasser en français recharge l'interface dans cette langue
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Settings' }).click()
    await cocher(page.getByRole('radio', { name: 'Français' }))
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Réglages')
    await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toBeVisible()
  } finally {
    await s.fermer()
  }
})

test('en anglais : inventaire, outils, connexions, application Claude, mise en place, retrait et réglages d\'IA', async () => {
  const accueil = mkdtempSync(join(tmpdir(), 'sm-e2e-en-'))
  poserFauxInstallateur(accueil)
  poserFauxClaude(accueil)
  // Les réglages de l'application Claude et Node.js, comme dans le parcours en français
  const config = join(dossierApplicationClaude(accueil), 'claude_desktop_config.json')
  mkdirSync(join(config, '..'), { recursive: true })
  writeFileSync(config, '{\n  "preferences": {\n    "menuBarEnabled": false\n  }\n}\n')
  mkdirSync(join(accueil, 'bin', 'node_modules', 'npm', 'bin'), { recursive: true })
  copyFileSync(process.execPath, join(accueil, 'bin', exe('node')))
  writeFileSync(join(accueil, 'bin', 'node_modules', 'npm', 'bin', 'npm-cli.js'), '')
  const s = await lancer({ accueil, langue: 'en', dossiers: 1 })
  const { page } = s
  try {
    await cocher(page.getByRole('checkbox', { name: 'Claude Code', exact: true }))
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: 'Continue' }).click()
    await cocher(page.getByRole('radio', { name: /Legal \/ law/ }))
    await page.getByRole('button', { name: 'Continue' }).click()
    await cocher(page.getByRole('radio', { name: /^Beginner/ }))
    await page.getByRole('button', { name: 'Continue' }).click()
    await cocher(page.getByRole('checkbox', { name: 'Legal work', exact: true }))
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: /Create “My first project”/ }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('My first project')

    // --- Inventaire avec un faux poste : outils, connexions, extensions, skills
    await page.getByRole('link', { name: 'Inventory' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Inventory')
    const outils = page.getByRole('region', { name: /^Computer tools/ })
    await expect(outils).toBeVisible()
    await sansFrancais(page, 'Inventory – with a computer')

    await outils.getByRole('button', { name: 'Add a tool…' }).click()
    const boiteOutil = page.getByRole('dialog', { name: 'Add a tool' })
    await expect(boiteOutil).toBeVisible()
    await sansFrancais(page, 'Add a tool – list')
    await boiteOutil.locator('.case-carte', { hasText: 'Sort and filter' }).click()
    await sansFrancais(page, 'Add a tool – consent')
    await page.keyboard.press('Escape')

    const connexions = page.getByRole('region', { name: /^Connections to services/ })
    await connexions.getByRole('button', { name: 'Add a connection…' }).click()
    const boiteConnexion = page.getByRole('dialog', { name: 'Add a connection' })
    await expect(boiteConnexion).toBeVisible()
    await sansFrancais(page, 'Add a connection – list')
    await boiteConnexion.locator('.case-carte', { hasText: 'Microsoft Learn' }).click()
    await sansFrancais(page, 'Add a connection – consent')
    await page.keyboard.press('Escape')

    // --- Application Claude : connexions locales et skills en ZIP
    const appClaude = page.getByRole('region', { name: /^Claude app \(chat\)/ })
    await page.getByRole('region', { name: /^Skills for chat/ }).getByRole('button', { name: 'Prepare skills…' }).click()
    await expect(page.getByRole('dialog', { name: 'Prepare skills for the Claude app' })).toBeVisible()
    await sansFrancais(page, 'Claude app – prepare skills')
    await page.keyboard.press('Escape')
    await appClaude.getByRole('button', { name: 'Add a local connection…' }).click()
    await expect(page.getByRole('dialog', { name: 'Add a connection to the Claude app' })).toBeVisible()
    await sansFrancais(page, 'Claude app – add a connection')
    await page.keyboard.press('Escape')

    // --- Mise en place, puis « Tout retirer »
    await page.getByRole('link', { name: 'Projects' }).click()
    await page.getByRole('link', { name: /My first project/ }).first().click()
    await page.getByRole('button', { name: 'Setup' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Setting up')
    await page.waitForTimeout(500)
    await sansFrancais(page, 'Setup')
    await page.goBack()
    await page.getByRole('button', { name: 'Remove everything…' }).click()
    await expect(page.getByRole('dialog', { name: 'Remove everything?' })).toBeVisible()
    await page.waitForTimeout(500)
    await sansFrancais(page, 'Remove everything')
    await page.keyboard.press('Escape')

    // --- Réglages : IA facultative, analyse approfondie, mises à jour, à propos
    await page.getByRole('link', { name: 'Settings' }).click()
    await page.waitForTimeout(600)
    await sansFrancais(page, 'Settings – full')

    // --- Bibliothèque : recherche en ligne et rédaction
    await page.getByRole('link', { name: 'Library' }).click()
    await page.getByRole('tab', { name: 'Search online' }).click()
    await expect(page.getByText('Where to search')).toBeVisible()
    await sansFrancais(page, 'Search online')
  } finally {
    await s.fermer()
    rmSync(accueil, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
})
