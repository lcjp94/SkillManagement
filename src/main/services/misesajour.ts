// Mises à jour des skills importés : on vérifie à la demande (ou à l'ouverture si la personne l'a choisi), on montre ce
// qui change, et rien n'est remplacé sans son clic. L'application ne lit jamais « la version courante » à la place de la
// version annoncée : le contenu et son analyse sont refaits au moment de remplacer (voir `importer`).
import type { ApercuMiseAJourVue, EtatMajSkill, Sortie } from '@shared/contrat'
import { SkillSchema, type Skill } from '@shared/schemas/catalog'
import { diffLignes } from '../core/diff'
import { sha256 as empreinte } from '../core/empreinte'
import { restaurer } from '../core/versions'
import { ReseauError } from '../ai/http'
import { analyserSkill } from './analyse'
import { ErreurUtilisateur, type Services } from './contexte'
import { lireAvecProvenance } from './enligne'

const DELAI_AUTO_MS = 24 * 60 * 60_000

/** Les skills importés qui ont un dépôt d'origine connu : les seuls dont on peut vérifier la version. */
const importes = (s: Services): (Skill & { sourceRepo: string; sourcePath: string })[] =>
  s.etat.get().userSkills.filter((k): k is Skill & { sourceRepo: string; sourcePath: string } => k.source === 'importe' && Boolean(k.sourceRepo) && Boolean(k.sourcePath))

const texteErreur = (e: unknown): string => (e instanceof ReseauError ? e.message : 'GitHub n’a pas pu être joint. Réessayez plus tard.')

/**
 * Un appel par dépôt donne l'empreinte Git de chaque fichier : un fichier dont l'empreinte n'a pas changé est à jour
 * sans être téléchargé. S'il a changé (ou si l'empreinte n'avait pas été gardée), on le lit et on compare son contenu.
 */
export async function verifierMisesAJour(s: Services): Promise<Sortie<'skills.verifierMisesAJour'>> {
  const parDepot = new Map<string, ReturnType<typeof importes>>()
  for (const k of importes(s)) parDepot.set(k.sourceRepo, [...(parDepot.get(k.sourceRepo) ?? []), k])
  const resultats: Sortie<'skills.verifierMisesAJour'>['skills'] = []
  const ajouter = (k: Skill & { sourceRepo: string }, etat: EtatMajSkill, message?: string) =>
    resultats.push({ slug: k.slug, name: k.name, repo: k.sourceRepo, etat, ...(message ? { message } : {}) })

  for (const [repo, skills] of parDepot) {
    const aVerifier = skills.filter((k) => !k.fige)
    for (const k of skills.filter((x) => x.fige)) ajouter(k, 'fige')
    if (aVerifier.length === 0) continue
    let arbre: Awaited<ReturnType<typeof s.sources.empreintes>>
    try {
      arbre = await s.sources.empreintes(repo)
    } catch (e) {
      for (const k of aVerifier) ajouter(k, 'inaccessible', texteErreur(e))
      continue
    }
    for (const k of aVerifier) {
      const actuel = arbre.parChemin.get(k.sourcePath)
      if (actuel === undefined) {
        // Si GitHub n'a pas rendu toute la liste, un fichier absent n'est pas forcément supprimé
        if (arbre.tronque) ajouter(k, 'inaccessible', 'GitHub n’a pas rendu la liste complète de ce dépôt.')
        else ajouter(k, 'supprime')
      } else if (k.sourceBlob === actuel) {
        ajouter(k, 'a-jour')
      } else {
        try {
          const texte = await s.sources.lireFichier({ repo, path: k.sourcePath })
          ajouter(k, empreinte(texte) === k.sourceHash ? 'a-jour' : 'modifie')
        } catch (e) {
          ajouter(k, 'inaccessible', texteErreur(e))
        }
      }
    }
  }

  const verifieLe = s.maintenant().toISOString()
  const etats = Object.fromEntries(resultats.map((r) => [r.slug, r.etat]))
  await s.reglages.update((r) => ({ ...r, verificationSkills: { verifieLe, etats } }))
  return { verifieLe, skills: resultats.sort((a, b) => a.name.localeCompare(b.name, 'fr')) }
}

