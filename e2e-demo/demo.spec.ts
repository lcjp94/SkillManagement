// Démonstration filmée de SkillManagement : l'application compilée, pilotée comme le ferait une personne, avec des
// légendes et un curseur visible. Dossier de données et faux poste jetables : rien de réel n'est lu, rien n'est écrit
// hors de dossiers temporaires. Sortie : demo-sortie/*.webm (ou SM_DEMO_SORTIE).
import { expect, test, type Locator, type Page } from '@playwright/test'
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { lancer, poserFauxClaude, poserFauxWinget } from '../e2e/aide'

const LARGEUR = 1080
const HAUTEUR = 720

const pause = (page: Page, ms: number): Promise<void> => page.waitForTimeout(ms)

/** Légende en bas de l'écran et curseur visible : posés dans la page, retirés avec elle (rechargement). */
async function decor(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __decor?: boolean }
    if (w.__decor) return
    w.__decor = true
    const legende = document.createElement('div')
    legende.id = 'demo-legende'
    Object.assign(legende.style, {
      position: 'fixed', left: '50%', bottom: '18px', transform: 'translateX(-50%)', maxWidth: '860px', zIndex: '99999',
      background: 'rgba(17,24,39,0.93)', color: '#fff', padding: '12px 22px', borderRadius: '14px', textAlign: 'center',
      font: '600 19px/1.35 system-ui, "Segoe UI", sans-serif', pointerEvents: 'none', opacity: '0', transition: 'opacity .35s'
    })
    document.body.appendChild(legende)
    const curseur = document.createElement('div')
    Object.assign(curseur.style, {
      position: 'fixed', left: '-40px', top: '-40px', width: '22px', height: '22px', borderRadius: '50%', zIndex: '100000',
      background: 'rgba(0,113,227,0.55)', border: '2px solid #fff', boxShadow: '0 1px 6px rgba(0,0,0,.45)',
      transform: 'translate(-50%,-50%)', pointerEvents: 'none', transition: 'width .12s, height .12s'
    })
    document.body.appendChild(curseur)
    document.addEventListener('mousemove', (e) => {
      curseur.style.left = `${e.clientX}px`
      curseur.style.top = `${e.clientY}px`
    }, true)
    document.addEventListener('mousedown', () => { curseur.style.width = curseur.style.height = '14px' }, true)
    document.addEventListener('mouseup', () => { curseur.style.width = curseur.style.height = '22px' }, true)
  })
}

async function legende(page: Page, texte: string, duree = 0): Promise<void> {
  // Garde de confidentialité : un chemin de dossier personnel (C:\\Users\\nom) ne doit jamais apparaître dans la vidéo
  const fuite = await page.evaluate(() => /\\Users\\[^\\\s]+/i.test(document.body.innerText))
  if (fuite) throw new Error('Un chemin personnel est visible à l’écran : la démonstration est interrompue.')
  await page.evaluate((t) => {
    const el = document.getElementById('demo-legende')!
    if (t) el.textContent = t
    el.style.opacity = t ? '1' : '0'
  }, texte)
  if (duree) await pause(page, duree)
}

/** Déplace le curseur jusqu'à l'élément, comme une main, puis clique. */
async function cliquer(page: Page, cible: Locator, apres = 700): Promise<void> {
  await cible.scrollIntoViewIfNeeded()
  const b = await cible.boundingBox()
  if (b) await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 22 })
  await pause(page, 300)
  await cible.click()
  await pause(page, apres)
}

/** Une carte à cocher se coche en cliquant sur sa carte (l'étiquette), pas sur la case native. */
const cocher = (page: Page, champ: Locator, apres = 600): Promise<void> => cliquer(page, champ.locator('xpath=..'), apres)

async function saisir(page: Page, champ: Locator, texte: string): Promise<void> {
  await cliquer(page, champ, 200)
  await champ.pressSequentially(texte, { delay: 65 })
  await pause(page, 500)
}

async function defiler(page: Page, total: number, pas = 40): Promise<void> {
  await page.mouse.move(LARGEUR / 2, HAUTEUR / 2)
  for (let fait = 0; fait < total; fait += pas) {
    await page.mouse.wheel(0, pas)
    await pause(page, 25)
  }
}

const navigation = (page: Page, nom: string): Locator => page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: nom })

