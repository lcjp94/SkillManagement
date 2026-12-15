// Aides des parcours de bout en bout : application compilée, dossier de données jetable, écrans natifs remplacés par des crochets.
import { _electron as electron, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

export interface Session {
  app: ElectronApplication
  page: Page
  donnees: string
  /** Dossiers de projet créés pour le test, dans l'ordre où le sélecteur les rendra. */
  dossiers: string[]
  fermer: () => Promise<void>
}

export async function lancer(
  options: { dossiers?: number; donnees?: string; importFichier?: string; exportFichier?: string; github?: string; analyseApprofondie?: boolean; accueil?: string; langue?: 'fr' | 'en'; dossiersPrets?: string[]; video?: { dir: string; width: number; height: number } } = {}
): Promise<Session> {
  const donnees = options.donnees ?? mkdtempSync(join(tmpdir(), 'sm-e2e-donnees-'))
  const dossiers = options.dossiersPrets ?? Array.from({ length: options.dossiers ?? 2 }, () => mkdtempSync(join(tmpdir(), 'sm-e2e-projet-')))
  const app = await electron.launch({
    args: ['.', `--user-data-dir=${donnees}`],
    // Enregistrement vidéo : seulement pour la démonstration (e2e-demo), jamais pour les parcours de test
    ...(options.video ? { recordVideo: { dir: options.video.dir, size: { width: options.video.width, height: options.video.height } } } : {}),
    env: {
      ...process.env,
      // Crochets de test, lus seulement par l'application non empaquetée
      SKILLMANAGEMENT_TEST_DOSSIERS: dossiers.join('|'),
      ...(options.importFichier ? { SKILLMANAGEMENT_TEST_IMPORT: options.importFichier } : {}),
      ...(options.exportFichier ? { SKILLMANAGEMENT_TEST_EXPORT: options.exportFichier } : {}),
      ...(options.github ? { SKILLMANAGEMENT_TEST_GITHUB: options.github } : {}),
      // La langue est fixée : les parcours ne dépendent pas de celle du poste (français sauf demande contraire)
      SKILLMANAGEMENT_TEST_LANGUE: options.langue ?? 'fr',
      // Faux dossier personnel pour l'état des lieux : la vraie configuration n'est jamais lue
      ...(options.accueil ? { SKILLMANAGEMENT_TEST_ACCUEIL: options.accueil } : {}),
      // Par défaut l'outil d'analyse approfondie est ignoré : les parcours ne dépendent pas de la machine
      ...(options.analyseApprofondie ? {} : { SKILLMANAGEMENT_TEST_SKILLSPECTOR: 'aucun' })
    }
  })
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  return { app, page, donnees, dossiers, fermer: () => app.close() }
}

export const contenu = (dossier: string): string[] => {
  try {
    return readdirSync(dossier)
  } catch {
    return []
  }
}

export const creerDossier = (): string => {
  const d = mkdtempSync(join(tmpdir(), 'sm-e2e-'))
  mkdirSync(d, { recursive: true })
  return d
}

// --- Plateforme : les faux programmes ont l'extension et le dossier du système qui exécute les essais ----------

/** Nom d'un programme sur ce système : « jq » devient « jq.exe » sous Windows. */
export const exe = (nom: string): string => (process.platform === 'win32' ? `${nom}.exe` : nom)

/** Un PATH tel que ce système l'écrit : vrai si l'un des dossiers contient ce programme. */
export const dansLePath = (pathEnv: string | undefined, nom: string): boolean =>
  (pathEnv ?? '').split(delimiter).some((d) => d && existsSync(join(d, exe(nom))))

/** Dossier de données de l'application Claude dans un faux dossier personnel, selon le système. */
export const dossierApplicationClaude = (accueil: string): string =>
  process.platform === 'darwin' ? join(accueil, 'Library', 'Application Support', 'Claude') : join(accueil, 'AppData', 'Local', 'Claude-Data', 'claude_pzs8sxrjxfjjc')

// --- Faux programmes : des copies de Node dans le faux dossier personnel ---------------------------------------
// « winget list … » (ou « brew list … » sous macOS) y exécute le script « list » du dossier courant, « claude mcp … » le script « mcp ».

// Le paquet est désigné par « --id <id> » avec winget, par son dernier argument avec brew ; la commande a son nom en fin d'identifiant
const COMMUN = `
const { copyFileSync, existsSync, unlinkSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const id = process.argv.includes('--id') ? process.argv[process.argv.indexOf('--id') + 1] : process.argv.at(-1)
const commande = join(__dirname, 'bin', id.split('.').at(-1).split('@')[0] + ${JSON.stringify(process.platform === 'win32' ? '.exe' : '')})
`
const SCRIPTS = {
  list:
    process.platform === 'win32'
      ? "if (!existsSync(commande)) process.exit(0x8a150014 | 0); console.log('Outil ' + id + ' 1.8.2')"
      : "if (!existsSync(commande)) process.exit(1); console.log(id + ' 1.8.2')",
  install: 'copyFileSync(process.execPath, commande)',
  uninstall: 'unlinkSync(commande)'
}

const FAUX_MCP = `
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const registre = join(__dirname, '.claude.json')
const lire = () => { try { return JSON.parse(readFileSync(registre, 'utf8')) } catch { return {} } }
const [action, ...reste] = process.argv.slice(2)
const c = lire()
c.mcpServers ??= {}
if (action === 'add-json') c.mcpServers[reste[2]] = JSON.parse(reste[3])
else if (action === 'remove') delete c.mcpServers[reste[0]]
else if (action === 'get') console.log('  Status: ' + (reste[0] === 'notion' ? '! Needs authentication' : '✔ Connected'))
writeFileSync(registre, JSON.stringify(c, null, 2))
`

function poserProgramme(accueil: string, nom: string, scripts: Record<string, string>): void {
  mkdirSync(join(accueil, 'bin'), { recursive: true })
  copyFileSync(process.execPath, join(accueil, 'bin', nom))
  for (const [script, corps] of Object.entries(scripts)) writeFileSync(join(accueil, script), corps)
}

/** Faux installateur du système : « winget » sous Windows, « brew » sous macOS. */
export const poserFauxInstallateur = (accueil: string): void =>
  poserProgramme(accueil, exe(process.platform === 'win32' ? 'winget' : 'brew'), Object.fromEntries(Object.entries(SCRIPTS).map(([nom, corps]) => [nom, COMMUN + corps])))

export const poserFauxClaude = (accueil: string): void => poserProgramme(accueil, exe('claude'), { mcp: FAUX_MCP, plugin: "console.log('[]')" })

const MOTS_INTERDITS = /\b(tokens?|API|CLI|LLM|prompts?|frontmatter|hooks?|MCP|JSON|YAML|SkillSpector)\b|variables? d.environnement|environment variables?/i
const MOTS_D_USAGE = /inutilis|jamais utilis|utilisations?\b|\busage\b|\bcompteur/i

/**
 * Texte de l'interface tel que la personne le voit : sans le contenu replié d'un « Voir le détail » et sans les
 * noms de skills ou de projets (données, pas libellés).
 */
export async function texteInterface(page: Page): Promise<string> {
  return page.evaluate(() => {
    const morceaux: string[] = []
    const marcheur = document.createTreeWalker(document.getElementById('root')!, NodeFilter.SHOW_TEXT)
    for (let n = marcheur.nextNode(); n; n = marcheur.nextNode()) {
      const el = n.parentElement
      if (!el || el.closest('[data-donnee], script, style, [aria-hidden="true"]')) continue
      const replie = el.closest('details:not([open])')
      if (replie && !el.closest('summary')) continue
      // Une fenêtre de dialogue fermée n'est pas affichée
      const dialogue = el.closest('dialog')
      if (dialogue && !dialogue.open) continue
      const texte = (n.textContent ?? '').trim()
      if (texte) morceaux.push(texte)
    }
    return morceaux.join(' ')
  })
}

/**
 * Vérifie les règles de § 13.5 sur l'écran affiché : un seul h1, pas de jargon, rien sur l'usage, champs nommés.
 * Seul le tableau de bord, qui mesure réellement, a le droit d'en parler (décision du 14 décembre 2026).
 */
export async function verifierEcran(page: Page, nom: string, { mesure = false } = {}): Promise<void> {
  const texte = await texteInterface(page)
  expect(texte, `jargon sur « ${nom} »`).not.toMatch(MOTS_INTERDITS)
  expect(texte, `valeur technique affichée sur « ${nom} »`).not.toMatch(/false|undefined|\bnull\b|\bNaN\b|\[object Object\]/)
  if (!mesure) expect(texte, `mention de l'usage sur « ${nom} »`).not.toMatch(MOTS_D_USAGE)
  expect(await page.locator('h1').count(), `un seul h1 sur « ${nom} »`).toBe(1)
  const sansNom = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLInputElement>('input, select, textarea'))
      .filter((c) => c.type !== 'hidden' && !c.closest('dialog:not([open])'))
      .filter((c) => c.labels?.length === 0 && !c.getAttribute('aria-label') && !c.getAttribute('aria-labelledby'))
      .map((c) => c.outerHTML.slice(0, 80))
  )
  expect(sansNom, `champs sans nom sur « ${nom} »`).toEqual([])
}

