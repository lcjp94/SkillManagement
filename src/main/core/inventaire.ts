// État des lieux : assemble ce qui a été relevé sur le disque. Aucun accès disque ici.
// Règle de confidentialité : des configurations de connexion, seuls sortent le nom, le genre, le programme ou l'hôte
// et le fait qu'une clé est écrite en clair. Jamais un argument, une variable, un en-tête ou une adresse complète.
import { z } from 'zod'
import type { InventaireVue } from '@shared/contrat'
import { lireSkillMd } from './skillmd'

export type PorteeVue = 'partout' | 'equipe' | 'ici' | 'compte'

export interface PluginBrut {
  id: string
  version?: string
  scope: string
  enabled: boolean
  projectPath?: string
  skills: number
  connexions: number
}

/** Ce qui a été lu, tel quel : tout y est considéré comme non fiable. */
export interface Releve {
  luLe: string
  dossier: string | null
  /** Sous quel nom Claude Code note ce dossier (racine du dépôt Git) ; absent : le dossier lui-même. */
  racineProjet?: string | null
  claudeCode: { origine: 'commande' | 'application'; version: string | null }[]
  reglages: { partout?: unknown; equipe?: unknown; ici?: unknown }
  claudeJson?: unknown
  mcpEquipe?: unknown
  skills: { portee: 'partout' | 'equipe' | 'compte'; nomDossier: string; texte: string }[]
  consignes: { chemin: string; portee: 'partout' | 'equipe' | 'ici'; texte: string }[]
  /** « partielle » : lue dans les fichiers faute de Claude Code ; les plugins du compte claude.ai y manquent. */
  plugins: { source: 'complete' | 'partielle'; entrees: PluginBrut[] }
  application: { presente: boolean; configuration?: unknown }
  outils: { nom: string; present: boolean }[]
  /** Skills que SkillManagement a écrits, par portée. */
  poses: { partout: string[]; equipe: string[] }
  illisibles: string[]
}

export const LIGNES_CONSEILLEES = 200

const Objet = z.record(z.string(), z.unknown()).catch({})
const Textes = z.array(z.string()).catch([])
const objet = (v: unknown): Record<string, unknown> => Objet.parse(v ?? {})
const textes = (v: unknown): string[] => Textes.parse(v ?? [])
const court = (t: string, max = 200): string => t.slice(0, max)

const cheminNormalise = (c: string): string => c.replaceAll('\\', '/').replace(/\/+$/, '').toLocaleLowerCase('fr')

/** L'entrée de ~/.claude.json propre à ce dossier. */
export function entreeProjet(claudeJson: unknown, dossier: string | null): Record<string, unknown> {
  if (dossier === null) return {}
  const projets = objet(objet(claudeJson)['projects'])
  const cle = Object.keys(projets).find((c) => cheminNormalise(c) === cheminNormalise(dossier))
  return cle === undefined ? {} : objet(projets[cle])
}

const NOM_SECRET = /key|token|secret|passw|credential|auth|_cle$/i
const enClair = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '' && !v.includes('${')

export interface ServeurDecrit {
  genre: 'programme' | 'en-ligne'
  cible: string
  cleEnClair: boolean
}

export function decrireServeur(configuration: unknown): ServeurDecrit {
  const c = objet(configuration)
  const secrets = [...Object.entries(objet(c['env'])), ...Object.entries(objet(c['headers']))].some(([nom, v]) => NOM_SECRET.test(nom) && enClair(v))
  if (typeof c['url'] === 'string') {
    let hote = 'adresse illisible'
    let requete = false
    try {
      const u = new URL(c['url'])
      hote = u.hostname
      requete = u.password !== '' || [...u.searchParams.keys()].some((k) => NOM_SECRET.test(k))
    } catch {
      // L'adresse n'est pas montrée : elle pourrait contenir une clé
    }
    return { genre: 'en-ligne', cible: hote, cleEnClair: secrets || requete }
  }
  const args = textes(c['args'])
  // Certains réglages mettent toute la ligne de commande dans « command » : on isole le programme avant d'en
  // prendre le nom, sinon la fin d'une adresse ou d'un argument (une clé) passerait pour le nom du programme
  const ligne = typeof c['command'] === 'string' ? c['command'].trim() : ''
  const executable = /^"([^"]*)"/.exec(ligne)?.[1] ?? /^(.*?\.(?:exe|cmd|bat))(?=\s|$)/i.exec(ligne)?.[1] ?? ligne.split(/\s/)[0]!
  const programme = executable.split(/[\\/]/).at(-1)!.replace(/\.(exe|cmd|bat)$/i, '')
  const reel = programme.toLowerCase() === 'cmd' && args[1] === 'npx' ? 'npx' : programme
  const enArgument = args.some((a, i) => /^--?[\w-]*(api[-_]?key|token|secret|password)/i.test(a) && enClair(a.includes('=') ? a.slice(a.indexOf('=') + 1) : args[i + 1]))
  return { genre: 'programme', cible: court(reel || 'programme inconnu', 60), cleEnClair: secrets || enArgument }
}

