// Écran « Équipes » : lecture seule, en français puis en anglais, sans jargon, sans rien écrire sur le disque.
import { expect, test } from '@playwright/test'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { auditerAccessibilite, demarrer, lancer, poserFauxClaude, texteInterface, verifierEcran } from './aide'

test.setTimeout(180_000)

test('les équipes se lisent sans rien installer, en français puis en anglais', async () => {
  const accueil = mkdtempSync(join(tmpdir(), 'sm-e2e-equipes-'))
  const donnees = mkdtempSync(join(tmpdir(), 'sm-e2e-equipes-donnees-'))
  poserFauxClaude(accueil)
  const avant = readdirSync(accueil, { recursive: true }).map(String).sort()

  let s = await lancer({ accueil, donnees })
  try {
    await demarrer(s.page)
    await s.page.getByRole('button', { name: /Créer « Mon premier projet »/ }).click()
    await s.page.getByRole('link', { name: 'Équipes' }).click()
    const { page } = s
    await expect(page.getByRole('heading', { level: 1, name: 'Équipes' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Attack Team', 'Recon Team', 'Reverse Team', 'Code Team', 'Guard Team'])
    // Les trois équipes offensives portent l'avertissement d'usage ; les deux autres non
    await expect(page.getByText('À lire avant de vous en servir')).toHaveCount(3)
    await expect(page.getByRole('heading', { level: 3 })).toHaveCount(30)
    // Rien ne s'installe : les deux seuls boutons ouvrent le choix de skills à importer (Claude-Red et Claude-OSINT)
    await expect(page.getByRole('main').getByRole('button')).toHaveText(['Choisir des skills…', 'Choisir des skills…'])
    await expect(page.getByText('Choix en attente').first()).toBeVisible()
    await expect(page.getByText('Non relevé').first()).toBeVisible()

    await verifierEcran(page, 'Équipes')
    await page.locator('details > summary', { hasText: 'Voir le détail' }).first().click()
    await expect(page.getByText(/relevé au commit [0-9a-f]{7}/).first()).toBeVisible()
    await verifierEcran(page, 'Équipes – détail ouvert')
    await auditerAccessibilite(page, 'Équipes')
    await s.fermer()

    // Même dossier de données, interface en anglais
    s = await lancer({ accueil, donnees, langue: 'en' })
    const en = s.page
    await en.getByRole('link', { name: 'Teams' }).click()
    await expect(en.getByRole('heading', { level: 1, name: 'Teams' })).toBeVisible()
    await expect(en.getByText('Read before you rely on them')).toHaveCount(3)
    await en.locator('details > summary', { hasText: 'See details' }).first().click()
    const texte = await texteInterface(en)
    expect(texte.match(/.{0,30}([àâçéèêëîïôûùüœ]|\b(vous|votre|pour|avec|dans|une|des|les|sont|sur)\b).{0,30}/i)?.[0] ?? null, 'texte français dans la version anglaise').toBeNull()
    await verifierEcran(en, 'Teams')
    await auditerAccessibilite(en, 'Teams')
  } finally {
    await s.fermer().catch(() => undefined)
    // Aucun fichier posé dans le faux dossier personnel par la lecture des équipes
    expect(readdirSync(accueil, { recursive: true }).map(String).filter((f) => /pentest|garak|promptfoo|\.mcp/i.test(f) && !avant.includes(f))).toEqual([])
    rmSync(accueil, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
    rmSync(donnees, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
})