// Électron ne sait pas ouvrir la page secondaire qu'utilise @axe-core/playwright : on injecte le moteur axe
// (axe-core, installé avec ce paquet) directement dans la page, ce qui donne les mêmes règles.
const sourceAxe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')

interface ResultatAxe {
  violations: { id: string; nodes: { html: string; any: { message: string }[] }[] }[]
}

/** Audit d'accessibilité WCAG 2.1 AA (règles de contraste comprises) dans les deux thèmes. */
export async function auditerAccessibilite(page: Page, nom: string): Promise<void> {
  await page.evaluate(sourceAxe)
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme })
    // Les transitions de couleur (120 ms) doivent être terminées : axe lirait sinon une couleur à mi-chemin
    await page.waitForTimeout(300)
    const r = (await page.evaluate(() =>
      (globalThis as unknown as { axe: { run(c: Document, o: unknown): Promise<unknown> } }).axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
      })
    )) as ResultatAxe
    const resume = r.violations.map((v) => `${v.id} (${v.nodes.length}) : ${v.nodes[0]?.html.slice(0, 140)} → ${v.nodes[0]?.any[0]?.message}`)
    expect(resume, `accessibilité de « ${nom} » en thème ${theme}`).toEqual([])
  }
  await page.emulateMedia({ colorScheme: null })
  await page.waitForTimeout(300)
}

