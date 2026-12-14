// État des lieux : relève ce qui est sur le disque. Lecture seule : rien n'est écrit, aucun serveur n'est démarré.
// Le seul programme lancé est Claude Code lui-même (« --version » et « plugin list »).
import { readFile, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import type { PluginBrut, Releve } from '../core/inventaire'
import { dossierApplicationClaude, envClaude, trouverClaude, type ClaudeCodeTrouve, type Poste } from './claude-code'
import { trouverExecutable, type Lancer } from './processus'

const TAILLE_MAX_CONFIG = 50_000_000
const TAILLE_MAX_TEXTE = 500_000
const MAX_FICHIERS = 500
export const OUTILS_SUIVIS = ['git', 'gh', 'node', 'npm', 'python', 'uv', 'winget', 'netlify', 'docker', 'skillspector']

/** Lecture sans écriture : les liens sont suivis (on lit ce que Claude Code lit). Absent : null. */
async function texte(chemin: string, max: number): Promise<string | null | 'illisible'> {
  try {
    const infos = await stat(chemin)
    if (!infos.isFile() || infos.size > max) return 'illisible'
    return (await readFile(chemin, 'utf8')).replace(/^﻿/, '')
  } catch (erreur) {
    return (erreur as NodeJS.ErrnoException).code === 'ENOENT' ? null : 'illisible'
  }
}

const entrees = async (dossier: string): Promise<{ nom: string; dossier: boolean }[]> => {
  try {
    const liste = await readdir(dossier, { withFileTypes: true })
    const resultat = []
    for (const e of liste.slice(0, MAX_FICHIERS)) {
      // Un skill est souvent un lien vers un autre dossier : on regarde ce vers quoi il pointe
      const estDossier = e.isSymbolicLink() ? await stat(join(dossier, e.name)).then((s) => s.isDirectory(), () => false) : e.isDirectory()
      resultat.push({ nom: e.name, dossier: estDossier })
    }
    return resultat
  } catch {
    return []
  }
}

const ListeClaude = z.array(
  z.object({ id: z.string(), version: z.string().optional(), scope: z.string(), enabled: z.boolean(), installPath: z.string().optional(), projectPath: z.string().optional() })
)
const FichierInstalles = z.object({
  plugins: z.record(z.string(), z.array(z.object({ scope: z.string(), version: z.string().optional(), installPath: z.string().optional(), projectPath: z.string().optional() })))
})

export interface DemandeReleve {
  poste: Poste
  /** Dossier déjà vérifié, ou null pour ne regarder que ce qui vaut partout. */
  dossier: string | null
  lancer: Lancer
  maintenant: () => Date
  poses: Releve['poses']
  /** Faux : ni version ni extensions, aucun programme n'est lancé (quelques secondes de gagnées). */
  programmes?: boolean
}

export async function relever({ poste, dossier, lancer, maintenant, poses, programmes = true }: DemandeReleve): Promise<Releve> {
  const illisibles: string[] = []

  /** `affiche` : nom montré à la personne, sans son dossier personnel. */
  async function lire(chemin: string, affiche: string, max = TAILLE_MAX_TEXTE): Promise<string | null> {
    const t = await texte(chemin, max)
    if (t !== 'illisible') return t
    illisibles.push(affiche)
    return null
  }
  async function json(chemin: string, affiche: string, max = TAILLE_MAX_CONFIG): Promise<unknown> {
    const t = await lire(chemin, affiche, max)
    if (t === null) return undefined
    try {
      return JSON.parse(t)
    } catch {
      illisibles.push(affiche)
      return undefined
    }
  }

  const skills: Releve['skills'] = []
  async function skillsDe(base: string, portee: 'partout' | 'equipe' | 'compte', affiche: string, profondeur = 0): Promise<void> {
    for (const e of await entrees(base)) {
      if (!e.dossier || skills.length >= MAX_FICHIERS) continue
      // « synced » : skills venus du compte claude.ai, rangés un niveau plus bas sous un identifiant de compte
      if (portee === 'partout' && profondeur === 0 && e.nom === 'synced') {
        for (const compte of await entrees(join(base, e.nom))) if (compte.dossier && !compte.nom.startsWith('.')) await skillsDe(join(base, e.nom, compte.nom), 'compte', affiche, 1)
        continue
      }
      const t = await lire(join(base, e.nom, 'SKILL.md'), `${affiche}/${e.nom}/SKILL.md`)
      if (t !== null) skills.push({ portee, nomDossier: e.nom, texte: t })
    }
  }

  const consignes: Releve['consignes'] = []
  async function consigne(chemin: string, affiche: string, portee: 'partout' | 'equipe' | 'ici'): Promise<void> {
    const t = await lire(chemin, affiche)
    if (t !== null) consignes.push({ chemin: affiche, portee, texte: t })
  }
  async function regles(base: string, affiche: string, portee: 'partout' | 'equipe', profondeur = 0): Promise<void> {
    for (const e of await entrees(base)) {
      if (consignes.length >= MAX_FICHIERS) return
      if (e.dossier && profondeur < 3) await regles(join(base, e.nom), `${affiche}/${e.nom}`, portee, profondeur + 1)
      else if (!e.dossier && e.nom.endsWith('.md')) await consigne(join(base, e.nom), `${affiche}/${e.nom}`, portee)
    }
  }

  const c = poste.dossierClaude
  await skillsDe(join(c, 'skills'), 'partout', '~/.claude/skills')
  await consigne(join(c, 'CLAUDE.md'), '~/.claude/CLAUDE.md', 'partout')
  await regles(join(c, 'rules'), '~/.claude/rules', 'partout')
  const reglages: Releve['reglages'] = { partout: await json(join(c, 'settings.json'), '~/.claude/settings.json') }
  const claudeJson = await json(poste.fichierClaude, '~/.claude.json')

  let mcpEquipe: unknown
  if (dossier !== null) {
    await skillsDe(join(dossier, '.claude', 'skills'), 'equipe', '.claude/skills')
    await consigne(join(dossier, 'CLAUDE.md'), 'CLAUDE.md', 'equipe')
    await consigne(join(dossier, '.claude', 'CLAUDE.md'), '.claude/CLAUDE.md', 'equipe')
    await consigne(join(dossier, 'CLAUDE.local.md'), 'CLAUDE.local.md', 'ici')
    await regles(join(dossier, '.claude', 'rules'), '.claude/rules', 'equipe')
    reglages.equipe = await json(join(dossier, '.claude', 'settings.json'), '.claude/settings.json')
    reglages.ici = await json(join(dossier, '.claude', 'settings.local.json'), '.claude/settings.local.json')
    mcpEquipe = await json(join(dossier, '.mcp.json'), '.mcp.json')
  }

  const claudeCode = programmes ? await trouverClaude(poste, lancer) : []
  const plugins: Releve['plugins'] = programmes ? await relever_plugins(poste, dossier, lancer, claudeCode, reglages, json) : { source: 'partielle', entrees: [] }

  const dossierApp = await dossierApplicationClaude(poste)
  const configuration = dossierApp ? await json(join(dossierApp, 'claude_desktop_config.json'), 'configuration de l’application Claude') : undefined

  const outils = []
  for (const nom of OUTILS_SUIVIS) outils.push({ nom, present: (await trouverExecutable(nom, poste.path, 'win32', ['.exe', '.cmd'])) !== null })

  return {
    luLe: maintenant().toISOString(),
    dossier,
    claudeCode: claudeCode.map(({ origine, version }) => ({ origine, version })),
    reglages,
    claudeJson,
    mcpEquipe,
    skills,
    consignes,
    plugins,
    application: { presente: dossierApp !== null, configuration },
    outils,
    poses,
    illisibles: [...new Set(illisibles)]
  }
}

/** Ce qu'un plugin apporte : nombre de skills et de connexions, lus dans son dossier d'installation. */
async function apports(installPath: string | undefined): Promise<{ skills: number; connexions: number }> {
  if (!installPath) return { skills: 0, connexions: 0 }
  let skills = 0
  for (const e of await entrees(join(installPath, 'skills'))) {
    if (e.dossier && (await stat(join(installPath, 'skills', e.nom, 'SKILL.md')).then(() => true, () => false))) skills++
  }
  const t = await texte(join(installPath, '.mcp.json'), TAILLE_MAX_TEXTE)
  let connexions = 0
  try {
    const m = t && t !== 'illisible' ? (JSON.parse(t) as { mcpServers?: object }) : null
    // Deux formes existent : sous « mcpServers », ou les serveurs directement à la racine
    if (m) connexions = Object.keys(m.mcpServers ?? m).length
  } catch {
    connexions = 0
  }
  return { skills, connexions }
}

/**
 * La liste officielle (« claude plugin list --json ») comprend les plugins du compte claude.ai, absents des
 * fichiers. Sans Claude Code, ou s'il échoue, la liste est relue dans les fichiers et annoncée partielle.
 */
async function relever_plugins(
  poste: Poste,
  dossier: string | null,
  lancer: Lancer,
  claudeCode: ClaudeCodeTrouve[],
  reglages: Releve['reglages'],
  json: (chemin: string, affiche: string) => Promise<unknown>
): Promise<Releve['plugins']> {
  for (const claude of claudeCode) {
    try {
      const r = await lancer(claude.chemin, ['plugin', 'list', '--json'], { timeoutMs: 30_000, cwd: dossier ?? poste.accueil, env: envClaude() })
      if (r.code !== 0) continue
      const liste = ListeClaude.parse(JSON.parse(r.stdout))
      const detaillees: PluginBrut[] = []
      for (const p of liste) detaillees.push({ id: p.id, version: p.version, scope: p.scope, enabled: p.enabled, projectPath: p.projectPath, ...(await apports(p.installPath)) })
      return { source: 'complete', entrees: detaillees }
    } catch {
      // version trop ancienne ou sortie inattendue : on essaie le suivant, puis les fichiers
    }
  }
  const fichier = FichierInstalles.safeParse(await json(join(poste.dossierClaude, 'plugins', 'installed_plugins.json'), '~/.claude/plugins/installed_plugins.json'))
  if (!fichier.success) return { source: 'partielle', entrees: [] }
  const actives = Object.assign({}, ...[reglages.partout, reglages.equipe, reglages.ici].map((r) => (r as { enabledPlugins?: object } | undefined)?.enabledPlugins ?? {})) as Record<string, unknown>
  const resultat: PluginBrut[] = []
  for (const [id, installations] of Object.entries(fichier.data.plugins)) {
    for (const i of installations) resultat.push({ id, version: i.version, scope: i.scope, enabled: actives[id] === true, projectPath: i.projectPath, ...(await apports(i.installPath)) })
  }
  return { source: 'partielle', entrees: resultat }
}
