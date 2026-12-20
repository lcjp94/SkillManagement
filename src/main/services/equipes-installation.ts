// Équipes : poser ou retirer en une fois ce que l'application sait déjà poser pour une équipe. Aucun nouveau moteur :
// chaque élément passe par la voie qui existe (outils par uv, npm ou winget, skills par l'import choisi), avec ses garde-fous.
// Un outil n'est jamais installé sans accord ni sans aperçu, et ce qui existait avant n'est jamais retiré.
import type { Bilan, Entree, Sortie } from '@shared/contrat'
import type { Changement } from '@shared/schemas/changements'
import { getEquipes, type MembreEquipe } from '@shared/schemas/equipes'
import { getOutils, type FicheOutil } from '@shared/schemas/outils'
import { actif, ChangementError } from '../fs/journal'
import { OutilError } from '../fs/outils'
import { defaireListe } from './changements'
import { ErreurUtilisateur, type Services } from './contexte'
import { entreesDe, importesDe, retirablesDe } from './equipes'
import { aInstallerAvant, ajouterOutil, dejaLa, moyens } from './outils'
import { supprimerSkill } from './skills'

type Apercu = Sortie<'equipes.apercu'>
type Etape = Apercu['etapes'][number]
type Resultat = Sortie<'equipes.installer'>['resultats'][number]

/** La fiche d'outil d'un membre qui se pose par un installateur, ou undefined. */
export const ficheDuMembre = (m: MembreEquipe): FicheOutil | undefined =>
  m.nature === 'outil' && (m.voie === 'uv' || m.voie === 'npm') && m.paquet ? getOutils().entrees.find((f) => f.type !== 'winget' && f.paquet === m.paquet) : undefined

function equipeDe(id: string): { nom: string; avertissement: string | null; membres: MembreEquipe[] } {
  const e = getEquipes().equipes.find((x) => x.id === id)
  if (!e) throw new ErreurUtilisateur('Cette équipe n’existe pas.')
  return { nom: e.nom, avertissement: e.avertissement ?? null, membres: getEquipes().membres.filter((m) => m.equipe === id && m.statut !== 'ecarte') }
}

async function etape(s: Services, m: MembreEquipe): Promise<Etape> {
  const base = { membre: m.id, nom: m.nom, manque: null, importes: 0 }
  if (m.statut === 'a-decider') return { ...base, action: 'a-decider', etat: 'pas-ici', detail: 'Le choix de cet élément est en attente : rien n’est posé tant qu’il n’est pas fait.' }
  const fiche = ficheDuMembre(m)
  if (fiche) {
    const mo = await moyens(s)
    const pose = entreesDe(s, m.equipe).some((c) => c.nom === fiche.commande && c.etat === 'fait')
    const la = await dejaLa(mo, fiche)
    const etat = la ? (pose ? 'pose' : 'deja-la') : 'a-poser'
    return { ...base, action: 'outil', etat, detail: fiche.type === 'winget' ? fiche.paquet : `${fiche.paquet} ${fiche.version}`, manque: la ? null : ((await aInstallerAvant(mo, fiche))?.libelle ?? null) }
  }
  if (m.voie === 'skills') {
    const importes = importesDe(s, m)
    return { ...base, action: 'skills', etat: importes > 0 ? 'pose' : 'a-poser', importes, detail: 'Les skills se choisissent un par un, par domaine : ils ne sont pas posés d’un seul geste.' }
  }
  if (m.voie === 'plugin') return { ...base, action: 'plugin', etat: 'pas-ici', detail: 'Cette extension arrive avec l’analyse de ses scripts : elle n’est pas posée par ce bouton.' }
  if (m.nature === 'serveur-mcp' && (m.voie === 'npm' || m.voie === 'uv')) return { ...base, action: 'connexion', etat: 'pas-ici', detail: 'Les connexions à des services ne sont pas encore posées par ce bouton.' }
  if (m.voie === 'guide') return { ...base, action: 'guide', etat: 'pas-ici', detail: 'À installer par vous : voir le détail de cet élément.' }
  return { ...base, action: 'lien', etat: 'pas-ici', detail: 'Un lien à lire : rien à installer.' }
}

export async function apercuEquipe(s: Services, id: string): Promise<Apercu> {
  const e = equipeDe(id)
  const etapes: Etape[] = []
  for (const m of e.membres) etapes.push(await etape(s, m))
  const avant = [...new Set(etapes.filter((x) => x.action === 'outil' && x.etat === 'a-poser' && x.manque !== null).map((x) => x.manque!))]
  return {
    equipe: id as Apercu['equipe'],
    nom: e.nom,
    avertissement: e.avertissement,
    etapes,
    aPoser: etapes.filter((x) => x.action === 'outil' && x.etat === 'a-poser').length,
    avant,
    retirables: retirablesDe(s, id)
  }
}

const message = (erreur: unknown): string =>
  erreur instanceof ErreurUtilisateur || erreur instanceof ChangementError || erreur instanceof OutilError ? erreur.message : 'Cet élément n’a pas pu être posé : rien n’a été noté, vous pouvez réessayer.'

