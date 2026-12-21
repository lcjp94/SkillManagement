// Écran « Équipes » : lecture en français puis en anglais, sans jargon, sans rien écrire sur le disque ; l'aperçu de l'installation d'une équipe (sans rien poser).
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
    // Rien ne s'installe à l'ouverture : un bouton d'aperçu par équipe, le choix de skills de Claude-Red et de Claude-OSINT, et l'analyse des extensions
    await expect(page.getByRole('main').getByRole('button')).toHaveText(['Installer l’équipe…', 'Voir le guide d’installation…', 'Analyser et poser…', 'Choisir des skills…', 'Voir le guide d’installation…', 'Voir le guide d’installation…', 'Installer l’équipe…', 'Choisir des skills…', 'Voir le guide d’installation…', 'Installer l’équipe…', 'Voir le guide d’installation…', 'Voir le guide d’installation…', 'Voir le guide d’installation…', 'Voir le guide d’installation…', 'Voir le guide d’installation…', 'Installer l’équipe…', 'Analyser et poser…', 'Analyser et poser…', 'Analyser et poser…', 'Analyser et poser…', 'Installer l’équipe…'])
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

test('« Installer l’équipe » montre un aperçu, exige la mise en garde des équipes offensives et ne pose rien d’ici', async () => {
  const accueil = mkdtempSync(join(tmpdir(), 'sm-e2e-equipes-ap-'))
  const donnees = mkdtempSync(join(tmpdir(), 'sm-e2e-equipes-ap-donnees-'))
  poserFauxClaude(accueil)
  const avant = readdirSync(accueil, { recursive: true }).map(String).sort()
  const s = await lancer({ accueil, donnees })
  try {
    await demarrer(s.page)
    await s.page.getByRole('button', { name: /Créer « Mon premier projet »/ }).click()
    await s.page.getByRole('link', { name: 'Équipes' }).click()
    const { page } = s
    await expect(page.getByRole('heading', { level: 1, name: 'Équipes' })).toBeVisible()

    // Équipe offensive : rien ne se pose en un geste aujourd'hui, mais la mise en garde se coche
    await page.getByRole('button', { name: 'Installer l’équipe Attack Team' }).click()
    const fenetre = page.getByRole('dialog')
    await expect(fenetre.getByRole('heading', { name: 'Installer Attack Team' })).toBeVisible()
    await expect(fenetre.getByText('Rien ne peut être posé en un geste pour cette équipe')).toBeVisible()
    await expect(fenetre.getByText('Claude-Red')).toBeVisible()
    await expect(fenetre.getByText('À choisir')).toBeVisible()
    const poser = fenetre.getByRole('button', { name: 'Poser ce qui peut l’être' })
    await expect(poser).toBeDisabled()
    await fenetre.getByRole('checkbox', { name: 'J’ai lu cette mise en garde.' }).check()
    await expect(poser).toBeDisabled()
    await auditerAccessibilite(page, 'Équipes – aperçu Attack')
    await fenetre.getByRole('button', { name: 'Annuler' }).click()
    await expect(fenetre).toBeHidden()

    // Équipe de reconnaissance : la connexion demande un projet, et la clé se lit dans une variable (présence seulement)
    await page.getByRole('button', { name: 'Installer l’équipe Recon Team' }).click()
    await expect(fenetre.getByRole('heading', { name: 'Installer Recon Team' })).toBeVisible()
    await expect(fenetre.getByLabel('Projet qui reçoit les connexions')).toBeVisible()
    await expect(fenetre.getByText('VIRUSTOTAL_API_KEY')).toBeVisible()
    await expect(fenetre.getByText(/^(Définie|À définir)$/)).toBeVisible()
    await verifierEcran(page, 'Équipes – aperçu Recon')
    await auditerAccessibilite(page, 'Équipes – aperçu Recon')
    await fenetre.getByRole('button', { name: 'Annuler' }).click()
    await expect(fenetre).toBeHidden()

    // Un élément à installer soi-même : un guide, rien n'est posé
    await page.getByRole('button', { name: 'Voir le guide d’installation de IDA Pro MCP' }).click()
    await expect(fenetre.getByRole('heading', { name: 'Installer vous-même' })).toBeVisible()
    await expect(fenetre.getByRole('heading', { name: 'Les étapes' })).toBeVisible()
    await expect(fenetre.getByText('IDA Pro', { exact: true })).toBeVisible()
    await expect(fenetre.getByText(/^(Présent sur cet ordinateur|Non trouvé aux emplacements habituels|Non relevé)$/).first()).toBeVisible()
    await verifierEcran(page, 'Équipes – guide IDA')
    await auditerAccessibilite(page, 'Équipes – guide IDA')
    await fenetre.getByRole('button', { name: 'Fermer' }).first().click()
    await expect(fenetre).toBeHidden()

    // Équipe de protection : pas de mise en garde, les programmes sont listés avec leur version
    await page.getByRole('button', { name: 'Installer l’équipe Guard Team' }).click()
    await expect(fenetre.getByRole('heading', { name: 'Installer Guard Team' })).toBeVisible()
    await expect(fenetre.getByText('garak 0.18.0')).toBeVisible()
    await expect(fenetre.getByText('promptfoo 0.128.0')).toBeVisible()
    await expect(fenetre.getByRole('checkbox')).toHaveCount(0)
    await verifierEcran(page, 'Équipes – aperçu Guard')
    await auditerAccessibilite(page, 'Équipes – aperçu Guard')
    await fenetre.getByRole('button', { name: 'Annuler' }).click()
    // Aucun bouton de retrait : l'application n'a rien posé pour une équipe
    await expect(page.getByRole('button', { name: /Retirer l’équipe/ })).toHaveCount(0)
  } finally {
    await s.fermer().catch(() => undefined)
    expect(readdirSync(accueil, { recursive: true }).map(String).filter((f) => !avant.includes(f) && /garak|promptfoo|skillspector|semgrep/i.test(f))).toEqual([])
    rmSync(accueil, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
    rmSync(donnees, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
})
