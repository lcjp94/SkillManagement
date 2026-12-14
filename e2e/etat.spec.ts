// L'état des lieux dans l'application compilée, sur un faux dossier personnel : la vraie configuration n'est pas lue.
import { expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { auditerAccessibilite, contenu, demarrer, lancer, verifierEcran } from './aide'

test.setTimeout(180_000)

const SECRET = 'sk-SECRET-A-NE-JAMAIS-MONTRER'

function ecrire(racine: string, rel: string, texte: string): void {
  const chemin = join(racine, ...rel.split('/'))
  mkdirSync(dirname(chemin), { recursive: true })
  writeFileSync(chemin, texte)
}

test('état des lieux : ce qui est installé est montré sans clé, sans jargon et sans rien écrire', async () => {
  const accueil = mkdtempSync(join(tmpdir(), 'sm-e2e-accueil-'))
  ecrire(accueil, '.claude/skills/relecture/SKILL.md', '---\nname: relecture\ndescription: Relire un document\n---\nx')
  ecrire(accueil, '.claude/CLAUDE.md', 'ligne\n'.repeat(250))
  ecrire(accueil, '.claude.json', JSON.stringify({ mcpServers: { carnet: { command: 'node', args: [SECRET], env: { API_KEY: SECRET } } } }))
  ecrire(accueil, '.claude/settings.json', JSON.stringify({ permissions: { deny: ['Read(./.env)'] } }))

  const s = await lancer({ dossiers: 1, accueil })
  const { page } = s
  const dossier = s.dossiers[0]!
  ecrire(dossier, '.mcp.json', '{"mcpServers":{"partage":{"url":"https://service.example.com/mcp"}}}')
  try {
    await demarrer(page)
    await page.getByRole('button', { name: /Créer « Mon premier projet »/ }).click()
    await page.getByRole('link', { name: 'État des lieux' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('État des lieux')

    // Sans dossier : seulement ce qui vaut partout
    await expect(page.getByText('relecture', { exact: true })).toBeVisible()
    // Le nom d'une connexion à problème figure aussi dans les points d'attention : on vise la rubrique
    const connexions = page.getByRole('region', { name: /Connexions à des services/ })
    await expect(connexions.getByText('carnet', { exact: true })).toBeVisible()
    await expect(page.getByText(/clé écrite en clair/)).toBeVisible()
    await expect(page.getByText(/compte 250 lignes/)).toBeVisible()
    await expect(page.getByText('partage', { exact: true })).toHaveCount(0)
    await verifierEcran(page, 'État des lieux')
    await auditerAccessibilite(page, 'État des lieux')

    // Avec un dossier choisi par le sélecteur : ses connexions apparaissent, rien n'y est écrit
    const avant = contenu(dossier)
    await page.getByRole('button', { name: 'Choisir un dossier…' }).click()
    await expect(page.getByText('partage', { exact: true })).toBeVisible()
    await expect(page.getByText('En attente de votre accord')).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: basename(dossier) })).toBeVisible()
    expect(contenu(dossier)).toEqual(avant)

    expect(await page.content()).not.toContain(SECRET)
    await verifierEcran(page, 'État des lieux – dossier')
    await auditerAccessibilite(page, 'État des lieux – dossier')
  } finally {
    await s.fermer()
    rmSync(accueil, { recursive: true, force: true })
  }
})