test('démonstration filmée', async () => {
  const sortie = process.env['SM_DEMO_SORTIE'] ?? 'demo-sortie'
  rmSync(sortie, { recursive: true, force: true })
  mkdirSync(sortie, { recursive: true })

  // Faux poste : un gestionnaire de logiciels, Claude Code et un fichier de réglages de l'application Claude
  // Tout vit dans un dossier neutre : aucun chemin de la session de la personne n'apparaît dans la vidéo
  const racine = process.env['SM_DEMO_RACINE'] ?? 'C:\\Demo-SkillManagement'
  rmSync(racine, { recursive: true, force: true })
  const accueil = join(racine, 'poste')
  mkdirSync(accueil, { recursive: true })
  const donnees = join(racine, 'donnees')
  mkdirSync(donnees)
  poserFauxWinget(accueil)
  poserFauxClaude(accueil)
  const config = join(accueil, 'AppData', 'Local', 'Claude-Data', 'claude_pzs8sxrjxfjjc', 'claude_desktop_config.json')
  mkdirSync(join(config, '..'), { recursive: true })
  writeFileSync(config, '{\n  "preferences": {\n    "menuBarEnabled": false\n  }\n}\n')
  mkdirSync(join(accueil, 'bin', 'node_modules', 'npm', 'bin'), { recursive: true })
  copyFileSync(process.execPath, join(accueil, 'bin', 'node.exe'))
  writeFileSync(join(accueil, 'bin', 'node_modules', 'npm', 'bin', 'npm-cli.js'), '')

  // Des dossiers de projet aux noms parlants
  const cabinet = join(racine, 'Cabinet-Martin')
  const visibilite = join(racine, 'Visibilite-du-cabinet')
  mkdirSync(cabinet)
  mkdirSync(visibilite)

  const s = await lancer({ accueil, donnees, langue: 'fr', dossiersPrets: [cabinet, visibilite], video: { dir: sortie, width: LARGEUR, height: HAUTEUR } })
  const { page } = s
  try {
    await page.setViewportSize({ width: LARGEUR, height: HAUTEUR }).catch(() => undefined)
    await decor(page)
    await pause(page, 800)

    // --- 1. Premier lancement : cinq questions, aucun compte, aucune clé
    await legende(page, 'SkillManagement installe et retire, pour Claude et Claude Code, tout ce qui sert à travailler : skills, outils, connexions, consignes.', 4500)
    await legende(page, 'Aucun compte, aucune clé : on commence par vos assistants.', 1500)
    await cocher(page, page.getByRole('checkbox', { name: 'Claude Code', exact: true }))
    await cliquer(page, page.getByRole('button', { name: 'Continuer' }))
    await legende(page, 'Quelques questions pour adapter les conseils à votre métier.', 800)
    await saisir(page, page.getByLabel('Prénom'), 'Camille')
    await cliquer(page, page.getByRole('button', { name: 'Continuer' }))
    await legende(page, 'Votre métier et votre aisance orientent les conseils.', 300)
    await cocher(page, page.getByRole('radio', { name: /Juridique \/ droit/ }))
    await cliquer(page, page.getByRole('button', { name: 'Continuer' }))
    await cocher(page, page.getByRole('radio', { name: /^Débutant/ }))
    await cliquer(page, page.getByRole('button', { name: 'Continuer' }))
    await legende(page, 'Vos objectifs précisent ce qui compte pour vous.', 300)
    await cocher(page, page.getByRole('checkbox', { name: 'Travailler le droit', exact: true }))
    await cocher(page, page.getByRole('checkbox', { name: 'Rédiger des contenus', exact: true }).or(page.getByRole('checkbox', { name: /^Rédaction/ })).first(), 300).catch(() => undefined)
    await cliquer(page, page.getByRole('button', { name: 'Continuer' }), 1200)

    // --- 2. Des skills conseillés, avec la raison, sans IA
    await legende(page, 'Des skills conseillés, avec la raison de chaque choix. Le conseil est calculé sur votre ordinateur, sans IA ni internet.', 5000)
    await defiler(page, 360)
    await pause(page, 1200)
    await legende(page, '« Vérifiée » : chaque skill est analysé avant d’être écrit sur votre disque.', 3500)
    await cliquer(page, page.getByRole('button', { name: /Créer « Mon premier projet »/ }), 1500)

    // --- 3. Un projet, l'aperçu avant d'écrire, puis l'installation vérifiée
    await legende(page, 'Un projet réunit vos besoins et vos skills. « Sélectionné » ne veut pas dire « installé » : rien n’est écrit pour l’instant.', 5500)
    await cliquer(page, page.getByRole('button', { name: 'Choisir un dossier et installer' }), 1200)
    const dialogue = page.getByRole('dialog', { name: 'Installer dans Claude Code' })
    await expect(dialogue).toBeVisible()
    await legende(page, 'L’aperçu montre chaque fichier avant toute écriture, dans le dossier que vous avez choisi.', 4500)
    await cliquer(page, dialogue.getByText('Voir le détail'), 2500)
    await cliquer(page, dialogue.getByRole('button', { name: /^Installer \d+ nouveaux? skills?$/ }), 1500)
    await expect(page.getByText(/Vérifié sur votre disque/)).toBeVisible()
    await legende(page, 'Installé : l’état est relu sur le disque, jamais supposé.', 4000)

    // --- 4. Skills du projet, historique
    await cliquer(page, page.getByRole('tab', { name: 'Skills' }), 1200)
    await legende(page, 'Chaque skill dit pourquoi il est là. Vous pouvez en ajouter, en écarter, en retirer.', 4500)
    await defiler(page, 320)
    await cliquer(page, page.getByRole('tab', { name: 'Historique' }), 1200)
    await legende(page, 'L’historique garde chaque installation : elle peut être annulée, ou retirée skill par skill.', 4500)

    // --- 5. Un second projet : besoins, couverture, arborescence
    await navigation(page, 'Projets').click()
    await legende(page, '', 300)
    await cliquer(page, page.getByRole('link', { name: 'Nouveau projet' }))
    await saisir(page, page.getByLabel('Nom du projet'), 'Visibilité du cabinet')
    await saisir(page, page.getByLabel('Description (facultatif)'), 'Publier chaque semaine et améliorer mon référencement')
    await cliquer(page, page.getByRole('button', { name: 'Continuer' }))
    await legende(page, 'On décrit un besoin, l’application propose les skills qui y répondent.', 1500)
    await cocher(page, page.getByRole('checkbox', { name: /Référencement \(SEO\)/ }))
    await cocher(page, page.getByRole('checkbox', { name: /Publication sur les réseaux sociaux/ }))
    await cliquer(page, page.getByRole('button', { name: 'Continuer' }))
    await cliquer(page, page.getByRole('button', { name: 'Choisir un dossier' }), 1000)
    await cliquer(page, page.getByRole('button', { name: 'Continuer' }), 1200)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Voici notre proposition')
    await legende(page, 'La couverture de chaque besoin est annoncée honnêtement ; une lacune est signalée, jamais cachée.', 5000)
    await defiler(page, 420)
    await pause(page, 1500)
    await cliquer(page, page.getByRole('button', { name: 'Enregistrer', exact: true }), 1500)

    // --- 6. Bibliothèque
    await navigation(page, 'Bibliothèque').click()
    await legende(page, 'La bibliothèque : 102 skills intégrés, avec recherche, et la recherche en ligne dans des dépôts publics.', 4500)
    await saisir(page, page.locator('#recherche'), 'contrat')
    await pause(page, 1800)
    await cliquer(page, page.getByRole('tab', { name: 'Chercher en ligne' }), 1200)
    await legende(page, 'Tout skill trouvé en ligne est analysé avant d’être importé, et refusé s’il est dangereux.', 4500)

    // --- 7. État des lieux : ce qui est installé sur le poste
    await navigation(page, 'État des lieux').click()
    await legende(page, 'L’état des lieux relit ce qui est installé sur votre poste : outils, connexions, extensions, skills. Rien n’est modifié en le consultant.', 5500)
    await defiler(page, 300)
    await cliquer(page, page.getByRole('button', { name: 'Ajouter un outil…' }), 1200)
    const boiteOutil = page.getByRole('dialog', { name: 'Ajouter un outil' })
    await expect(boiteOutil).toBeVisible()
    await legende(page, 'Ajouter un outil ou une connexion demande toujours votre accord, et se retire ensuite en un clic.', 4500)
    await cliquer(page, boiteOutil.locator('.case-carte').first(), 3000)
    await page.keyboard.press('Escape')
    await pause(page, 600)

    // --- 8. Tableau de bord : une mesure réelle, avec accord
    await navigation(page, 'Tableau de bord').click()
    await legende(page, 'La consommation de Claude Code se mesure seulement avec votre accord. Chaque chiffre a sa source, sinon : « indisponible ».', 6000)

    // --- 9. Réglages et langues
    await navigation(page, 'Réglages').click()
    await legende(page, 'Réglages : l’IA est facultative, la clé reste chiffrée sur votre poste, et l’interface existe en français et en anglais.', 5500)
    await defiler(page, 700)
    await cocher(page, page.getByRole('radio', { name: 'English' }), 300)
    // Le choix recharge l'interface dans la nouvelle langue : la légende et le curseur sont à reposer
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings')
    await decor(page)
    await legende(page, 'The whole interface — and the skills’ content — switches to English.', 4000)
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Projects' }).click()
    await pause(page, 1500)

    await legende(page, 'SkillManagement — free, MIT licence, for Windows · gratuit, licence MIT, pour Windows — github.com/lcjp94/SkillManagement', 6000)
    await legende(page, '', 800)
  } finally {
    await s.fermer()
    rmSync(racine, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
})
