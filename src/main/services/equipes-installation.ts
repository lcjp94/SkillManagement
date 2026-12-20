// Équipes : poser ou retirer en une fois ce que l'application sait déjà poser pour une équipe. Aucun nouveau moteur :
// chaque élément passe par la voie qui existe (outils par uv, npm ou winget, connexions par « claude mcp », skills par
// l'import choisi), avec ses garde-fous. Rien n'est posé sans accord ni sans aperçu, et ce qui existait avant n'est jamais retiré.
import type { Bilan, Entree, Sortie } from '@shared/contrat'
import type { Changement } from '@shared/schemas/changements'
import { getEquipes, type MembreEquipe } from '@shared/schemas/equipes'
import { getConnexions, type FicheConnexion } from '@shared/schemas/connexions'
import { getOutils, type FicheOutil } from '@shared/schemas/outils'
import { actif, ChangementError } from '../fs/journal'
import { ConnexionError } from '../fs/connexions'
import { OutilError } from '../fs/outils'
import { defaireListe } from './changements'
import { ajouterConnexion, dejaBranchees, destinationDe, exigencesDe, memeService, verifierConnexion } from './connexions'
import { ErreurUtilisateur, type Services } from './contexte'
import { dossierDemande } from './inventaire'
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

const ficheConnexionDu = (m: MembreEquipe): FicheConnexion | undefined => (m.connexion ? getConnexions().entrees.find((f) => f.id === m.connexion) : undefined)

/** Le dossier du projet choisi pour les connexions (« vous seul, dans ce dossier »), ou null si aucun projet n'est choisi. */
const dossierDuProjet = async (s: Services, projetId: string | undefined): Promise<string | null> => (projetId === undefined ? null : dossierDemande(s, { projetId }))

async function etapeConnexion(s: Services, m: MembreEquipe, fiche: FicheConnexion, dossier: string | null): Promise<Etape> {
  const x = await exigencesDe(s, fiche)
  const pose = entreesDe(s, m.equipe).some((c) => c.nature === 'connexion' && c.nom === fiche.id && c.etat === 'fait')
  const la = dossier !== null && (await dejaBranchees(s, dossier)).some(([nom, configuration]) => memeService(fiche, nom, configuration))
  return {
    membre: m.id,
    nom: m.nom,
    action: 'connexion',
    etat: la ? (pose ? 'pose' : 'deja-la') : 'a-poser',
    detail: destinationDe(fiche),
    manque: la ? null : x.manque,
    cles: x.cles,
    importes: 0
  }
}

async function etapesDuMembre(s: Services, m: MembreEquipe, dossier: string | null): Promise<Etape[]> {
  const base = { membre: m.id, nom: m.nom, manque: null, cles: [], importes: 0 }
  if (m.statut === 'a-decider') return [{ ...base, action: 'a-decider', etat: 'pas-ici', detail: 'Le choix de cet élément est en attente : rien n’est posé tant qu’il n’est pas fait.' }]
  const sortie: Etape[] = []
  const fiche = ficheDuMembre(m)
  if (fiche) {
    const mo = await moyens(s)
    const pose = entreesDe(s, m.equipe).some((c) => c.nature === 'outil' && c.nom === fiche.commande && c.etat === 'fait')
    const la = await dejaLa(mo, fiche)
    const etat = la ? (pose ? 'pose' : 'deja-la') : 'a-poser'
    sortie.push({ ...base, action: 'outil', etat, detail: fiche.type === 'winget' ? fiche.paquet : `${fiche.paquet} ${fiche.version}`, manque: la ? null : ((await aInstallerAvant(mo, fiche))?.libelle ?? null) })
  }
  const connexion = ficheConnexionDu(m)
  if (connexion) sortie.push(await etapeConnexion(s, m, connexion, dossier))
  if (sortie.length > 0) return sortie
  if (m.voie === 'skills') {
    const importes = importesDe(s, m)
    return [{ ...base, action: 'skills', etat: importes > 0 ? 'pose' : 'a-poser', importes, detail: 'Les skills se choisissent un par un, par domaine : ils ne sont pas posés d’un seul geste.' }]
  }
  if (m.voie === 'plugin') {
    const pose = entreesDe(s, m.equipe).some((c) => c.nature === 'extension-installee' && c.nom.endsWith(`@${m.place}`))
    return [{ ...base, action: 'plugin', etat: pose ? 'pose' : 'pas-ici', detail: 'Cette extension se pose depuis sa fiche, après l’analyse de tous ses fichiers : elle n’est pas posée par ce bouton.' }]
  }
  if (m.nature === 'serveur-mcp' && (m.voie === 'npm' || m.voie === 'uv')) return [{ ...base, action: 'connexion', etat: 'pas-ici', detail: 'Cette connexion n’est pas encore proposée par ce bouton.' }]
  if (m.voie === 'guide') return [{ ...base, action: 'guide', etat: 'pas-ici', detail: 'À installer par vous : voir le détail de cet élément.' }]
  return [{ ...base, action: 'lien', etat: 'pas-ici', detail: 'Un lien à lire : rien à installer.' }]
}

