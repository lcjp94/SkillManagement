// Ajouter un outil puis le retirer, dans l'application compilée, sur un faux dossier personnel.
import { expect, test } from '@playwright/test'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { auditerAccessibilite, cocher, demarrer, lancer, poserFauxInstallateur, verifierEcran, exe } from './aide'

test.setTimeout(180_000)

test('un outil s’installe avec l’accord de la personne et se retire ; ceux d’avant restent', async () => {
  const accueil = mkdtempSync(join(tmpdir(), 'sm-e2e-outils-'))
  const bin = join(accueil, 'bin')
  poserFauxInstallateur(accueil)
  writeFileSync(join(bin, exe('gh')), 'déjà là avant', { mode: 0o755 })

  const s = await lancer({ accueil })
  const { page } = s
  try {
    await demarrer(page)
    await page.getByRole('button', { name: /Créer « Mon premier projet »/ }).click()
    await page.getByRole('link', { name: 'État des lieux' }).click()
    const rubrique = page.getByRole('region', { name: /^Outils de l’ordinateur/ })
    await expect(rubrique.getByText('GitHub')).toBeVisible()
    await expect(rubrique.getByRole('button', { name: /^Retirer l’outil/ })).toHaveCount(0)

    await rubrique.getByRole('button', { name: 'Ajouter un outil…' }).click()
    const boite = page.getByRole('dialog', { name: 'Ajouter un outil' })
    await expect(boite.getByRole('radio', { name: /GitHub/ })).toBeDisabled()
    await expect(boite.getByRole('radio', { name: /Netlify/ })).toBeDisabled()
    await verifierEcran(page, 'Outils – liste')
    await auditerAccessibilite(page, 'Outils – liste')
    await boite.locator('.case-carte', { hasText: 'Trier et filtrer' }).click()
    await expect(boite.getByRole('button', { name: 'Installer' })).toBeDisabled()
    await verifierEcran(page, 'Outils – accord')
    await auditerAccessibilite(page, 'Outils – accord')
    await cocher(boite.getByRole('checkbox', { name: 'J’accepte sa licence et son installation' }))
    await boite.getByRole('button', { name: 'Installer' }).click()
    await expect(boite.getByText(/Il se lance correctement/)).toBeVisible({ timeout: 30_000 })
    await boite.getByRole('button', { name: 'Terminé' }).click()
    expect(existsSync(join(bin, exe('jq')))).toBe(true)
    await expect(rubrique.getByText('Ajouté par SkillManagement')).toBeVisible()

    await rubrique.getByRole('button', { name: 'Retirer l’outil : jq' }).click()
    const confirmation = page.getByRole('dialog', { name: 'Retirer jq ?' })
    await verifierEcran(page, 'Outils – confirmation')
    await auditerAccessibilite(page, 'Outils – confirmation')
    await confirmation.getByRole('button', { name: 'Désinstaller' }).click()
    await expect(rubrique.getByText('Ajouté par SkillManagement')).toHaveCount(0)
    expect(existsSync(join(bin, exe('jq')))).toBe(false)
    expect(existsSync(join(bin, exe('gh')))).toBe(true)
  } finally {
    await s.fermer()
    rmSync(accueil, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
})
