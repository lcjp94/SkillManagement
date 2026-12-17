// Assistant guidé, dans l'application compilée : « juriste + référencement + réseaux sociaux », de la proposition à
// « Tout retirer », sur un faux dossier personnel.
import { expect, test } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { auditerAccessibilite, cocher, contenu, demarrer, lancer, poserFauxClaude, poserFauxInstallateur, verifierEcran, exe } from './aide'

test.setTimeout(180_000)

test('proposer, mettre en place, donner la première demande, puis tout retirer', async () => {
  const accueil = mkdtempSync(join(tmpdir(), 'sm-e2e-assistant-'))
  poserFauxInstallateur(accueil)
  poserFauxClaude(accueil)
  const pandoc = join(accueil, 'bin', exe('pandoc'))
  const branchees = (): string[] => Object.keys((JSON.parse(readFileSync(join(accueil, '.claude.json'), 'utf8')) as { mcpServers: object }).mcpServers)

  const s = await lancer({ accueil })
  const { page } = s
  const [dossier] = s.dossiers
  const skillsPoses = (): string[] => contenu(join(dossier!, '.claude', 'skills'))
  try {
    await demarrer(page)
    await page.getByRole('button', { name: /Créer « Mon premier projet »/ }).click()
    await page.getByRole('link', { name: 'Projets', exact: true }).click()
    await page.getByRole('link', { name: 'Nouveau projet' }).click()

    await page.getByLabel('Nom du projet').fill('Visibilité du cabinet')
    await page.getByLabel(/À quoi verrez-vous que c’est réussi/).fill('Deux publications par semaine.')
    await page.getByRole('button', { name: 'Continuer' }).click()
    for (const besoin of [/Juridique/, /Référencement \(SEO\)/, /Publication sur les réseaux sociaux/]) await cocher(page.getByRole('checkbox', { name: besoin }))
    await page.getByRole('button', { name: 'Continuer' }).click()

    await cocher(page.getByRole('checkbox', { name: 'Claude Code', exact: true }))
    await page.getByRole('button', { name: 'Choisir un dossier' }).click()
    await cocher(page.getByRole('checkbox', { name: 'Notion', exact: true }))
    await verifierEcran(page, 'Nouveau projet – services')
    await auditerAccessibilite(page, 'Nouveau projet – services')
    await page.getByRole('button', { name: 'Continuer' }).click()

    await expect(page.getByRole('heading', { name: 'Outils et connexions pour Claude Code' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('checkbox', { name: /Pandoc/ })).toBeChecked()
    await expect(page.getByRole('checkbox', { name: /Notion/ })).toBeChecked()
    await page.getByText('Coût, risque et retrait').first().click()
    await verifierEcran(page, 'Nouveau projet – équipement')
    await auditerAccessibilite(page, 'Nouveau projet – équipement')
    expect(skillsPoses()).toEqual([])
    await page.getByRole('button', { name: 'Enregistrer et mettre en place' }).click()

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mise en place de « Visibilité du cabinet »')
    const tout = page.getByRole('button', { name: 'Tout installer' })
    await expect(tout).toBeDisabled()
    await page.getByLabel('Où ajouter les connexions ?').selectOption('partout')
    await verifierEcran(page, 'Mise en place – avant')
    await auditerAccessibilite(page, 'Mise en place – avant')
    expect(existsSync(pandoc)).toBe(false)

    await cocher(page.getByRole('checkbox', { name: /J’accepte ces licences/ }))
    await tout.click()
    await expect(page.getByText(/^Tout est en place/)).toBeVisible({ timeout: 60_000 })
    expect(skillsPoses().length).toBeGreaterThan(0)
    expect(existsSync(pandoc)).toBe(true)
    expect(branchees()).toEqual(['notion'])
    // Le compte reste à relier : la vérification se relance d'ici, y compris après être revenu plus tard
    await expect(page.getByText(/Il reste à vous connecter/)).toBeVisible()
    await page.reload()
    await page.getByRole('button', { name: 'Vérifier : Notion' }).click()
    await expect(page.getByText(/Il reste à vous connecter/)).toBeVisible({ timeout: 30_000 })
    await verifierEcran(page, 'Mise en place – après')
    await auditerAccessibilite(page, 'Mise en place – après')

    // La copie est remplacée : le presse-papiers de la personne n'est pas touché
    await page.evaluate(() => {
      navigator.clipboard.writeText = async (texte) => void ((globalThis as { copie?: string }).copie = texte)
    })
    await page.getByRole('button', { name: 'Copier' }).click()
    const copie = await page.evaluate(() => (globalThis as { copie?: string }).copie)
    expect(copie).toContain('Ce sera réussi quand : Deux publications par semaine.')
    expect(copie).toContain('attendez mon accord')

    await page.getByRole('link', { name: '← Fiche du projet' }).click()
    await page.getByRole('button', { name: 'Tout retirer…' }).click()
    const boite = page.getByRole('dialog', { name: 'Tout retirer ?' })
    await expect(boite.getByText('Pandoc')).toBeVisible()
    await verifierEcran(page, 'Tout retirer – confirmation')
    await auditerAccessibilite(page, 'Tout retirer – confirmation')
    await boite.getByRole('button', { name: 'Retirer', exact: true }).click()
    await expect(boite.getByRole('heading', { name: 'Retiré' })).toBeVisible({ timeout: 60_000 })
    await verifierEcran(page, 'Tout retirer – compte rendu')
    await auditerAccessibilite(page, 'Tout retirer – compte rendu')
    expect(skillsPoses()).toEqual([])
    expect(existsSync(pandoc)).toBe(false)
    expect(branchees()).toEqual([])
  } finally {
    await s.fermer()
    rmSync(accueil, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
})
