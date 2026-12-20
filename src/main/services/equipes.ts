// Équipes : la liste des lots d'éléments vérifiés, avec ce qui est déjà présent sur l'ordinateur, et l'import des skills
// de leurs collections. La liste ne modifie rien ; seul l'import écrit, et seulement dans la bibliothèque de l'application.
// L'état des éléments est relu à chaque demande, jamais mémorisé.
import type { Entree, MembreVue, SkillEquipeVue, SkillsEquipeVue, Sortie } from '@shared/contrat'
import type { Changement } from '@shared/schemas/changements'
import { getEquipes, type MembreEquipe } from '@shared/schemas/equipes'
import { actif } from '../fs/journal'
import { posteAJour } from '../fs/claude-code'
import { releverLogiciel } from '../fs/logiciels'
import { trouverCommande } from '../fs/outils'
import { preanalyser } from './analyse'
import { cleDefinie } from './connexions'
import { ErreurUtilisateur, type Services } from './contexte'
import { importer, lireCandidat } from './enligne'
import { releverDossier } from './inventaire'

type Etat = MembreVue['etat']

/** Ce que l'on sait relever avec les mêmes lectures que l'état des lieux : une extension, un programme. */
async function relever(s: Services, membres: MembreEquipe[]): Promise<(m: MembreEquipe) => Etat> {
  const besoinPlugins = membres.some((m) => m.voie === 'plugin')
  const plugins = besoinPlugins ? (await releverDossier(s, 'aucun')).plugins.entrees : []
  const poste = await posteAJour(s.poste, s.lancer)
  const commandes = new Map<string, boolean>()
  for (const c of new Set(membres.flatMap((m) => (m.commande ? [m.commande] : [])))) commandes.set(c, (await trouverCommande(poste, s.lancer, c)) !== null)
  return (m) => {
    if (m.voie === 'plugin' && m.place) {
      // Une extension posée dans un dossier par cette application n'est pas dans la liste de « partout »
      const parNous = s.changements.get().changements.some((c) => actif(c) && c.nature === 'extension-installee' && c.nom.endsWith(`@${m.place}`))
      return parNous || plugins.some((p) => p.id.endsWith(`@${m.place}`)) ? 'present' : 'absent'
    }
    if (m.commande) return commandes.get(m.commande) ? 'present' : 'absent'
    return 'non-releve'
  }
}

/** Les outils, connexions, extensions et places d'extensions posés pour cette équipe et encore en place d'après le journal. */
const NATURES_DE_L_EQUIPE: Changement['nature'][] = ['outil', 'connexion', 'extension-installee', 'place-extensions']
export const entreesDe = (s: Services, equipe: string): Changement[] => s.changements.get().changements.filter((c) => actif(c) && NATURES_DE_L_EQUIPE.includes(c.nature) && c.equipe === equipe)

/** Les skills de la collection de ce membre que l'équipe a fait importer dans la bibliothèque. */
export const importesDe = (s: Services, m: MembreEquipe): number => s.etat.get().userSkills.filter((k) => k.equipe === m.equipe && k.sourceRepo === depotDe(m)).length

/** Ce que « Retirer l'équipe » défairait. */
export const retirablesDe = (s: Services, equipe: string): number =>
  entreesDe(s, equipe).length + getEquipes().membres.filter((m) => m.equipe === equipe && m.voie === 'skills').reduce((n, m) => n + importesDe(s, m), 0)

export async function listerEquipes(s: Services): Promise<Sortie<'equipes.liste'>> {
  const catalogue = getEquipes()
  const etatDe = await relever(s, catalogue.membres)
  return {
    verifieLe: catalogue.verifieLe,
    equipes: catalogue.equipes.map((e) => ({
      ...e,
      retirables: retirablesDe(s, e.id),
      membres: catalogue.membres
        .filter((m) => m.equipe === e.id)
        .map((m) => ({
          id: m.id,
          nom: m.nom,
          nature: m.nature,
          voie: m.voie,
          statut: m.statut,
          depot: m.depot,
          commit: m.commit,
          licence: m.licence,
          version: m.version ?? null,
          paquet: m.paquet ?? null,
          cles: m.cles,
          prerequis: m.prerequis,
          analyse: m.analyse ?? null,
          compagnons: m.compagnons ?? null,
          remarque: m.remarque,
          etat: etatDe(m),
          aUnGuide: m.guide !== undefined
        }))
    }))
  }
}

// --- Guide d'un élément à installer soi-même --------------------------------------------------------------------
// Rien n'est écrit ni lancé : l'application relève ce qui est déjà sur l'ordinateur et explique le reste. Le guide d'origine
// est lu au commit relevé, jamais à sa version courante.

export async function guideMembre(s: Services, id: string): Promise<Sortie<'equipes.guide'>> {
  const m = getEquipes().membres.find((x) => x.id === id)
  if (!m?.guide) throw new ErreurUtilisateur('Cet élément n’a pas de guide d’installation.')
  const poste = await posteAJour(s.poste, s.lancer)
  const remplir = (c: string): string => c.replaceAll('{commit}', m.commit).replaceAll('{version}', m.version?.replace(/^v/, '') ?? '')
  return {
    membre: m.id,
    nom: m.nom,
    logiciels: await Promise.all(m.guide.logiciels.map(async (l) => ({ nom: l.nom, payant: l.payant, etat: await releverLogiciel(poste, s.lancer, l) }))),
    etapes: m.guide.etapes,
    avertissements: m.guide.avertissements,
    cles: await Promise.all(m.cles.map(async (nom) => ({ nom, definie: await cleDefinie(s, nom) }))),
    commandes: m.guide.commandes.map(remplir),
    lien: `${m.depot}/blob/${m.commit}/README.md`
  }
}

