// Extensions d'équipe : lues en entier au commit relevé (scripts compris), analysées, puis posées seulement après
// l'accord voulu. Ce qui est installé est ce qui a été analysé : l'application recopie l'extension sur une étagère
// à elle, la donne à Claude Code, puis vérifie que la copie de Claude Code est identique.
import { join } from 'node:path'
import type { Entree, ExtensionEquipeVue, Sortie } from '@shared/contrat'
import { getEquipes, type MembreEquipe } from '@shared/schemas/equipes'
import { analyserPlace, confirmationRequise, LIMITE_LISTE, type ExtensionAnalysee, type NomImpossible, type PlaceAnalysee } from '../core/extension'
import { ChangementError, actif } from '../fs/journal'
import { comparer, dossierEtagere, EtagereError, ranger } from '../fs/etageres'
import { ExtensionError, listerInstallees } from '../fs/extensions'
import { defaire, installerExtension, installerPlace } from '../fs/changements'
import { LONGUEUR_MAX_CHEMIN, memeChemin, verifierCheminRelatif } from '../fs/perimetre'
import { ReseauError } from '../ai/http'
import { claudeRequis, contexteChangements } from './changements'
import { ErreurUtilisateur, type Services } from './contexte'
import { depotDe } from './equipes'
import { dossierDemande } from './inventaire'

/** Le membre que cet écran sait lire et poser : une extension retenue, dont on connaît la place. */
function membreExtension(id: string): MembreEquipe & { place: string } {
  const m = getEquipes().membres.find((x) => x.id === id)
  if (!m || m.voie !== 'plugin' || m.statut !== 'retenu' || m.place === undefined) throw new ErreurUtilisateur('Cet élément n’est pas une extension à analyser avant installation.')
  return m as MembreEquipe & { place: string }
}

/** Un chemin que cet ordinateur ne peut pas créer : nom interdit par Windows, ou chemin trop long une fois rangé sur l'étagère. */
const nomImpossible = (s: Services, place: string): NomImpossible => (chemin, extension) => {
  try {
    verifierCheminRelatif(chemin)
  } catch {
    return 'ce nom n’est pas accepté.'
  }
  const base = join(dossierEtagere(s.ctx.dossierDonnees, place), 'plugins', extension).length
  return base + 1 + chemin.length > LONGUEUR_MAX_CHEMIN ? 'le chemin serait trop long.' : null
}

/** Télécharge l'archive du commit relevé et analyse chaque extension que la place du dépôt propose. */
async function lireEtAnalyser(s: Services, m: MembreEquipe & { place: string }): Promise<PlaceAnalysee> {
  try {
    const fichiers = await s.sources.archive(depotDe(m), m.commit)
    return analyserPlace(fichiers, depotDe(m), s.ctx.scanner, nomImpossible(s, m.place))
  } catch (e) {
    if (e instanceof ReseauError) throw new ErreurUtilisateur(e.message)
    throw e
  }
}

const memoire = new WeakMap<Services, Map<string, Promise<Omit<ExtensionEquipeVue, 'extensions'> & { extensions: Omit<ExtensionEquipeVue['extensions'][number], 'pose'>[] }>>>()

const posee = (s: Services, m: MembreEquipe, nom: string): boolean =>
  s.changements.get().changements.some((c) => actif(c) && c.nature === 'extension-installee' && c.nom === `${nom}@${m.place}` && c.equipe === m.equipe)

function vueDe(m: MembreEquipe, a: PlaceAnalysee) {
  return {
    membre: m.id,
    nom: m.nom,
    depot: m.depot,
    commit: m.commit,
    licence: m.licence,
    horsAnalyse: a.horsAnalyse,
    extensions: a.extensions.map((e) => ({
      nom: e.nom,
      description: e.description,
      version: e.version,
      composants: e.composants,
      fichiers: e.fichiers,
      ecartes: e.ecartes.slice(0, LIMITE_LISTE),
      ecartesTotal: e.ecartes.length,
      aExaminer: e.aExaminer.slice(0, LIMITE_LISTE),
      aExaminerTotal: e.aExaminer.length,
      lance: e.lance,
      refus: e.refus,
      confirmation: confirmationRequise(e)
    }))
  }
}

export async function extensionEquipe(s: Services, id: string): Promise<Sortie<'equipes.extension'>> {
  const m = membreExtension(id)
  const cache = memoire.get(s) ?? new Map()
  memoire.set(s, cache)
  // La lecture d'une archive entière est gardée le temps de la session : le commit est fixe, le verdict ne change pas
  if (!cache.has(m.id)) cache.set(m.id, lireEtAnalyser(s, m).then((a) => vueDe(m, a)).catch((e: unknown) => (cache.delete(m.id), Promise.reject(e))))
  const vue = await cache.get(m.id)!
  return { ...vue, extensions: vue.extensions.map((e: Omit<ExtensionEquipeVue['extensions'][number], 'pose'>) => ({ ...e, pose: posee(s, m, e.nom) })) }
}

