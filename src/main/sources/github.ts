// Recherche et import de skills depuis des dépôts GitHub publics. Seuls api.github.com, raw.githubusercontent.com
// et (pour l'archive d'un commit) codeload.github.com sont contactés ; aucune adresse saisie par la personne n'est suivie telle quelle (un dépôt « propriétaire/nom » ou une
// adresse GitHub reconnue, convertie en dépôt et chemin validés).
import { lireZip, ZipError, type FichierZip } from '../core/archive-zip'
import { lireSkillMd, type SkillLu } from '../core/skillmd'
import { ReseauError, requeteBornee, requeteOctets, type Fetch } from '../ai/http'

export interface SourceDefaut {
  repo: string
  libelle: string
  /** Licence déclarée par le dépôt lui-même (API GitHub) ; `null` : le dépôt n'en déclare aucune. */
  licence: string | null
  /** Jour où cette licence a été relevée, au format AAAA-MM-JJ : elle peut avoir changé depuis. */
  verifieLe: string
}

// Aucun de ces dépôts n'est redistribué avec l'application : leurs skills ne sont téléchargés que sur demande de la
// personne, qui voit la licence déclarée (relue à ce moment-là) avant d'importer. La licence notée ici ne sert qu'à
// l'information de la liste. Anthropic, Composio et awesome-copilot viennent de la première version ; les deux autres
// ont été ajoutés le 15 décembre 2026 après vérification (dépôt existant, skills présents, licence relevée).
export const SOURCES_PAR_DEFAUT: SourceDefaut[] = [
  { repo: 'anthropics/skills', libelle: 'Anthropic (officiel)', licence: null, verifieLe: '2026-12-15' },
  { repo: 'ComposioHQ/awesome-claude-skills', libelle: 'Composio : awesome-claude-skills', licence: null, verifieLe: '2026-12-15' },
  { repo: 'github/awesome-copilot', libelle: 'GitHub : awesome-copilot', licence: 'MIT', verifieLe: '2026-12-15' },
  { repo: 'obra/superpowers', libelle: 'obra : superpowers', licence: 'MIT', verifieLe: '2026-12-15' },
  { repo: 'mattpocock/skills', libelle: 'mattpocock : skills', licence: 'MIT', verifieLe: '2026-12-15' }
]

export interface ReferenceSkill {
  repo: string
  path: string
  /** Branche, étiquette ou empreinte de commit visée par l'adresse collée ; absent : la version courante du dépôt. */
  ref?: string
}

/** Une branche, une étiquette ou une empreinte de commit, sans « / » (donc sans ambiguïté avec le chemin). */
export const REF_GIT = /^[A-Za-z0-9._-]{1,100}$/

export interface SkillDistant extends ReferenceSkill {
  name: string
  description: string
  url: string
}

export interface ConfigSources {
  apiBase: string
  rawBase: string
  /** Où GitHub range les archives de commit : l'API y redirige. */
  archiveBase?: string
  fetchImpl?: Fetch
  maintenant?: () => number
}

export const CONFIG_PAR_DEFAUT: ConfigSources = { apiBase: 'https://api.github.com', rawBase: 'https://raw.githubusercontent.com' }

const ARCHIVE_PAR_DEFAUT = 'https://codeload.github.com'
/** Une archive de commit entière (compressée), et ce que l'on accepte d'en décompresser. */
const ARCHIVE_MAX = 80_000_000
const LIMITES_ARCHIVE = { entrees: 20_000, totalOctets: 250_000_000, fichierOctets: 2_000_000 }

const REPO = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/
const CHEMIN = /^[A-Za-z0-9_. @()+,=~-]+(?:\/[A-Za-z0-9_. @()+,=~-]+)*$/
const TAILLE_FICHIER_MAX = 200_000
const DUREE_CACHE_MS = 60 * 60_000
// Plus grand dépôt connu : 864 skills. La liste de GitHub est de toute façon bornée, et la réponse l'annonce (« tronqué »).
const LIMITE_DEPOT = 5000

export const estDepotValide = (repo: string): boolean => REPO.test(repo) && !repo.split('/').some((p) => p === '.' || p === '..')

export function estCheminValide(chemin: string): boolean {
  return chemin.length <= 300 && CHEMIN.test(chemin) && !chemin.split('/').some((p) => p === '.' || p === '..') && /\.md$/i.test(chemin)
}

