// Le tableau de bord dans l'application compilée, sur de faux journaux : rien avant l'accord, puis des chiffres.
import { expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { auditerAccessibilite, demarrer, lancer, lire, verifierEcran } from './aide'

// Dossier de données de l'application Claude, relatif au faux dossier personnel
const DOSSIER_APP = process.platform === 'darwin' ? 'Library/Application Support/Claude' : 'AppData/Local/Claude-Data/claude_x'

test.setTimeout(180_000)

const SECRET = 'TEXTE-DE-CONVERSATION-A-NE-JAMAIS-MONTRER'

function ecrire(racine: string, rel: string, texte: string): void {
  const chemin = join(racine, ...rel.split('/'))
  mkdirSync(dirname(chemin), { recursive: true })
  writeFileSync(chemin, texte)
}

const echange = (id: string, heures: number, plus: Record<string, unknown> = {}): string =>
  JSON.stringify({
    type: 'assistant',
    sessionId: `session-${id}`,
    requestId: id,
    cwd: '/projets/vitrine',
    timestamp: new Date(Date.now() - heures * 3_600_000).toISOString(),
    message: {
      model: 'claude-essai',
      content: [
        { type: 'text', text: SECRET },
        { type: 'tool_use', id: `outil-${id}`, name: 'Skill', input: { skill: 'relecture' } }
      ],
      usage: { input_tokens: 1000, cache_read_input_tokens: 180_000, cache_creation_input_tokens: 2000, output_tokens: 4200 }
    },
    ...plus
  })

test('tableau de bord : accord demandé, chiffres sans texte de conversation, historique effaçable', async () => {
  const accueil = mkdtempSync(join(tmpdir(), 'sm-e2e-accueil-'))
  ecrire(accueil, '.claude/projects/vitrine/a.jsonl', [echange('a', 2), echange('b', 30), echange('c', 55)].join('\n') + '\n')
  ecrire(accueil, '.claude/skills/oublie/SKILL.md', '---\nname: oublie\n---\nx')
  ecrire(accueil, `${DOSSIER_APP}/claude_desktop_config.json`, '{}')
  ecrire(accueil, `${DOSSIER_APP}/plan-usage-history.json`, JSON.stringify({ version: 2, samples: [{ t: Date.now() - 3_600_000, u: { fh: 42, sd: 17 } }] }))

  const s = await lancer({ accueil })
  const { page } = s
  try {
    await demarrer(page)
    await page.getByRole('button', { name: /Créer « Mon premier projet »/ }).click()
    await page.getByRole('link', { name: 'Tableau de bord' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tableau de bord')

    // Avant l'accord : une explication, aucun chiffre, rien de lu
    await expect(page.getByRole('heading', { name: 'Activer la mesure' })).toBeVisible()
    await expect(page.getByText('claude-essai')).toHaveCount(0)
    expect(await lire(page, 'mesure.lire', { periode: 'mois' })).toEqual({ accord: false })
    await verifierEcran(page, 'Tableau de bord – accord', { mesure: true })
    await auditerAccessibilite(page, 'Tableau de bord – accord')

    await page.getByRole('button', { name: 'J’accepte, lire les journaux' }).click()
    await expect(page.getByRole('heading', { name: 'Jetons', exact: true })).toBeVisible()
    await expect(page.getByText(/3 sessions, 3 échanges/)).toBeVisible()
    await expect(page.getByText('claude-essai')).toBeVisible()
    await expect(page.getByRole('meter', { name: '5 heures' })).toHaveAttribute('aria-valuenow', '42')
    await expect(page.getByText(/Coût : indisponible/)).toBeVisible()
    await expect(page.getByText(/dépassait 150 000 jetons/)).toBeVisible()
    await expect(page.getByRole('region', { name: 'Ce qui dort' }).getByText('oublie')).toBeVisible()
    expect(await page.content()).not.toContain(SECRET)
    await verifierEcran(page, 'Tableau de bord', { mesure: true })
    await auditerAccessibilite(page, 'Tableau de bord')

    // La période se change au clavier et les chiffres suivent
    await page.getByRole('button', { name: 'Aujourd’hui' }).press('Enter')
    await expect(page.getByRole('button', { name: 'Aujourd’hui' })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('heading', { name: 'Jour par jour' })).toHaveCount(0)
    await page.getByRole('button', { name: '30 jours' }).click()
    await expect(page.getByRole('heading', { name: 'Jour par jour' })).toBeVisible()

    // Arrêter demande confirmation, puis revient à l'écran d'accord
    await page.getByRole('button', { name: 'Arrêter la mesure et effacer l’historique' }).click()
    await verifierEcran(page, 'Tableau de bord – confirmation', { mesure: true })
    await page.getByRole('button', { name: 'Arrêter et effacer' }).click()
    await expect(page.getByRole('heading', { name: 'Activer la mesure' })).toBeVisible()
    expect(await lire(page, 'mesure.lire', { periode: 'mois' })).toEqual({ accord: false })
  } finally {
    await s.fermer()
    rmSync(accueil, { recursive: true, force: true })
  }
})
