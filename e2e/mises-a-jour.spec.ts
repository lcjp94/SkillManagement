// Mises à jour d'un skill importé, de bout en bout : un faux GitHub dont le contenu change pendant le parcours.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { demarrerServeurGithub } from '../tests/helpers/serveurs'
import { auditerAccessibilite, demarrer, lancer, verifierEcran } from './aide'

const skillMd = (consigne: string) => `---\nname: seo-local\ndescription: Améliorer le référencement local\n---\n\n# Référencement local\n\n${consigne}\n`
const CHEMIN = 'skills/seo-local/SKILL.md'

test('un skill importé change dans son dépôt : signalé, comparé, mis à jour sur clic, réinstallé, puis remis en arrière', async () => {
  const depot = { [CHEMIN]: skillMd('Vérifier la fiche de l’établissement.') }
  // Le faux serveur relit cet objet à chaque demande : le modifier, c'est publier une nouvelle version
  const gh = await demarrerServeurGithub({ depots: { 'acme/skills': depot }, licences: { 'acme/skills': 'MIT' } })
  const s = await lancer({ dossiers: 1, github: gh.base })
  const { page } = s
  const installe = () => readFileSync(join(s.dossiers[0]!, '.claude', 'skills', 'seo-local', 'SKILL.md'), 'utf8')
  try {
    await demarrer(page)
    await page.getByRole('button', { name: /Créer « Mon premier projet »/ }).click()

    // Importer le skill, puis l'ajouter au projet et tout installer
    await page.getByRole('link', { name: 'Bibliothèque' }).click()
    await page.getByRole('tab', { name: 'Chercher en ligne' }).click()
    await page.getByLabel('Ajouter un dépôt ou un fichier').fill('acme/skills')
    await page.getByRole('button', { name: 'Ajouter', exact: true }).click()
    await expect(page.getByText('Dépôt ajouté.')).toBeVisible()
    await page.getByLabel('Rechercher en ligne').fill('seo-local')
    await page.getByRole('button', { name: 'Chercher' }).click()
    await page.getByRole('listitem').filter({ hasText: 'seo-local' }).getByRole('button', { name: 'Voir et importer' }).click()
    await page.getByRole('dialog', { name: 'Importer un skill' }).getByRole('button', { name: 'Importer', exact: true }).click()
    await expect(page.getByText('Le skill est importé dans votre bibliothèque.')).toBeVisible()
    await page.getByRole('tab', { name: 'Mes skills et le catalogue' }).click()
    await page.getByLabel('Rechercher un skill').fill('référencement local')
    const carte = page.getByRole('listitem').filter({ hasText: 'seo-local' }).filter({ hasText: 'Importé de GitHub' })
    await carte.getByRole('button', { name: 'Ajouter à un projet' }).click()
    await page.getByRole('dialog', { name: 'Ajouter à un projet' }).getByRole('button', { name: /Mon premier projet/ }).click()

    await page.getByRole('link', { name: 'Projets' }).click()
    await page.getByRole('link', { name: /Mon premier projet/ }).click()
    await page.getByRole('tab', { name: 'Déploiements' }).click()
    await page.getByRole('button', { name: 'Choisir un dossier et installer' }).click()
    const installation = page.getByRole('dialog', { name: 'Installer dans Claude Code' })
    await installation.getByRole('button', { name: /^Installer \d+ nouveaux skills$/ }).click()
    await expect(page.getByRole('button', { name: 'Tout est déjà installé' })).toBeVisible()
    expect(installe()).toContain('Vérifier la fiche de l’établissement.')

    // Le dépôt change. Rien n'est remplacé : la vérification le signale seulement.
    depot[CHEMIN] = skillMd('Vérifier la fiche de l’établissement, puis les avis.')
    await page.getByRole('link', { name: 'Bibliothèque' }).click()
    await expect(page.getByText('Jamais vérifiés.')).toBeVisible()
    await page.getByRole('button', { name: 'Vérifier les mises à jour' }).click()
    await page.getByLabel('Rechercher un skill').fill('référencement local')
    await expect(carte.getByText('Mise à jour disponible')).toBeVisible()
    await verifierEcran(page, 'Bibliothèque – mise à jour disponible')
    await auditerAccessibilite(page, 'Bibliothèque – mise à jour disponible')

    // Avant de remplacer : la ligne qui part et celle qui arrive
    await carte.getByRole('button', { name: 'Voir la mise à jour' }).click()
    const dialogue = page.getByRole('dialog', { name: 'Mettre à jour un skill' })
    await expect(dialogue.getByText('- Vérifier la fiche de l’établissement.', { exact: true })).toBeVisible()
    await expect(dialogue.getByText('+ Vérifier la fiche de l’établissement, puis les avis.', { exact: true })).toBeVisible()
    await expect(dialogue.getByText('Vérifié', { exact: true })).toBeVisible()
    await auditerAccessibilite(page, 'Mettre à jour un skill')
    await dialogue.getByRole('button', { name: 'Mettre à jour', exact: true }).click()
    await expect(page.getByText('« seo-local » est mis à jour dans votre bibliothèque.')).toBeVisible()
    await expect(carte.getByText('Mise à jour disponible')).toBeHidden()
    expect(installe()).not.toContain('puis les avis')

    // Le projet ne prétend pas être à jour : la copie installée est l'ancienne
    await page.getByRole('link', { name: 'Projets' }).click()
    await expect(page.getByText('1 à mettre à jour')).toBeVisible()
    await page.getByRole('link', { name: /Mon premier projet/ }).click()
    await page.getByRole('tab', { name: 'Déploiements' }).click()
    await page.getByRole('button', { name: 'Mettre à jour 1 skill installé' }).click()
    await expect(installation.getByRole('heading', { name: 'Nouvelle version à installer' })).toBeVisible()
    await installation.getByRole('button', { name: 'Mettre à jour 1 skill installé' }).click()
    await expect(page.getByRole('button', { name: 'Tout est déjà installé' })).toBeVisible()
    expect(installe()).toContain('puis les avis')

    // Revenir à la version précédente, puis figer
    await page.getByRole('link', { name: 'Bibliothèque' }).click()
    await page.getByLabel('Rechercher un skill').fill('référencement local')
    await carte.getByRole('button', { name: 'Revenir à la version précédente' }).click()
    await page.getByRole('dialog', { name: 'Revenir à la version précédente' }).getByRole('button', { name: 'Revenir à la version précédente' }).click()
    await expect(page.getByText('La version précédente de « seo-local » est remise.')).toBeVisible()
    await expect(carte.getByRole('button', { name: 'Revenir à la version précédente' })).toBeHidden()
    await carte.getByRole('button', { name: 'Figer cette version' }).click()
    await expect(carte.getByText('Version figée')).toBeVisible()
    await expect(carte.getByRole('button', { name: 'Ne plus figer' })).toBeVisible()
  } finally {
    await s.fermer()
    await gh.fermer().catch(() => undefined)
  }
})