/** Le dernier résultat gardé, et l'état du réglage. Un skill qui n'est plus importé n'y figure plus. */
export function misesAJourEnregistrees(s: Services): Sortie<'skills.misesAJour'> {
  const r = s.reglages.get()
  const presents = new Set(importes(s).map((k) => k.slug))
  const etats = Object.fromEntries(Object.entries(r.verificationSkills?.etats ?? {}).filter(([slug]) => presents.has(slug)))
  return { verifieLe: r.verificationSkills?.verifieLe ?? null, auto: r.verifierSkillsAuto === true, etats }
}

export async function reglerVerificationAuto(s: Services, actif: boolean): Promise<void> {
  await s.reglages.update((r) => ({ ...r, verifierSkillsAuto: actif }))
}

/** À l'ouverture de l'application : seulement si la personne l'a demandé, au plus une fois par jour, sans rien dire en cas d'échec. */
export async function verifierAuDemarrage(s: Services): Promise<void> {
  const r = s.reglages.get()
  if (r.verifierSkillsAuto !== true || importes(s).length === 0) return
  const derniere = r.verificationSkills?.verifieLe
  if (derniere && s.maintenant().getTime() - new Date(derniere).getTime() < DELAI_AUTO_MS) return
  await verifierMisesAJour(s).catch(() => undefined)
}

const importeOuErreur = (s: Services, slug: string): Skill & { sourceRepo: string; sourcePath: string } => {
  const k = importes(s).find((x) => x.slug === slug)
  if (!k) throw new ErreurUtilisateur('Ce skill n’a pas été importé d’un dépôt : il n’a pas de version en ligne à comparer.')
  return k
}

/** Ce qu'une mise à jour changerait, lu à neuf dans le dépôt, avec le verdict de l'analyse de la nouvelle version. */
export async function apercuMiseAJour(s: Services, slug: string): Promise<ApercuMiseAJourVue> {
  const k = importeOuErreur(s, slug)
  const { c, provenance } = await lireAvecProvenance(s, { repo: k.sourceRepo, path: k.sourcePath })
  const analyse = await analyserSkill(s, { name: c.name, description: c.description, content: c.texte, markdown: c.texte })
  const diff = diffLignes(k.content, c.texte)
  const licenceChangee = k.sourceLicence !== undefined && provenance.sourceLicence !== undefined && k.sourceLicence !== provenance.sourceLicence
  return {
    slug: k.slug,
    name: c.name,
    identique: empreinte(c.texte) === k.sourceHash,
    actuelle: {
      ...(k.sourceCommit ? { commit: k.sourceCommit } : {}),
      ...(k.sourceVersion ? { version: k.sourceVersion } : {}),
      ...(k.sourceLicence !== undefined ? { licence: k.sourceLicence } : {}),
      ...((k.misAJourLe ?? k.importeLe) ? { date: (k.misAJourLe ?? k.importeLe)! } : {})
    },
    nouvelle: {
      ...(provenance.sourceCommit ? { commit: provenance.sourceCommit } : {}),
      ...(provenance.sourceVersion ? { version: provenance.sourceVersion } : {}),
      ...(provenance.sourceLicence !== undefined ? { licence: provenance.sourceLicence } : {})
    },
    licenceChangee,
    analyse,
    ajoutees: diff.ajoutees,
    retirees: diff.retirees,
    lignes: diff.lignes,
    tronque: diff.tronque
  }
}

/** Remet la version que la dernière mise à jour avait remplacée. */
export async function revenir(s: Services, slug: string): Promise<void> {
  const k = s.etat.get().userSkills.find((x) => x.slug === slug)
  if (!k?.precedente) throw new ErreurUtilisateur('Aucune version précédente n’est gardée pour ce skill.')
  const maintenant = s.maintenant().toISOString()
  await s.etat.update((etat) => ({
    ...etat,
    userSkills: etat.userSkills.map((x) => (x.slug === slug && x.precedente ? SkillSchema.parse(restaurer(x, x.precedente, maintenant)) : x))
  }))
}

export async function figer(s: Services, slug: string, fige: boolean): Promise<void> {
  if (!s.etat.get().userSkills.some((k) => k.slug === slug)) throw new ErreurUtilisateur('Ce skill est introuvable.')
  await s.etat.update((etat) => ({
    ...etat,
    userSkills: etat.userSkills.map((k) => {
      if (k.slug !== slug) return k
      // Le champ n'existe que lorsqu'il est vrai : on le retire avant de le remettre
      const reste = Object.fromEntries(Object.entries(k).filter(([champ]) => champ !== 'fige')) as Skill
      return fige ? { ...reste, fige: true } : reste
    })
  }))
}