/**
 * Reconnaît une adresse GitHub (page d'un fichier ou fichier brut) et la convertit en dépôt, chemin et version validés.
 * La version de l'adresse est gardée : un lien vers un commit précis importe ce commit, pas la version courante.
 */
export function lireAdresseGithub(adresse: string): ReferenceSkill | null {
  const m = adresse.trim().match(/^https:\/\/(?:github\.com\/([^/]+\/[^/]+)\/(?:blob|tree)\/([^/]+)\/(.+)|raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/([^/]+)\/(.+))$/)
  if (!m) return null
  const repo = (m[1] ?? m[4])!
  const version = (m[2] ?? m[5])!
  let chemin: string
  try {
    chemin = decodeURIComponent((m[3] ?? m[6])!.split(/[?#]/)[0]!).replace(/\/$/, '')
  } catch {
    return null
  }
  if (!/\.md$/i.test(chemin)) chemin = `${chemin}/SKILL.md`
  if (!estDepotValide(repo) || !estCheminValide(chemin) || !REF_GIT.test(version)) return null
  return version === 'HEAD' ? { repo, path: chemin } : { repo, path: chemin, ref: version }
}

const dossierDe = (chemin: string): string => {
  const parts = chemin.split('/')
  return parts.length > 1 ? parts[parts.length - 2]! : chemin.replace(/\.md$/i, '')
}

export class Sources {
  private readonly cache = new Map<string, { a: number; valeur: unknown }>()
  private readonly origines: Set<string>

  constructor(private readonly config: ConfigSources = CONFIG_PAR_DEFAUT) {
    this.origines = new Set([new URL(config.apiBase).origin, new URL(config.rawBase).origin, new URL(config.archiveBase ?? ARCHIVE_PAR_DEFAUT).origin])
  }

  private maintenant(): number {
    return (this.config.maintenant ?? Date.now)()
  }

  private enCache<T>(cle: string): T | undefined {
    const c = this.cache.get(cle)
    return c && this.maintenant() - c.a < DUREE_CACHE_MS ? (c.valeur as T) : undefined
  }

  private async demander(adresse: string, accept: string, tailleMax: number): Promise<{ statut: number; corps: string }> {
    const r = await requeteBornee(
      adresse,
      { headers: { Accept: accept, 'User-Agent': 'SkillManagement' } },
      {
        delaiMs: 15_000,
        tailleMax,
        fetchImpl: this.config.fetchImpl,
        // Seules les deux adresses de GitHub sont contactées, redirections comprises
        controler: async (u) => {
          if (!this.origines.has(u.origin)) throw new ReseauError('Adresse non autorisée.')
        }
      }
    )
    if (r.statut === 403 || r.statut === 429) throw new ReseauError('GitHub limite le nombre de demandes sans compte. Réessayez dans une heure.')
    return { statut: r.statut, corps: r.corps }
  }

  private async api<T>(chemin: string, introuvable: string): Promise<T> {
    const { statut, corps } = await this.demander(`${this.config.apiBase}${chemin}`, 'application/vnd.github+json', 5_000_000)
    if (statut === 404) throw new ReseauError(introuvable, 404)
    if (statut !== 200) throw new ReseauError('GitHub a répondu de façon inattendue. Réessayez plus tard.', statut)
    try {
      return JSON.parse(corps) as T
    } catch {
      throw new ReseauError('GitHub a répondu de façon inattendue. Réessayez plus tard.')
    }
  }

  /** Chemins des SKILL.md d'un dépôt, à la version courante ou à un commit précis (un seul appel, gardé une heure). */
  async lister(repo: string, ref?: string): Promise<{ chemins: string[]; tronque: boolean }> {
    if (!estDepotValide(repo) || (ref !== undefined && !REF_GIT.test(ref))) throw new ReseauError('Ce nom de dépôt n’est pas valide : écrivez « propriétaire/nom ».')
    const cle = `arbre:${repo}:${ref ?? 'HEAD'}`
    const deja = this.enCache<{ chemins: string[]; tronque: boolean }>(cle)
    if (deja) return deja
    const arbre = await this.lireArbre(repo, ref)
    const chemins = arbre.fichiers.map((f) => f.path).slice(0, LIMITE_DEPOT)
    const valeur = { chemins, tronque: arbre.tronque || arbre.fichiers.length > LIMITE_DEPOT }
    this.cache.set(cle, { a: this.maintenant(), valeur })
    return valeur
  }

  /** Les SKILL.md du dépôt (version courante, ou commit donné), chacun avec son empreinte Git. */
  private async lireArbre(repo: string, ref = 'HEAD'): Promise<{ fichiers: { path: string; sha: string | undefined }[]; tronque: boolean }> {
    const arbre = await this.api<{ tree?: { path?: string; type?: string; sha?: string }[]; truncated?: boolean }>(
      `/repos/${repo}/git/trees/${ref}?recursive=1`,
      'Dépôt introuvable. Vérifiez le nom, ou le dépôt est privé.'
    )
    const fichiers = (arbre.tree ?? [])
      .filter((n) => n.type === 'blob' && typeof n.path === 'string' && /(^|\/)skill\.md$/i.test(n.path) && estCheminValide(n.path))
      .map((n) => ({ path: n.path!, sha: typeof n.sha === 'string' && /^[0-9a-f]{40}$/.test(n.sha) ? n.sha : undefined }))
    return { fichiers, tronque: Boolean(arbre.truncated) }
  }

  /**
   * Empreinte Git actuelle de chaque SKILL.md du dépôt, lue à neuf (jamais depuis la mémoire) : un seul appel suffit à
   * savoir lesquels ont changé. `tronque` : GitHub n'a pas rendu toute la liste, un fichier absent n'est donc pas forcément supprimé.
   */
  async empreintes(repo: string): Promise<{ parChemin: Map<string, string>; tronque: boolean }> {
    if (!estDepotValide(repo)) throw new ReseauError('Ce nom de dépôt n’est pas valide : écrivez « propriétaire/nom ».')
    const arbre = await this.lireArbre(repo)
    const parChemin = new Map<string, string>()
    for (const f of arbre.fichiers) if (f.sha) parChemin.set(f.path, f.sha)
    return { parChemin, tronque: arbre.tronque }
  }

  /**
   * Tous les fichiers d'un commit précis, en une seule demande (l'archive que GitHub fabrique). Seule une empreinte de
   * commit complète est acceptée : une branche bougerait entre l'analyse et l'installation.
   */
  async archive(repo: string, commit: string): Promise<FichierZip[]> {
    if (!estDepotValide(repo) || !/^[0-9a-f]{40}$/.test(commit)) throw new ReseauError('Ce nom de dépôt n’est pas valide : écrivez « propriétaire/nom ».')
    const r = await requeteOctets(
      `${this.config.apiBase}/repos/${repo}/zipball/${commit}`,
      { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'SkillManagement' } },
      {
        delaiMs: 120_000,
        tailleMax: ARCHIVE_MAX,
        fetchImpl: this.config.fetchImpl,
        controler: async (u) => {
          if (!this.origines.has(u.origin)) throw new ReseauError('Adresse non autorisée.')
        }
      }
    )
    if (r.statut === 403 || r.statut === 429) throw new ReseauError('GitHub limite le nombre de demandes sans compte. Réessayez dans une heure.')
    if (r.statut === 404) throw new ReseauError('Dépôt ou version introuvable. Vérifiez le nom, ou le dépôt est privé.', 404)
    if (r.statut !== 200) throw new ReseauError('GitHub a répondu de façon inattendue. Réessayez plus tard.', r.statut)
    try {
      return await lireZip(r.octets, LIMITES_ARCHIVE)
    } catch (e) {
      throw e instanceof ZipError ? new ReseauError(e.message) : e
    }
  }

  /** Texte d'un fichier du dépôt, limité à 200 Ko. */
  async lireFichier(ref: ReferenceSkill): Promise<string> {
    if (!estDepotValide(ref.repo) || !estCheminValide(ref.path) || (ref.ref !== undefined && !REF_GIT.test(ref.ref))) throw new ReseauError('Ce fichier n’est pas accepté.')
    const chemin = ref.path.split('/').map(encodeURIComponent).join('/')
    const { statut, corps } = await this.demander(`${this.config.rawBase}/${ref.repo}/${ref.ref ?? 'HEAD'}/${chemin}`, 'text/plain', TAILLE_FICHIER_MAX)
    if (statut === 404) throw new ReseauError('Ce fichier est introuvable dans le dépôt.', 404)
    if (statut !== 200) throw new ReseauError('GitHub a répondu de façon inattendue. Réessayez plus tard.', statut)
    return corps
  }

  /**
   * Version exacte (empreinte de commit) d'une branche, d'une étiquette ou de la version courante du dépôt.
   * Rend null si GitHub ne la donne pas : l'appelant continue sans (« version inconnue »).
   */
  async commit(repo: string, ref?: string): Promise<string | null> {
    if (!estDepotValide(repo) || (ref !== undefined && !REF_GIT.test(ref))) return null
    const { statut, corps } = await this.demander(`${this.config.apiBase}/repos/${repo}/commits/${ref ?? 'HEAD'}`, 'application/vnd.github.sha', 5_000)
    const sha = corps.trim()
    return statut === 200 && /^[0-9a-f]{40}$/.test(sha) ? sha : null
  }

  /** Licence déclarée par le dépôt, ou null s'il n'en déclare pas. */
  async licence(repo: string): Promise<string | null> {
    if (!estDepotValide(repo)) return null
    const cle = `licence:${repo}`
    const deja = this.enCache<string | null>(cle)
    if (deja !== undefined) return deja
    let valeur: string | null = null
    try {
      const r = await this.api<{ license?: { spdx_id?: string; name?: string } }>(`/repos/${repo}/license`, 'Aucune licence déclarée.')
      const spdx = r.license?.spdx_id
      valeur = spdx && spdx !== 'NOASSERTION' ? spdx : (r.license?.name ?? null)
    } catch (e) {
      if (!(e instanceof ReseauError) || e.statut !== 404) throw e
    }
    this.cache.set(cle, { a: this.maintenant(), valeur })
    return valeur
  }

  async decrire(ref: ReferenceSkill): Promise<SkillDistant> {
    const cle = `meta:${ref.repo}:${ref.ref ?? 'HEAD'}:${ref.path}`
    const deja = this.enCache<SkillDistant>(cle)
    if (deja) return deja
    let lu: SkillLu = { name: null, description: null, corps: '' }
    try {
      lu = lireSkillMd(await this.lireFichier(ref))
    } catch {
      // description indisponible : on garde le nom du dossier
    }
    const valeur: SkillDistant = {
      ...ref,
      name: lu.name ?? dossierDe(ref.path),
      description: (lu.description ?? lu.corps.replace(/[#>*`]/g, '').trim()).slice(0, 240),
      url: `https://github.com/${ref.repo}/blob/${ref.ref ?? 'HEAD'}/${ref.path}`
    }
    this.cache.set(cle, { a: this.maintenant(), valeur })
    return valeur
  }

  /** Recherche par mots dans les chemins des dépôts choisis, puis décrit les meilleurs résultats. */
  async rechercher(
    repos: string[],
    requete: string,
    limite = 24
  ): Promise<{ resultats: SkillDistant[]; total: number; erreurs: { repo: string; message: string }[]; incomplets: string[] }> {
    const erreurs: { repo: string; message: string }[] = []
    const incomplets: string[] = []
    const tous: ReferenceSkill[] = []
    await Promise.all(
      repos.map(async (repo) => {
        try {
          const liste = await this.lister(repo)
          if (liste.tronque) incomplets.push(repo)
          for (const path of liste.chemins) tous.push({ repo, path })
        } catch (e) {
          erreurs.push({ repo, message: e instanceof Error ? e.message : 'Dépôt inaccessible.' })
        }
      })
    )
    // Les chemins sont comparés avec des espaces à la place de « - », « _ » et « / » : les mots saisis aussi (« seo-local »)
    const mots = requete.toLowerCase().replace(/[-_/]/g, ' ').split(/\s+/).filter(Boolean)
    const note = (r: ReferenceSkill): number => {
      const texte = r.path.toLowerCase().replace(/[-_/]/g, ' ')
      return mots.reduce((s, m) => s + (texte.includes(m) ? (dossierDe(r.path).toLowerCase().includes(m) ? 3 : 1) : 0), 0)
    }
    const retenus = mots.length > 0 ? tous.map((r) => ({ r, n: note(r) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map((x) => x.r) : tous
    const resultats = await Promise.all(retenus.slice(0, limite).map((r) => this.decrire(r)))
    return { resultats, total: retenus.length, erreurs: erreurs.sort((a, b) => a.repo.localeCompare(b.repo)), incomplets: incomplets.sort() }
  }
}