/** Réponses du parcours de démarrage. */
export async function demarrer(
  page: Page,
  choix: { assistants?: string[]; prenom?: string; metier?: string; aisance?: string; objectifs?: string[] } = {}
): Promise<void> {
  const { assistants = ['Claude Code'], prenom = 'Camille', metier = 'Juridique / droit', aisance = 'Débutant', objectifs = ['Travailler le droit'] } = choix
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quels assistants IA utilisez-vous ?')
  for (const a of assistants) await cocher(page.getByRole('checkbox', { name: a, exact: true }))
  await page.getByRole('button', { name: 'Continuer' }).click()
  await page.getByLabel('Prénom').fill(prenom)
  await page.getByRole('button', { name: 'Continuer' }).click()
  await cocher(page.getByRole('radio', { name: new RegExp(metier.replace(/[/]/g, '\\/')) }))
  await page.getByRole('button', { name: 'Continuer' }).click()
  await cocher(page.getByRole('radio', { name: new RegExp(`^${aisance}`) }))
  await page.getByRole('button', { name: 'Continuer' }).click()
  for (const o of objectifs) await cocher(page.getByRole('checkbox', { name: o, exact: true }))
  await page.getByRole('button', { name: 'Continuer' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Voici ce que nous vous proposons')
  await expect(page.getByRole('button', { name: /Créer « Mon premier projet »/ })).toBeEnabled()
}

/** Appel direct d'un canal, pour lire l'état réel sans passer par l'écran (jamais pour agir à la place de la personne). */
export function lire<T>(page: Page, canal: string, entree?: unknown): Promise<T> {
  return page.evaluate(
    ([c, e]) => (window as unknown as { skillmanagement: { invoke(c: string, e?: unknown): Promise<unknown> } }).skillmanagement.invoke(c as string, e),
    [canal, entree] as const
  ) as Promise<T>
}

/**
 * Coche ou décoche une carte comme le ferait la personne : un clic sur la carte (l'étiquette), pas sur la case
 * native qui n'est là que pour le clavier et les lecteurs d'écran.
 */
export async function cocher(champ: Locator, etat = true): Promise<void> {
  if ((await champ.isChecked()) !== etat) await champ.locator('xpath=..').click()
  await expect(champ).toBeChecked({ checked: etat })
}