export async function apercuEquipe(s: Services, id: string, projetId?: string): Promise<Apercu> {
  const e = equipeDe(id)
  const dossier = await dossierDuProjet(s, projetId)
  const etapes: Etape[] = []
  for (const m of e.membres) etapes.push(...(await etapesDuMembre(s, m, dossier)))
  const avant = [...new Set(etapes.filter((x) => (x.action === 'outil' || x.action === 'connexion') && x.etat === 'a-poser' && x.manque !== null).map((x) => x.manque!))]
  return {
    equipe: id as Apercu['equipe'],
    nom: e.nom,
    avertissement: e.avertissement,
    etapes,
    aPoser: etapes.filter((x) => (x.action === 'outil' || x.action === 'connexion') && x.etat === 'a-poser').length,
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

const fichePrerequis = (libelle: string): FicheOutil => getOutils().entrees.find((f) => f.id === (libelle === 'uv' ? 'uv' : 'node'))!

/** Branche une connexion pour vous seul dans le dossier du projet, puis regarde si elle répond. */
async function brancher(s: Services, fiche: FicheConnexion, nom: string, equipe: Changement['equipe'], projetId: string): Promise<Resultat> {
  try {
    await ajouterConnexion(s, { dossier: { projetId }, portee: 'ici', projetId, choix: { id: fiche.id } }, equipe)
  } catch (erreur) {
    if (!(erreur instanceof ErreurUtilisateur || erreur instanceof ChangementError || erreur instanceof OutilError || erreur instanceof ConnexionError)) s.ctx.journal?.warn('element equipe non pose', { type: erreur instanceof Error ? erreur.name : 'inconnu' })
    return { nom, issue: 'echec', message: message(erreur) }
  }
  // Une connexion à clé n'est pas démarrée ici : la clé n'est pas transmise aux programmes lancés par l'application, la réponse serait fausse
  if (fiche.cles.length > 0) return { nom, issue: 'pose', message: 'Elle est ajoutée. Elle lira votre clé au prochain lancement de Claude Code : l’application ne la démarre pas pour la vérifier.' }
  // La vérification démarre le serveur : sa réponse dit si la connexion marche, mais n'annule rien si elle tarde
  const etat = await verifierConnexion(s, { dossier: { projetId }, nom: fiche.id, portee: 'ici' }).then((r) => r.etat, () => 'non-verifie' as const)
  const dit = {
    repond: null,
    'a-approuver': 'Elle est ajoutée ; Claude Code vous demandera de l’approuver à son prochain lancement.',
    'compte-a-connecter': 'Elle est ajoutée ; il reste à connecter votre compte depuis Claude Code.',
    'en-panne': 'Elle est ajoutée, mais ne répond pas encore : ouvrez Claude Code pour en voir la raison.',
    'non-verifie': 'Elle est ajoutée ; l’application n’a pas pu vérifier qu’elle répond.'
  } as const
  return { nom, issue: 'pose', message: dit[etat] }
}

/** Installe ce que l'équipe sait poser et qui manque, dans l'ordre : ce que demandent les éléments (uv, Node.js), les programmes, puis les connexions. */
export async function installerEquipe(s: Services, e: Entree<'equipes.installer'>): Promise<Sortie<'equipes.installer'>> {
  const equipe = equipeDe(e.equipe)
  if (equipe.avertissement !== null && !e.accord) throw new ErreurUtilisateur('Cochez d’abord que vous avez lu la mise en garde de cette équipe.')
  const dossier = await dossierDuProjet(s, e.projetId)
  // L'état est relu au moment d'installer : l'aperçu montré peut dater
  const outils: FicheOutil[] = []
  const connexions: { fiche: FicheConnexion; nom: string }[] = []
  for (const m of equipe.membres) {
    if (m.statut !== 'retenu') continue
    const fiche = ficheDuMembre(m)
    if (fiche && !(await dejaLa(await moyens(s), fiche))) outils.push(fiche)
    const connexion = ficheConnexionDu(m)
    if (connexion && !(dossier !== null && (await dejaBranchees(s, dossier)).some(([nom, c]) => memeService(connexion, nom, c)))) connexions.push({ fiche: connexion, nom: m.nom })
  }
  if (outils.length === 0 && connexions.length === 0) throw new ErreurUtilisateur('Rien à poser en un clic pour cette équipe : tout est déjà là, ou le reste se choisit ou s’installe vous-même.')

  const resultats: Resultat[] = []
  const echecs = new Set<string>()
  type Avant = { libelle: string; fiche: FicheOutil } | null
  const avantOutil = async (f: FicheOutil): Promise<Avant> => aInstallerAvant(await moyens(s), f)
  const avantConnexion = async (f: FicheConnexion): Promise<Avant> => {
    const manque = (await exigencesDe(s, f)).manque
    return manque === null ? null : { libelle: manque, fiche: fichePrerequis(manque) }
  }
  // Chaque prérequis une seule fois, avant ce qui en dépend ; s'il échoue, ce qui en dépend n'est pas tenté
  // Sans projet choisi, aucune connexion n'est posée : ce qu'elles demandent ne l'est pas non plus
  const demandes: Avant[] = [...(await Promise.all(outils.map(avantOutil))), ...(e.projetId === undefined ? [] : await Promise.all(connexions.map((c) => avantConnexion(c.fiche))))]
  for (const avant of demandes) {
    if (avant === null || echecs.has(avant.fiche.id) || resultats.some((r) => r.nom === avant.fiche.nom)) continue
    const r = await poser(s, avant.fiche, e.equipe)
    resultats.push(r)
    if (r.issue === 'echec') echecs.add(avant.fiche.id)
  }
  for (const fiche of outils) {
    const avant = await avantOutil(fiche)
    if (avant !== null) resultats.push({ nom: fiche.nom, issue: 'saute', message: `Cet outil demande ${avant.libelle}, qui n’a pas pu être posé.` })
    else resultats.push(await poser(s, fiche, e.equipe))
  }
  for (const { fiche, nom } of connexions) {
    const avant = await avantConnexion(fiche)
    if (e.projetId === undefined) resultats.push({ nom, issue: 'saute', message: 'Choisissez d’abord un projet : la connexion est ajoutée pour vous seul, dans son dossier.' })
    else if (avant !== null) resultats.push({ nom, issue: 'saute', message: `Cette connexion demande ${avant.libelle}, qui n’a pas pu être posé.` })
    else resultats.push(await brancher(s, fiche, nom, e.equipe, e.projetId))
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
  /** Le prérequis (« uv » ou « node », par fiche d'outil) dont dépend une entrée du journal. */
  const besoinDe = (c: Changement): string | null => {
    if (c.nature === 'outil') {
      const f = getOutils().entrees.find((x) => x.commande === c.nom)
      return f?.type === 'uv' ? 'uv' : f?.type === 'npm' ? 'node' : null
    }
    const f = c.nature === 'connexion' ? getConnexions().entrees.find((x) => x.id === c.nom) : undefined
    return f?.type === 'programme-python' ? 'uv' : f?.type === 'programme' ? 'node' : null
  }
  // Un prérequis (uv, Node.js) reste tant qu'un programme ou une connexion posé pour une autre équipe en a besoin
  const aUnAutre = (c: Changement): Changement | undefined => {
    const fiche = c.nature === 'outil' ? getOutils().entrees.find((f) => f.commande === c.nom) : undefined
    if (!fiche || (fiche.id !== 'uv' && fiche.id !== 'node')) return undefined
    return journal.find((x) => actif(x) && x.equipe !== undefined && x.equipe !== id && besoinDe(x) === fiche.id)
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