interface Reglages {
  sommeils: Record<string, string>
  refus: string[]
  autorisations: number
  sansDemande: boolean
  automatismes: { evenement: string; nombre: number }[]
  barreEtat: boolean
  approuves: string[]
  refusesMcp: string[]
  toutApprouver: boolean
}

export function lireReglages(brut: unknown): Reglages {
  const r = objet(brut)
  const permissions = objet(r['permissions'])
  return {
    sommeils: z.record(z.string(), z.string()).catch({}).parse(r['skillOverrides'] ?? {}),
    refus: textes(permissions['deny']),
    autorisations: textes(permissions['allow']).length,
    sansDemande: permissions['defaultMode'] === 'bypassPermissions',
    automatismes: Object.entries(objet(r['hooks'])).map(([evenement, groupes]) => ({
      evenement: court(evenement, 60),
      nombre: (Array.isArray(groupes) ? groupes : []).reduce((n: number, g) => n + (Array.isArray(objet(g)['hooks']) ? (objet(g)['hooks'] as unknown[]).length : 0), 0)
    })),
    barreEtat: r['statusLine'] !== undefined,
    approuves: textes(r['enabledMcpjsonServers']),
    refusesMcp: textes(r['disabledMcpjsonServers']),
    toutApprouver: r['enableAllProjectMcpServers'] === true
  }
}

const SOMMEIL: Record<string, InventaireVue['skills'][number]['sommeil']> = { 'name-only': 'nom-seul', 'user-invocable-only': 'sur-demande', off: 'eteint' }
const PORTEE_PLUGIN: Record<string, PorteeVue> = { user: 'partout', project: 'equipe', local: 'ici', synced: 'compte' }
const PRECISION: Record<PorteeVue, number> = { compte: 0, partout: 1, equipe: 2, ici: 3 }