async function poser(s: Services, fiche: FicheOutil, equipe: Changement['equipe']): Promise<Resultat> {
  try {
    const r = await ajouterOutil(s, { id: fiche.id, accord: true }, equipe)
    return { nom: fiche.nom, issue: 'pose', message: r.lancee === false ? 'Il est installé, mais ne se lance pas encore depuis l’application.' : null }
  } catch (erreur) {
    if (!(erreur instanceof ErreurUtilisateur || erreur instanceof ChangementError || erreur instanceof OutilError)) s.ctx.journal?.warn('element equipe non pose', { type: erreur instanceof Error ? erreur.name : 'inconnu' })
    return { nom: fiche.nom, issue: /déjà là/.test(message(erreur)) ? 'deja-la' : 'echec', message: message(erreur) }
  }
}

/** Installe les outils de l'équipe qui manquent, dans l'ordre : ce qu'ils demandent d'abord (uv, Node.js), puis eux. */
export async function installerEquipe(s: Services, e: Entree<'equipes.installer'>): Promise<Sortie<'equipes.installer'>> {
  const equipe = equipeDe(e.equipe)
  if (equipe.avertissement !== null && !e.accord) throw new ErreurUtilisateur('Cochez d’abord que vous avez lu la mise en garde de cette équipe.')
  // L'état est relu au moment d'installer : l'aperçu montré peut dater
  const aPoser: { fiche: FicheOutil; libelleAvant: string | null }[] = []
  for (const m of equipe.membres) {
    const fiche = ficheDuMembre(m)
    if (!fiche || m.statut !== 'retenu') continue
    const mo = await moyens(s)
    if (await dejaLa(mo, fiche)) continue
    aPoser.push({ fiche, libelleAvant: (await aInstallerAvant(mo, fiche))?.libelle ?? null })
  }
  if (aPoser.length === 0) throw new ErreurUtilisateur('Rien à poser en un clic pour cette équipe : tout est déjà là, ou le reste se choisit ou s’installe vous-même.')

  const resultats: Resultat[] = []
  const echecs = new Set<string>()
  // Chaque prérequis une seule fois, avant ce qui en dépend ; s'il échoue, ce qui en dépend n'est pas tenté
  for (const { fiche } of aPoser) {
    const avant = await aInstallerAvant(await moyens(s), fiche)
    if (avant === null || echecs.has(avant.fiche.id) || resultats.some((r) => r.nom === avant.fiche.nom)) continue
    const r = await poser(s, avant.fiche, e.equipe)
    resultats.push(r)
    if (r.issue === 'echec') echecs.add(avant.fiche.id)
  }
  for (const { fiche } of aPoser) {
    const avant = await aInstallerAvant(await moyens(s), fiche)
    if (avant !== null) {
      resultats.push({ nom: fiche.nom, issue: 'saute', message: `Cet outil demande ${avant.libelle}, qui n’a pas pu être posé.` })
      continue
    }
    resultats.push(await poser(s, fiche, e.equipe))
  }
  return { resultats }
}

/** Retire ce que cette équipe a posé, du plus récent au plus ancien, sans toucher à ce qu'une autre équipe utilise encore. */
export async function retirerEquipe(s: Services, id: string): Promise<Bilan> {
  equipeDe(id)
  let defaits = 0
  const laisses: Bilan['laisses'] = []

  // Skills d'abord : un skill encore sélectionné dans un projet n'est pas supprimé
  for (const k of s.etat.get().userSkills.filter((x) => x.equipe === id)) {
    try {
      await supprimerSkill(s, k.slug)
      defaits++
    } catch (erreur) {
      if (!(erreur instanceof ErreurUtilisateur)) throw erreur
      laisses.push({ nom: k.name, raison: erreur.message })
    }
  }

  const journal = s.changements.get().changements
  const aUnAutre = (c: Changement): Changement | undefined => {
    const fiche = getOutils().entrees.find((f) => f.commande === c.nom)
    if (!fiche) return undefined
    // Un prérequis (uv, Node.js) reste tant qu'un outil posé pour une autre équipe en a besoin
    return journal.find((x) => {
      if (!actif(x) || x.nature !== 'outil' || x.equipe === undefined || x.equipe === id) return false
      const f = getOutils().entrees.find((y) => y.commande === x.nom)
      return (f?.type === 'uv' && fiche.id === 'uv') || (f?.type === 'npm' && fiche.id === 'node')
    })
  }
  const aDefaire: string[] = []
  for (const c of entreesDe(s, id).reverse()) {
    const autre = aUnAutre(c)
    if (autre?.equipe !== undefined) {
      // L'entrée passe à l'autre équipe : elle partira avec elle, et seulement si l'application l'avait posée
      await s.changements.update((j) => void (j.changements.find((x) => x.id === c.id)!.equipe = autre.equipe))
      laisses.push({ nom: c.nom, raison: `Encore utilisé par ${getEquipes().equipes.find((x) => x.id === autre.equipe)!.nom} : laissé en place.` })
    } else aDefaire.push(c.id)
  }
  const bilan = await defaireListe(s, aDefaire)
  return { defaits: defaits + bilan.faits.length, laisses: [...laisses, ...bilan.laisses] }
}