const trouver = (a: PlaceAnalysee, nom: string): ExtensionAnalysee => {
  const e = a.extensions.find((x) => x.nom === nom)
  if (!e) throw new ErreurUtilisateur('Cette extension n’est pas dans la liste vérifiée de cet élément.')
  return e
}

type Resultat = Sortie<'equipes.poserExtensions'>['resultats'][number]

/** Pose une extension analysée pour vous seul dans le dossier d'un projet, et vérifie que la copie de Claude Code est identique. */
async function poserUne(s: Services, m: MembreEquipe & { place: string }, ext: ExtensionAnalysee, claude: string, dossier: string, confirme: boolean): Promise<string | null> {
  if (ext.refus !== null) throw new ErreurUtilisateur(`Cette extension est refusée par l’analyse : ${ext.refus}`)
  if (confirmationRequise(ext) && !confirme) throw new ErreurUtilisateur('Cette extension demande votre accord : lisez les points signalés et les programmes qu’elle lance, puis confirmez.')
  const c = contexteChangements(s)
  const id = `${ext.nom}@${m.place}`
  const etagere = await ranger(s.ctx.dossierDonnees, m.place, { nom: ext.nom, description: ext.description, version: ext.version, gardes: ext.gardes }, s.nouvelId())
  const place = await installerPlace(c, claude, { nom: m.place, etagere, dossier, equipe: m.equipe })
  let entree
  try {
    entree = await installerExtension(c, claude, { id, portee: 'ici', dossier, equipe: m.equipe })
  } catch (erreur) {
    // La place posée pour cette seule extension n'a plus de raison d'être
    if (place !== null) await defaire(c, claude, place.id).catch(() => undefined)
    throw erreur
  }

  // Claude Code a recopié l'extension : est-ce bien ce qui a été analysé ?
  const installee = (await listerInstallees(claude, s.lancer, dossier)).find((p) => p.id === id && p.scope === 'local' && p.projectPath !== undefined && memeChemin(p.projectPath, dossier))
  const ecarts = installee?.installPath === undefined ? ['(dossier introuvable)'] : await comparer(installee.installPath, ext.gardes).catch(() => ['(lecture impossible)'])
  if (ecarts.length > 0) {
    await defaire(c, claude, entree.id)
    if (place !== null) await defaire(c, claude, place.id).catch(() => undefined)
    throw new ChangementError('Claude Code n’a pas recopié l’extension à l’identique de ce qui a été analysé : elle a été retirée, rien n’est resté.')
  }
  const n = ext.ecartes.length
  if (n === 0) return null
  return n === 1 ? '1 élément n’a pas été recopié (refusé par l’analyse ou illisible) : voir le détail de l’extension.' : `${n} éléments n’ont pas été recopiés (refusés par l’analyse ou illisibles) : voir le détail de l’extension.`
}

const messageDe = (erreur: unknown): string =>
  erreur instanceof ErreurUtilisateur || erreur instanceof ChangementError || erreur instanceof ExtensionError || erreur instanceof EtagereError
    ? erreur.message
    : 'Cette extension n’a pas pu être posée : rien n’est resté, vous pouvez réessayer.'

/** Pose les extensions choisies, une par une : l'échec de l'une n'arrête pas les autres. L'archive du commit n'est lue qu'une fois. */
export async function poserExtensionsEquipe(s: Services, e: Entree<'equipes.poserExtensions'>): Promise<Sortie<'equipes.poserExtensions'>> {
  const m = membreExtension(e.membre)
  const equipe = getEquipes().equipes.find((x) => x.id === m.equipe)!
  if (equipe.avertissement !== null && !e.accord) throw new ErreurUtilisateur('Cochez d’abord que vous avez lu la mise en garde de cette équipe.')
  const dossier = await dossierDemande(s, { projetId: e.projetId })
  if (dossier === null) throw new ErreurUtilisateur('Choisissez d’abord un projet : l’extension est ajoutée pour vous seul, dans son dossier.')
  const claude = await claudeRequis(s)

  // Tout est relu et réanalysé ici : ni l'interface ni une lecture précédente ne font foi
  const analyse = await lireEtAnalyser(s, m)
  const resultats: Resultat[] = []
  for (const nom of new Set(e.extensions)) {
    try {
      resultats.push({ nom, issue: 'pose', message: await poserUne(s, m, trouver(analyse, nom), claude, dossier, e.confirme === true) })
    } catch (erreur) {
      if (!(erreur instanceof ErreurUtilisateur || erreur instanceof ChangementError || erreur instanceof ExtensionError || erreur instanceof EtagereError)) s.ctx.journal?.warn('extension equipe non posee', { type: erreur instanceof Error ? erreur.name : 'inconnu' })
      resultats.push({ nom, issue: 'echec', message: messageDe(erreur) })
    }
  }
  s.catalogueExtensions = null
  return { resultats }
}