export function assembler(r: Releve): InventaireVue {
  const partout = lireReglages(r.reglages.partout)
  const equipe = lireReglages(r.reglages.equipe)
  const ici = lireReglages(r.reglages.ici)
  const couches: [PorteeVue, Reglages][] = [['partout', partout], ['equipe', equipe], ['ici', ici]]
  // Le plus précis l'emporte : « vous seul » puis « partagé » puis « partout »
  const sommeils = { ...partout.sommeils, ...equipe.sommeils, ...ici.sommeils }
  const projet = entreeProjet(r.claudeJson, r.racineProjet ?? r.dossier)

  const personnels = new Set<string>()
  const skills = r.skills.map((s) => {
    const lu = lireSkillMd(s.texte)
    const nom = court(lu.name ?? s.nomDossier, 100)
    if (s.portee === 'partout') personnels.add(nom)
    const regle = SOMMEIL[sommeils[s.nomDossier] ?? sommeils[nom] ?? '']
    const sommeil = regle ?? (lu.surDemande ? 'sur-demande' : 'actif')
    return { nom, description: court(lu.description ?? '', 300), portee: s.portee as PorteeVue, sommeil, sommeilRegle: regle !== undefined, pose: s.portee !== 'compte' && r.poses[s.portee].includes(s.nomDossier), masque: false }
  })
  // À nom égal, le skill de tous les projets l'emporte sur celui du dossier
  for (const s of skills) s.masque = s.portee === 'equipe' && personnels.has(s.nom)

  const parId = new Map<string, InventaireVue['extensions'][number]>()
  for (const p of r.plugins.entrees) {
    const portee = PORTEE_PLUGIN[p.scope] ?? 'partout'
    if ((portee === 'equipe' || portee === 'ici') && (r.dossier === null || p.projectPath === undefined || cheminNormalise(p.projectPath) !== cheminNormalise(r.dossier))) continue
    const [nom = p.id, marche = ''] = p.id.split('@')
    const vue = { nom: court(nom, 100), marche: court(marche, 100), version: court(p.version ?? '', 40), portee, active: p.enabled, skills: p.skills, connexions: p.connexions }
    const deja = parId.get(p.id)
    if (!deja || PRECISION[portee] > PRECISION[deja.portee]) parId.set(p.id, vue)
  }
  const extensions = [...parId.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))

  const desactives = textes(projet['disabledMcpServers'])
  const confiance = projet['hasTrustDialogAccepted'] === true
  // Dans un dossier non approuvé, les approbations écrites par le dépôt lui-même ne comptent pas
  const sources = confiance ? [partout, equipe, ici] : [partout, ici]
  const approuves = new Set([...sources.flatMap((s) => s.approuves), ...textes(projet['enabledMcpjsonServers'])])
  const refuses = new Set([partout, equipe, ici].flatMap((s) => s.refusesMcp).concat(textes(projet['disabledMcpjsonServers'])))
  const toutApprouver = sources.some((s) => s.toutApprouver)

  const connexions: InventaireVue['connexions'] = []
  const ajouter = (serveurs: unknown, portee: 'partout' | 'equipe' | 'ici'): void => {
    for (const [nom, configuration] of Object.entries(objet(serveurs))) {
      const etat = desactives.includes(nom)
        ? 'en-sommeil'
        : portee !== 'equipe'
          ? 'active'
          : refuses.has(nom)
            ? 'refusee'
            : toutApprouver || approuves.has(nom)
              ? 'active'
              : 'a-approuver'
      connexions.push({ nom: court(nom, 100), portee, etat, remplacee: false, ...decrireServeur(configuration) })
    }
  }
  ajouter(objet(r.claudeJson)['mcpServers'], 'partout')
  if (r.dossier !== null) {
    ajouter(objet(r.mcpEquipe)['mcpServers'], 'equipe')
    ajouter(projet['mcpServers'], 'ici')
  }
  // Même nom à plusieurs endroits : seule l'entrée la plus précise est utilisée
  for (const c of connexions) c.remplacee = connexions.some((autre) => autre.nom === c.nom && PRECISION[autre.portee] > PRECISION[c.portee])

  const consignes = r.consignes.map((c) => ({ chemin: c.chemin, portee: c.portee, lignes: c.texte.replace(/\n$/, '').split('\n').length, octets: Buffer.byteLength(c.texte) }))
  const protections = couches.flatMap(([portee, c]) => c.refus.map((regle) => ({ portee, regle: court(regle) })))
  const automatismes = couches.flatMap(([portee, c]) => c.automatismes.filter((a) => a.nombre > 0).map((a) => ({ portee, ...a })))

  const attention: InventaireVue['attention'] = []
  if (couches.some(([, c]) => c.sansDemande)) attention.push({ sujet: 'sans-demande', nom: '' })
  for (const c of connexions) if (c.cleEnClair) attention.push({ sujet: 'cle-en-clair', nom: c.nom })
  for (const s of skills) if (s.masque) attention.push({ sujet: 'skill-masque', nom: s.nom })
  for (const c of consignes) if (c.lignes > LIGNES_CONSEILLEES) attention.push({ sujet: 'consigne-longue', nom: c.chemin, lignes: c.lignes })

  const configuration = objet(r.application.configuration)
  return {
    luLe: r.luLe,
    dossier: r.dossier,
    claudeCode: r.claudeCode,
    skills: skills.sort((a, b) => a.nom.localeCompare(b.nom, 'fr')),
    extensions,
    extensionsPartielles: r.plugins.source === 'partielle',
    connexions,
    consignes,
    protections,
    autorisations: couches.reduce((n, [, c]) => n + c.autorisations, 0),
    automatismes,
    barreEtat: couches.some(([, c]) => c.barreEtat),
    outils: r.outils,
    application: {
      presente: r.application.presente,
      connexions: Object.entries(objet(configuration['mcpServers'])).map(([nom, c]) => ({ nom: court(nom, 100), ...decrireServeur(c) }))
    },
    attention,
    illisibles: r.illisibles
  }
}