// --- Skills d'une collection d'équipe ---------------------------------------------------------------------------
// Tout est lu au commit relevé à la vérification, jamais à la version courante du dépôt : ce que la personne voit ici est
// ce qui a été vérifié. L'interface désigne des fichiers de cette liste ; le contenu est relu et réanalysé à l'import.

const SIMULTANES = 6
const memoire = new WeakMap<Services, Map<string, Promise<SkillsEquipeVue['domaines']>>>()

/** Un membre dont les skills peuvent être importés un à un : retenu, et posé par import de skills. */
function membreImportable(id: string): MembreEquipe {
  const m = getEquipes().membres.find((x) => x.id === id)
  if (!m || m.voie !== 'skills' || m.statut !== 'retenu') throw new ErreurUtilisateur('Cet élément n’a pas de skills à importer depuis cet écran.')
  return m
}

export const depotDe = (m: MembreEquipe): string => new URL(m.depot).pathname.replace(/^\//, '')

/** « Skills/web/offensive-xss/SKILL.md » : le domaine est le dossier au-dessus du skill, sous la racine « skills ». */
export function domaineDe(chemin: string): string {
  const dossiers = chemin.split('/').slice(0, -1)
  while (dossiers.length > 0 && /^(\.claude|skills)$/i.test(dossiers[0]!)) dossiers.shift()
  return dossiers.length >= 2 ? dossiers[0]! : 'général'
}

async function enParallele<T, R>(entrees: T[], fn: (e: T) => Promise<R>): Promise<R[]> {
  const sortie: R[] = new Array(entrees.length)
  let suivant = 0
  await Promise.all(
    Array.from({ length: Math.min(SIMULTANES, entrees.length) }, async () => {
      while (suivant < entrees.length) {
        const i = suivant++
        sortie[i] = await fn(entrees[i]!)
      }
    })
  )
  return sortie
}

async function analyserCollection(s: Services, m: MembreEquipe): Promise<SkillsEquipeVue['domaines']> {
  const repo = depotDe(m)
  const { chemins } = await s.sources.lister(repo, m.commit)
  const lus = await enParallele(chemins, async (path): Promise<SkillEquipeVue & { domaine: string }> => {
    const base = { path, domaine: domaineDe(path), dejaImporte: false }
    try {
      const c = await lireCandidat(s, { repo, path, ref: m.commit })
      const verdict = preanalyser(s, { name: c.name, description: c.description, content: c.texte })
      return { ...base, name: c.name, description: c.description.slice(0, 240), verdict: verdict.status, raisons: [...new Set(verdict.issues.map((i) => i.message))] }
    } catch (e) {
      const nom = path.split('/').at(-2) ?? path
      return { ...base, name: nom, description: '', verdict: 'illisible', raisons: [e instanceof Error ? e.message : 'Fichier illisible.'] }
    }
  })
  const parDomaine = new Map<string, SkillEquipeVue[]>()
  for (const { domaine, ...skill } of lus) parDomaine.set(domaine, [...(parDomaine.get(domaine) ?? []), skill])
  return [...parDomaine].sort(([a], [b]) => a.localeCompare(b)).map(([nom, skills]) => ({ nom, skills: skills.sort((a, b) => a.name.localeCompare(b.name)) }))
}

export async function skillsEquipe(s: Services, id: string): Promise<Sortie<'equipes.skills'>> {
  const m = membreImportable(id)
  const cache = memoire.get(s) ?? new Map<string, Promise<SkillsEquipeVue['domaines']>>()
  memoire.set(s, cache)
  // La lecture de dizaines de fichiers est gardée le temps de la session : le verdict ne change pas, le commit est fixe
  if (!cache.has(m.id)) cache.set(m.id, analyserCollection(s, m).catch((e: unknown) => (cache.delete(m.id), Promise.reject(e))))
  const domaines = await cache.get(m.id)!
  const repo = depotDe(m)
  const deja = new Set(s.etat.get().userSkills.filter((k) => k.sourceRepo === repo).map((k) => k.sourcePath))
  const { tronque } = await s.sources.lister(repo, m.commit)
  return {
    membre: m.id,
    nom: m.nom,
    depot: m.depot,
    commit: m.commit,
    licence: m.licence,
    tronque,
    domaines: domaines.map((d) => ({ nom: d.nom, skills: d.skills.map((k) => ({ ...k, dejaImporte: deja.has(k.path) })) }))
  }
}

export async function importerSkillsEquipe(s: Services, e: Entree<'equipes.importerSkills'>): Promise<Sortie<'equipes.importerSkills'>> {
  const m = membreImportable(e.membre)
  const repo = depotDe(m)
  const { chemins } = await s.sources.lister(repo, m.commit)
  const connus = new Set(chemins)
  const importes: string[] = []
  const refuses: { path: string; raison: string }[] = []
  let dejaLa = 0
  // Un par un : l'état est écrit à chaque skill, et chacun est relu au commit relevé puis réanalysé en entier
  for (const path of new Set(e.chemins)) {
    if (!connus.has(path)) {
      refuses.push({ path, raison: 'Ce fichier n’est pas dans la liste vérifiée de cet élément.' })
      continue
    }
    try {
      importes.push((await importer(s, { repo, path, ref: m.commit, ...(e.confirme ? { confirme: true } : {}) }, m.equipe)).slug)
    } catch (erreur) {
      if (!(erreur instanceof ErreurUtilisateur)) throw erreur
      if (/déjà importé et à jour/.test(erreur.message)) dejaLa++
      else refuses.push({ path, raison: erreur.message })
    }
  }
  return { importes, dejaLa, refuses }
}
