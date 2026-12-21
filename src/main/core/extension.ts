// Analyse d'une extension de Claude Code AVANT toute installation : tous ses fichiers texte, scripts compris, lus au
// commit relevé. Logique pure (aucun disque, aucun réseau) : l'analyseur de texte est fourni par l'appelant.
//
// Principe : ce qui est installé est exactement ce qui a été analysé. L'extension est donc recopiée par l'application
// (jamais téléchargée par Claude Code à une version qui aurait pu bouger), sans les composants refusés.
//   - Un composant est ce que Claude charge à la demande : un skill (son dossier entier), un agent, une commande.
//     Un fichier refusé fait écarter son composant ; le reste de l'extension reste utilisable.
//   - Ce qui s'exécute tout seul (manifeste, crochets, serveurs, dossier bin) n'est jamais écarté en silence :
//     un fichier refusé là fait refuser l'extension entière.
//   - Un fichier illisible (binaire, lien symbolique, trop gros) n'est pas recopié ; il n'est pas non plus lu.
import { z } from 'zod'
import type { ResultatScan } from './scan'

export interface FichierExtension {
  /** Chemin dans le dépôt, avec des « / ». */
  nom: string
  /** Null : trop gros, non lu. */
  octets: Buffer | null
  taille: number
  lien: boolean
}

export interface FichierGarde {
  /** Chemin dans l'extension (sans son dossier d'origine dans le dépôt). */
  nom: string
  octets: Buffer
}

export interface ExtensionAnalysee {
  nom: string
  description: string
  version: string | null
  /** Dossier de l'extension dans le dépôt (« » : la racine). */
  racine: string
  composants: { skills: number; agents: number; commandes: number }
  /** Ce qui a été écarté, et pourquoi : un composant (son dossier) ou un fichier. */
  ecartes: { chemin: string; raison: string }[]
  /** Fichiers gardés mais signalés par l'analyse (« à examiner »). */
  aExaminer: { chemin: string; raisons: string[] }[]
  /** Programmes que l'extension lance d'elle-même : à lire avant d'accepter. */
  lance: { crochets: string[]; serveurs: string[] }
  /** Non null : l'extension entière est refusée, pour cette raison. */
  refus: string | null
  fichiers: number
  /** Ce qui serait recopié ; vide quand l'extension est refusée. */
  gardes: FichierGarde[]
}

/** Pourquoi ce chemin (relatif à l'extension) ne peut pas être créé sur cet ordinateur, ou null. Fourni par l'appelant : il dépend du disque. */
export type NomImpossible = (chemin: string, extension: string) => string | null

export interface PlaceAnalysee {
  extensions: ExtensionAnalysee[]
  /** Entrées de la place que cette analyse ne couvre pas, avec la raison. */
  horsAnalyse: { nom: string; raison: string }[]
}

const NOM_EXTENSION = /^[A-Za-z0-9][\w.-]{0,80}$/
const FICHIER_PLACE = '.claude-plugin/marketplace.json'
const MANIFESTE = '.claude-plugin/plugin.json'
const MAX_LISTE = 60
const MAX_COMMANDES = 20

const EntreeSchema = z.looseObject({ name: z.string(), source: z.union([z.string(), z.looseObject({})]), description: z.string().optional() })
const PlaceSchema = z.looseObject({ plugins: z.array(z.unknown()) })

const sansDepot = (adresse: string): string =>
  adresse
    .replace(/^https:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/\/$/, '')
    .toLowerCase()

