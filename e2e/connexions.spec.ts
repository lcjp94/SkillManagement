// Ajouter une connexion, voir si elle répond, la retirer : dans l'application compilée, sur un faux dossier personnel.
import { expect, test } from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { auditerAccessibilite, cocher, demarrer, lancer, poserFauxClaude, verifierEcran } from './aide'

test.setTimeout(180_000)

test('une connexion s’ajoute, se vérifie et se retire', async () => {
  const accueil = mkdtempSync(join(tmpdir(), 'sm-e2e-connexions-'))
  poserFauxClaude(accueil)
  const branchees = (): string[] => Object.keys((JSON.parse(readFileSync(join(accueil, '.claude.json'), 'utf8')) as { mcpServers: object }).mcpServers)

  const s = await lancer({ accueil })
  const { page } = s
  try {
    await demarrer(page)
    await page.getByRole('button', { name: /Créer « Mon premier projet »/ }).click()
    await page.getByRole('link', { name: 'État des lieux' }).click()
    const rubrique = page.getByRole('region', { name: /^Connexions à des services/ })

    await rubrique.getByRole('button', { name: 'Ajouter une connexion…' }).click()
    const boite = page.getByRole('dialog', { name: 'Ajouter une connexion' })
    await expect(boite.getByRole('radio', { name: /Microsoft Learn/ })).toBeAttached()
    await verifierEcran(page, 'Connexions – liste')
    await auditerAccessibilite(page, 'Connexions – liste')
    await boite.locator('.case-carte', { hasText: 'Microsoft Learn' }).click()
    await expect(boite.getByRole('button', { name: 'Ajouter' })).toBeDisabled()
    await verifierEcran(page, 'Connexions – accord')
    await auditerAccessibilite(page, 'Connexions – accord')
    await cocher(boite.getByRole('checkbox', { name: 'Je fais confiance à cet éditeur' }))
    await boite.getByRole('button', { name: 'Ajouter' }).click()
    await expect(boite.getByText('La connexion répond.')).toBeVisible({ timeout: 30_000 })
    await boite.getByRole('button', { name: 'Terminé' }).click()
    expect(branchees()).toEqual(['microsoft-learn'])
    await expect(rubrique.getByText('Ajoutée par SkillManagement')).toBeVisible()

    // Un service à compte : la suite est expliquée, et la personne la fait dans Claude Code
    await rubrique.getByRole('button', { name: 'Ajouter une connexion…' }).click()
    await expect(boite.getByRole('radio', { name: /Microsoft Learn/ })).toBeDisabled()
    await boite.locator('.case-carte', { hasText: 'Notion' }).click()
    await cocher(boite.getByRole('checkbox', { name: 'Je fais confiance à cet éditeur' }))
    await boite.getByRole('button', { name: 'Ajouter' }).click()
    await expect(boite.getByText(/Il reste à vous connecter à votre compte/)).toBeVisible({ timeout: 30_000 })
    await verifierEcran(page, 'Connexions – compte à connecter')
    await auditerAccessibilite(page, 'Connexions – compte à connecter')
    await boite.getByRole('button', { name: 'Terminé' }).click()

    await rubrique.getByRole('button', { name: 'Vérifier : notion' }).click()
    await expect(rubrique.getByText('Compte à connecter')).toBeVisible({ timeout: 30_000 })
    await verifierEcran(page, 'État des lieux – connexions')
    await auditerAccessibilite(page, 'État des lieux – connexions')

    await rubrique.getByRole('button', { name: 'Retirer la connexion : notion' }).click()
    await expect(rubrique.getByRole('button', { name: 'Retirer la connexion : notion' })).toHaveCount(0)
    await rubrique.getByRole('button', { name: 'Retirer la connexion : microsoft-learn' }).click()
    await expect(rubrique.getByText('Rien à signaler ici.')).toBeVisible()
    expect(branchees()).toEqual([])
  } finally {
    await s.fermer()
    rmSync(accueil, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
})
