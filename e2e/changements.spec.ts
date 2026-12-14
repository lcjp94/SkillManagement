// Mettre en sommeil, réveiller, tout défaire : dans l'application compilée, sur un faux dossier personnel.
import { expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { auditerAccessibilite, cocher, contenu, demarrer, lancer, verifierEcran } from './aide'

test.setTimeout(180_000)

function ecrire(racine: string, rel: string, texte: string): void {
  const chemin = join(racine, ...rel.split('/'))
  mkdirSync(dirname(chemin), { recursive: true })
  writeFileSync(chemin, texte)
}
const lire = (racine: string, rel: string): string | null => {
  try {
    return readFileSync(join(racine, ...rel.split('/')), 'utf8')
  } catch {
    return null
  }
}

test('sommeil, réveil, tout défaire, puis installation pour tous les projets : retour à l’identique', async () => {
  const accueil = mkdtempSync(join(tmpdir(), 'sm-e2e-accueil-'))
  const origine = '{\n  "permissions": {\n    "deny": []\n  }\n}\n'
  ecrire(accueil, '.claude/settings.json', origine)
  ecrire(accueil, '.claude/skills/relecture/SKILL.md', '---\nname: relecture\ndescription: Relire un document\n---\nx')
  ecrire(accueil, '.claude/skills/veille/SKILL.md', '---\nname: veille\ndescription: Suivre un sujet\n---\nx')

  const s = await lancer({ dossiers: 1, accueil })
  const { page } = s
  const dossier = s.dossiers[0]!
  try {
    await demarrer(page)
    await page.getByRole('button', { name: /Créer « Mon premier projet »/ }).click()
    await page.getByRole('link', { name: 'État des lieux' }).click()
    const journal = page.getByRole('region', { name: 'Ce que SkillManagement a changé' })
    await expect(page.getByText('relecture', { exact: true })).toBeVisible()
    await expect(journal).toHaveCount(0)

    // Sans dossier examiné : aucune question, le sommeil vaut pour tous les projets
    await page.getByRole('button', { name: 'Mettre en sommeil : relecture' }).click()
    await expect(journal.getByText('Skill mis en sommeil')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Réveiller : relecture' })).toBeVisible()
    expect(JSON.parse(lire(accueil, '.claude/settings.json')!)).toMatchObject({ skillOverrides: { relecture: 'user-invocable-only' } })

    await page.getByRole('button', { name: 'Réveiller : relecture' }).click()
    await expect(page.getByRole('button', { name: 'Mettre en sommeil : relecture' })).toBeVisible()
    expect(lire(accueil, '.claude/settings.json')).toBe(origine)

    // Avec un dossier : la question « où ? » est posée
    await page.getByRole('button', { name: 'Choisir un dossier…' }).click()
    await page.getByRole('button', { name: 'Mettre en sommeil : veille' }).click()
    const question = page.getByRole('dialog', { name: 'Mettre en sommeil' })
    await expect(question.getByRole('radio', { name: /Dans ce dossier seulement/ })).toBeChecked()
    await verifierEcran(page, 'État des lieux – où')
    await auditerAccessibilite(page, 'État des lieux – où')
    await question.getByRole('button', { name: 'Mettre en sommeil' }).click()
    await expect(journal.getByText('Ce dossier, pour vous seul')).toBeVisible()
    expect(JSON.parse(lire(dossier, '.claude/settings.local.json')!)).toEqual({ skillOverrides: { veille: 'user-invocable-only' } })
    expect(lire(accueil, '.claude/settings.json')).toBe(origine)

    await page.getByRole('button', { name: 'Mettre en sommeil : relecture' }).click()
    await cocher(question.getByRole('radio', { name: 'Dans tous vos projets' }))
    await question.getByRole('button', { name: 'Mettre en sommeil' }).click()
    await expect(journal.getByRole('button', { name: /^Défaire/ })).toHaveCount(2)
    await verifierEcran(page, 'État des lieux – changements')
    await auditerAccessibilite(page, 'État des lieux – changements')

    // Tout défaire, après confirmation : les fichiers créés disparaissent, les autres reviennent à l'identique
    await journal.getByRole('button', { name: 'Tout défaire…' }).click()
    await page.getByRole('dialog', { name: 'Tout défaire ?' }).getByRole('button', { name: 'Tout défaire', exact: true }).click()
    await expect(journal.getByText('Tout a été défait.')).toBeVisible()
    expect(lire(accueil, '.claude/settings.json')).toBe(origine)
    expect(lire(dossier, '.claude/settings.local.json')).toBeNull()

    // « Pour tous vos projets » : les skills vont dans le dossier personnel, puis en repartent
    const installes = (): string[] => readdirSync(join(accueil, '.claude', 'skills')).sort()
    await page.getByRole('link', { name: 'Projets', exact: true }).click()
    await page.getByRole('link', { name: 'Mon premier projet' }).click()
    await page.getByRole('tab', { name: 'Déploiements' }).click()
    await page.getByLabel('Où installer les skills ?').selectOption({ label: 'Pour tous vos projets' })
    await expect(page.getByRole('button', { name: 'Changer de dossier' })).toHaveCount(0)
    await verifierEcran(page, 'Fiche projet – pour tous vos projets')
    await auditerAccessibilite(page, 'Fiche projet – pour tous vos projets')
    await page.getByRole('button', { name: /^Installer \d+ nouveaux skills$/ }).click()
    const apercu = page.getByRole('dialog', { name: 'Installer dans Claude Code' })
    await expect(apercu.getByText(/Pour tous vos projets\./)).toBeVisible()
    await apercu.getByRole('button', { name: /^Installer \d+ nouveaux skills$/ }).click()
    await expect(page.getByText(/Vérifié sur votre disque/)).toBeVisible()
    expect(installes().length).toBeGreaterThan(2)

    await page.getByRole('button', { name: 'Désinstaller…' }).click()
    const retrait = page.getByRole('dialog', { name: 'Désinstaller de Claude Code' })
    await retrait.getByRole('button', { name: /^Désinstaller \d+ skills$/ }).click()
    await retrait.getByRole('button', { name: 'Terminé' }).click()
    expect(installes()).toEqual(['relecture', 'veille'])
    expect(contenu(dossier).filter((c) => c.includes('SKILL.md'))).toEqual([])
  } finally {
    await s.fermer()
    rmSync(accueil, { recursive: true, force: true })
  }
})