/** Un chemin relatif propre, sans « .. » ni segment vide ; « » pour la racine ; null s'il sort du dépôt. */
function racineDe(chemin: string): string | null {
  const segments = chemin.replace(/^\.\//, '').replace(/\/+$/, '').split('/')
  if (segments.length === 1 && (segments[0] === '' || segments[0] === '.')) return ''
  return segments.some((x) => x === '' || x === '.' || x === '..') || chemin.includes('\\') || chemin.startsWith('/') ? null : segments.join('/')
}

/** Où se trouve l'extension dans CE dépôt, ou la raison pour laquelle elle n'est pas couverte. */
export function sourceLocale(source: unknown, depot: string): { racine: string } | { raison: string } {
  if (typeof source === 'string') {
    const racine = source.startsWith('./') || source === '.' ? racineDe(source) : null
    return racine === null ? { raison: 'Son emplacement n’est pas un dossier de ce dépôt.' } : { racine }
  }
  const o = source as Record<string, unknown>
  const adresse = typeof o['url'] === 'string' ? o['url'] : typeof o['repo'] === 'string' ? o['repo'] : null
  const genre = o['type'] ?? o['source']
  if ((genre !== 'git' && genre !== 'github') || adresse === null || sansDepot(adresse) !== depot.toLowerCase()) {
    return { raison: 'Elle vient d’un autre dépôt que Claude Code irait chercher à une version non analysée : elle n’est pas proposée.' }
  }
  const racine = o['path'] === undefined ? '' : typeof o['path'] === 'string' ? racineDe(o['path']) : null
  return racine === null ? { raison: 'Son emplacement n’est pas un dossier de ce dépôt.' } : { racine }
}

const lireJson = (f: FichierGarde | undefined): unknown => {
  if (!f) return undefined
  try {
    return JSON.parse(f.octets.toString('utf8'))
  } catch {
    return undefined
  }
}

const AUTOMATIQUE = /^(\.claude-plugin|hooks|bin|monitors)\//
const AUTOMATIQUE_RACINE = new Set(['.mcp.json', '.lsp.json', 'settings.json'])
const COMPOSANT_FICHIER = /^(\.claude\/)?(agents|commands|output-styles)\/[^/]+$/

const texte = (valeur: unknown, max: number): string => (typeof valeur === 'string' ? valeur.replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** Les commandes que les crochets et les serveurs de l'extension lancent, telles qu'elles sont écrites. */
function programmesLances(gardes: FichierGarde[]): ExtensionAnalysee['lance'] {
  const crochets = new Set<string>()
  const serveurs = new Set<string>()
  const parcourir = (v: unknown, profondeur = 0): void => {
    if (profondeur > 8 || v === null || typeof v !== 'object') return
    for (const [cle, x] of Object.entries(v)) {
      if (cle === 'command' && typeof x === 'string') crochets.add(texte(x, 300))
      else parcourir(x, profondeur + 1)
    }
  }
  const serveursDe = (v: unknown): void => {
    if (v === null || typeof v !== 'object') return
    for (const [nom, s] of Object.entries(v)) {
      const c = s as { command?: unknown; args?: unknown; url?: unknown }
      const ligne = typeof c?.command === 'string' ? [c.command, ...(Array.isArray(c.args) ? c.args.map(String) : [])].join(' ') : typeof c?.url === 'string' ? c.url : ''
      serveurs.add(`${texte(nom, 60)} : ${texte(ligne, 300)}`)
    }
  }
  for (const f of gardes) {
    if (!/\.json$/i.test(f.nom)) continue
    const j = lireJson(f) as Record<string, unknown> | undefined
    if (j === undefined || j === null || typeof j !== 'object') continue
    if (f.nom.startsWith('hooks/') || f.nom === MANIFESTE) parcourir(f.nom === MANIFESTE ? j['hooks'] : j)
    if (f.nom === '.mcp.json') serveursDe(j['mcpServers'] ?? j)
    if (f.nom === MANIFESTE) serveursDe(j['mcpServers'])
  }
  return { crochets: [...crochets].slice(0, MAX_COMMANDES), serveurs: [...serveurs].slice(0, MAX_COMMANDES) }
}

type Verdict = { genre: 'propre' | 'a-examiner' | 'refuse' | 'ecarte'; raisons: string[] }

function verdictDe(f: FichierExtension, scanner: (t: string) => ResultatScan): Verdict {
  if (f.lien) return { genre: 'ecarte', raisons: ['Lien symbolique : non recopié.'] }
  if (f.octets === null) return { genre: 'ecarte', raisons: ['Trop volumineux pour être lu : non recopié.'] }
  if (f.octets.includes(0)) return { genre: 'ecarte', raisons: ['Fichier binaire : il ne peut pas être analysé, il n’est pas recopié.'] }
  const r = scanner(f.octets.toString('utf8'))
  const raisons = [...new Set(r.issues.map((i) => i.message))]
  return { genre: r.status === 'danger' ? 'refuse' : r.status === 'warning' ? 'a-examiner' : 'propre', raisons }
}

/** Analyse une extension de la place : tous ses fichiers, puis ce qui sera recopié et ce qui sera écarté. */
function analyserUne(nom: string, racine: string, entree: z.infer<typeof EntreeSchema>, fichiers: FichierExtension[], scanner: (t: string) => ResultatScan, nomImpossible: NomImpossible): ExtensionAnalysee {
  const prefixe = racine === '' ? '' : `${racine}/`
  const siens = fichiers.filter((f) => f.nom.startsWith(prefixe) && f.nom !== FICHIER_PLACE).map((f) => ({ ...f, rel: f.nom.slice(prefixe.length) }))
  const resultat: ExtensionAnalysee = {
    nom,
    description: '',
    version: null,
    racine,
    composants: { skills: 0, agents: 0, commandes: 0 },
    ecartes: [],
    aExaminer: [],
    lance: { crochets: [], serveurs: [] },
    refus: null,
    fichiers: 0,
    gardes: []
  }
  const manifeste = siens.find((f) => f.rel === MANIFESTE)
  const m = manifeste?.octets ? (lireJson({ nom: '', octets: manifeste.octets }) as Record<string, unknown> | undefined) : undefined
  if (m === undefined || m === null || typeof m !== 'object') return { ...resultat, refus: 'Elle n’a pas de manifeste lisible (.claude-plugin/plugin.json).' }
  if (m['name'] !== nom) return { ...resultat, refus: 'Le nom de son manifeste ne correspond pas à celui de sa place : refusée.' }
  resultat.description = texte(m['description'], 400) || texte(entree.description, 400)
  resultat.version = typeof m['version'] === 'string' ? m['version'].slice(0, 40) : null

  // Les dossiers de skills : tout ce qui est dessous leur appartient
  const dossiersSkill = siens.filter((f) => /(^|\/)skill\.md$/i.test(f.rel) && f.rel.includes('/')).map((f) => f.rel.slice(0, f.rel.lastIndexOf('/')))
  const composantDe = (rel: string): string | null => {
    const dossier = dossiersSkill.filter((d) => rel.startsWith(`${d}/`)).sort((a, b) => b.length - a.length)[0]
    if (dossier !== undefined) return dossier
    return COMPOSANT_FICHIER.test(rel) ? rel : null
  }
  const automatique = (rel: string): boolean => AUTOMATIQUE.test(rel) || AUTOMATIQUE_RACINE.has(rel)

  // Deux fichiers qui ne diffèrent que par la casse seraient le même sous Windows : aucun des deux n'est recopié
  const parCasse = new Map<string, number>()
  for (const f of siens) parCasse.set(f.rel.toLowerCase(), (parCasse.get(f.rel.toLowerCase()) ?? 0) + 1)
  const verdict = (f: (typeof siens)[number]): Verdict => {
    const impossible = nomImpossible(f.rel, nom) ?? (parCasse.get(f.rel.toLowerCase())! > 1 ? 'Un autre fichier ne diffère de celui-ci que par la casse.' : null)
    return impossible === null ? verdictDe(f, scanner) : { genre: 'ecarte', raisons: [`Nom impossible à créer sous Windows : ${impossible}`] }
  }
  const lus = siens.map((f) => ({ f, v: verdict(f), composant: composantDe(f.rel), auto: automatique(f.rel) }))

  const refus = lus.find((x) => x.auto && x.v.genre !== 'propre' && x.v.genre !== 'a-examiner')
  if (refus) return { ...resultat, refus: `Un fichier qui s’exécute de lui-même (${refus.f.rel}) est refusé par l’analyse : ${refus.v.raisons[0] ?? 'contenu non analysable'}. L’extension entière est refusée.` }

  // Un composant est écarté en entier dès qu'un de ses fichiers est refusé
  const composantsRefuses = new Map<string, string>()
  for (const x of lus) if (x.composant !== null && x.v.genre === 'refuse' && !composantsRefuses.has(x.composant)) composantsRefuses.set(x.composant, `${x.f.rel} : ${x.v.raisons[0] ?? 'refusé par l’analyse'}`)
  for (const [c, raison] of composantsRefuses) resultat.ecartes.push({ chemin: `${prefixe}${c}`, raison: `Refusé par l’analyse (${raison}).` })

  const gardes: FichierGarde[] = []
  for (const { f, v, composant } of lus) {
    if (composant !== null && composantsRefuses.has(composant)) continue
    if (v.genre === 'refuse' || v.genre === 'ecarte') {
      // Un composant écarté a déjà son motif ; ici, un fichier seul
      resultat.ecartes.push({ chemin: f.nom, raison: v.genre === 'refuse' ? `Refusé par l’analyse : ${v.raisons[0] ?? 'contenu dangereux'}.` : (v.raisons[0] ?? 'Non recopié.') })
      continue
    }
    gardes.push({ nom: f.rel, octets: f.octets! })
    if (v.genre === 'a-examiner') resultat.aExaminer.push({ chemin: f.nom, raisons: v.raisons })
  }

  const rels = gardes.map((g) => g.nom)
  resultat.composants = {
    skills: new Set(rels.filter((r) => /(^|\/)skill\.md$/i.test(r) && r.includes('/')).map((r) => r.slice(0, r.lastIndexOf('/')))).size,
    agents: rels.filter((r) => /^(\.claude\/)?agents\/[^/]+$/.test(r)).length,
    commandes: rels.filter((r) => /^(\.claude\/)?commands\/[^/]+$/.test(r)).length
  }
  resultat.lance = programmesLances(gardes)
  resultat.fichiers = gardes.length
  resultat.gardes = gardes
  if (resultat.composants.skills + resultat.composants.agents + resultat.composants.commandes === 0) {
    return { ...resultat, gardes: [], fichiers: 0, refus: 'Aucun skill, agent ni commande ne reste après l’analyse : il n’y a rien à installer.' }
  }
  return resultat
}

export const confirmationRequise = (e: ExtensionAnalysee): boolean => e.aExaminer.length > 0 || e.lance.crochets.length > 0 || e.lance.serveurs.length > 0
export const LIMITE_LISTE = MAX_LISTE

/**
 * Analyse toutes les extensions que la place du dépôt propose et que ce dépôt contient. Une entrée qui vient d'ailleurs,
 * ou dont le nom est douteux, est signalée et jamais proposée.
 */
export function analyserPlace(fichiers: FichierExtension[], depot: string, scanner: (t: string) => ResultatScan, nomImpossible: NomImpossible): PlaceAnalysee {
  const place = fichiers.find((f) => f.nom === FICHIER_PLACE)
  let brut: z.infer<typeof PlaceSchema> | null = null
  try {
    brut = place?.octets ? PlaceSchema.parse(JSON.parse(place.octets.toString('utf8'))) : null
  } catch {
    brut = null
  }
  if (brut === null) return { extensions: [], horsAnalyse: [{ nom: depot, raison: 'Le dépôt n’a pas de liste d’extensions lisible (.claude-plugin/marketplace.json).' }] }

  const extensions: ExtensionAnalysee[] = []
  const horsAnalyse: PlaceAnalysee['horsAnalyse'] = []
  const vus = new Set<string>()
  for (const e of brut.plugins) {
    const lu = EntreeSchema.safeParse(e)
    if (!lu.success) {
      horsAnalyse.push({ nom: '?', raison: 'Entrée illisible dans la liste du dépôt.' })
      continue
    }
    const nom = lu.data.name
    if (!NOM_EXTENSION.test(nom) || vus.has(nom)) {
      horsAnalyse.push({ nom: nom.slice(0, 80), raison: 'Son nom n’est pas accepté (caractères inhabituels ou en double).' })
      continue
    }
    vus.add(nom)
    const source = sourceLocale(lu.data.source, depot)
    if ('raison' in source) horsAnalyse.push({ nom, raison: source.raison })
    else extensions.push(analyserUne(nom, source.racine, lu.data, fichiers, scanner, nomImpossible))
  }
  return { extensions, horsAnalyse }
}
