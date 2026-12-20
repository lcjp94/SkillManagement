// Faire et défaire les changements dans la configuration de Claude Code. Trois règles :
// - chaque changement est noté AVANT d'être fait, avec l'état d'avant ;
// - défaire ne touche qu'à ce qui est encore tel que nous l'avons laissé ;
// - un fichier de réglages partagé n'est jamais remplacé : seule notre entrée change.
import { mkdir, readdir, realpath, rmdir, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Changement, PorteeReglage } from '@shared/schemas/changements'
import { analyser, formeDe, lireValeur, mettreEnForme, poser, type CleReglage, type ValeurReglage } from '../core/reglages-claude'
import { ecrireAtomique } from './atomic'
import { actif, ChangementError, marquer, noter, oublier, verrou, type ContexteChangements } from './journal'
import { retirerArchive, retirerServeurApplication } from './application-claude'
import { posteAJour, racineProjet } from './claude-code'
import { adresseDe, ajouterParClaude, ConnexionError, deconnecterParClaude, duProjet, empreinte, lireDeclarees, retirerParClaude, type Declarees } from './connexions'
import { dossierEtagere, retirerEtagere } from './etageres'
import { ajouterPlace, ExtensionError, installerParClaude, listerInstallees, listerPlaces, retirerParClaude as retirerExtension, retirerPlace, type Installee, type ScopeClaude } from './extensions'
import { existe, lireTexte } from './lecture'
import { declare, desinstallerPar, installerPar, OutilError, reference, temoin, trouverCommande, voieDe, type Moyens, type Voie } from './outils'
import { lirePathInscrit, retirerDossiersDisparus } from './path-windows'
import { memeChemin, resoudreDansRacine, verifierRacine } from './perimetre'

export { actif, ChangementError, type ContexteChangements } from './journal'

export type NatureReglage = Exclude<Changement['nature'], 'connexion' | 'outil' | 'connexion-application' | 'archive-skill' | 'place-extensions'>
export const CLE_DE: Record<NatureReglage, CleReglage> = { skill: 'skillOverrides', 'extension-etat': 'enabledPlugins', 'extension-installee': 'enabledPlugins' }
export const SCOPE_DE: Record<PorteeReglage, ScopeClaude> = { partout: 'user', equipe: 'project', ici: 'local' }

export interface FichierReglages {
  chemin: string
  /** Le dossier « .claude » (ou celui de Claude Code) qui contient le fichier. */
  dossier: string
}

/** Le fichier de réglages d'une portée, trajet vérifié (aucun lien, rien hors du dossier). */
export async function fichierReglages(c: Pick<ContexteChangements, 'poste' | 'env'>, portee: PorteeReglage, dossier: string | null): Promise<FichierReglages> {
  if (portee === 'partout') {
    const racine = (await existe(c.poste.dossierClaude)) ? await realpath(c.poste.dossierClaude) : c.poste.dossierClaude
    const chemin = (await existe(racine)) ? await resoudreDansRacine(racine, 'settings.json', c.env, 'fichier') : join(racine, 'settings.json')
    return { chemin, dossier: racine }
  }
  if (dossier === null) throw new ChangementError('Choisissez d’abord le dossier concerné.')
  const racine = await verifierRacine(dossier, c.env)
  const chemin = await resoudreDansRacine(racine, portee === 'equipe' ? '.claude/settings.json' : '.claude/settings.local.json', c.env, 'fichier')
  return { chemin, dossier: dirname(chemin) }
}

async function ecrire(chemin: string, texte: string): Promise<void> {
  await mkdir(dirname(chemin), { recursive: true })
  await ecrireAtomique(chemin, texte)
}

const vide = async (dossier: string): Promise<boolean> => (await readdir(dossier).catch(() => null))?.length === 0

/**
 * Remet une entrée comme avant. `attendu` : ce que nous avions laissé ; autre chose signifie que la personne ou
 * Claude Code l'a modifiée depuis, et nous n'y touchons pas. Disparaissent ensuite la liste et le fichier que
 * notre changement avait créés, s'ils n'ont plus de contenu.
 */
async function remettre(f: FichierReglages, e: Changement, attendu: ValeurReglage[]): Promise<'fait' | 'laisse'> {
  const texte = await lireTexte(f.chemin)
  if (texte === null) return e.avant === null ? 'fait' : 'laisse'
  const objet = analyser(texte)
  const cle = CLE_DE[e.nature as NatureReglage]
  const courant = lireValeur(objet, cle, e.nom)
  if (courant !== e.avant && !attendu.includes(courant)) return 'laisse'
  const suivant = poser(objet, cle, e.nom, e.avant, { retirerListeVide: e.listeCreee })
  if (e.fichierCree && Object.keys(suivant).length === 0) {
    await unlink(f.chemin)
    if (e.dossierCree && (await vide(f.dossier))) await rmdir(f.dossier)
  } else {
    // Après une installation, c'est la forme d'avant qu'on reprend ; sinon celle du fichier actuel
    const nouveau = mettreEnForme(suivant, e.nature === 'extension-installee' && !e.fichierCree ? e.forme : formeDe(texte))
    if (nouveau !== texte) await ecrire(f.chemin, nouveau)
  }
  return 'fait'
}

/** État du fichier avant notre changement : sert à ne laisser aucune trace en défaisant. */
async function photographier(f: FichierReglages, cle: CleReglage, nom: string) {
  const texte = await lireTexte(f.chemin)
  const objet = analyser(texte)
  return {
    texte,
    objet,
    avant: lireValeur(objet, cle, nom),
    forme: formeDe(texte),
    fichierCree: texte === null,
    listeCreee: !Object.hasOwn(objet, cle),
    dossierCree: !(await existe(f.dossier))
  }
}

export interface DemandeReglage {
  nature: 'skill' | 'extension-etat'
  nom: string
  portee: PorteeReglage
  dossier: string | null
  valeur: ValeurReglage
}

/** Pose une valeur dans un fichier de réglages ; null si elle y était déjà. */
export function reglerValeur(c: ContexteChangements, d: DemandeReglage): Promise<Changement | null> {
  return verrou.runExclusive(async () => {
    const f = await fichierReglages(c, d.portee, d.dossier)
    const cle = CLE_DE[d.nature]
    const { objet, avant, forme, fichierCree, listeCreee, dossierCree } = await photographier(f, cle, d.nom)
    if (avant === d.valeur) return null
    const entree: Changement = {
      id: c.nouvelId(),
      le: c.maintenant().toISOString(),
      etat: 'en-cours',
      nature: d.nature,
      nom: d.nom,
      portee: d.portee,
      dossier: d.portee === 'partout' ? null : d.dossier,
      avant,
      apres: d.valeur,
      fichierCree,
      listeCreee,
      dossierCree,
      forme,
      dependances: []
    }
    const suivant = mettreEnForme(poser(objet, cle, d.nom, d.valeur), forme)
    await noter(c, entree)
    try {
      await ecrire(f.chemin, suivant)
    } catch {
      // L'écriture est atomique : rien n'a changé, il n'y a rien à retenir
      await oublier(c, entree.id)
      throw new ChangementError('Le fichier de réglages n’a pas pu être écrit (il est peut-être ouvert ailleurs). Rien n’a été modifié ; réessayez.')
    }
    await marquer(c, entree.id, { etat: 'fait' })
    return { ...entree, etat: 'fait' }
  })
}

const presente = (liste: Installee[], id: string, scope: string, cwd: string): boolean =>
  liste.some((p) => p.id === id && p.scope === scope && (scope === 'user' || (p.projectPath !== undefined && memeChemin(p.projectPath, cwd))))

const cwdDe = async (c: ContexteChangements, portee: PorteeReglage, dossier: string | null): Promise<string> => {
  if (portee === 'partout') return c.poste.accueil
  if (dossier === null) throw new ChangementError('Choisissez d’abord le dossier concerné.')
  return verifierRacine(dossier, c.env)
}

export function installerExtension(c: ContexteChangements, claude: string, d: { id: string; portee: PorteeReglage; dossier: string | null; equipe?: Changement['equipe'] }): Promise<Changement> {
  return verrou.runExclusive(async () => {
    const cwd = await cwdDe(c, d.portee, d.dossier)
    const scope = SCOPE_DE[d.portee]
    const avant = await listerInstallees(claude, c.lancer, cwd)
    if (presente(avant, d.id, scope, cwd)) throw new ChangementError('Cette extension est déjà installée à cet endroit : rien n’a été modifié.')
    const f = await fichierReglages(c, d.portee, d.dossier)
    const photo = await photographier(f, 'enabledPlugins', d.id)
    const entree: Changement = {
      id: c.nouvelId(),
      le: c.maintenant().toISOString(),
      etat: 'en-cours',
      nature: 'extension-installee',
      nom: d.id,
      portee: d.portee,
      dossier: d.portee === 'partout' ? null : cwd,
      avant: photo.avant,
      apres: true,
      fichierCree: photo.fichierCree,
      listeCreee: photo.listeCreee,
      dossierCree: photo.dossierCree,
      forme: photo.forme,
      equipe: d.equipe,
      dependances: []
    }
    await noter(c, entree)
    let apres: Installee[]
    try {
      await installerParClaude(claude, c.lancer, d.id, scope, cwd)
      apres = await listerInstallees(claude, c.lancer, cwd)
      if (!presente(apres, d.id, scope, cwd)) throw new ExtensionError('Claude Code annonce une réussite, mais l’extension n’apparaît pas dans sa liste.')
    } catch (erreur) {
      // Installée malgré l'erreur : l'entrée reste, pour pouvoir la retirer. Sinon, elle n'a pas lieu d'être
      const reste = await listerInstallees(claude, c.lancer, cwd).then((l) => presente(l, d.id, scope, cwd), () => true)
      if (!reste) await oublier(c, entree.id)
      throw erreur
    }
    const connues = new Set(avant.map((p) => `${p.id} ${p.scope} ${p.projectPath ?? ''}`))
    const dependances = apres.filter((p) => p.id !== d.id && p.scope === scope && !connues.has(`${p.id} ${p.scope} ${p.projectPath ?? ''}`)).map((p) => p.id)
    await marquer(c, entree.id, { etat: 'fait', dependances })
    return { ...entree, etat: 'fait', dependances }
  })
}

// --- Places d'extensions que l'application prépare elle-même ------------------------------------------------
//
// Une place est l'étagère où sont recopiées des extensions déjà analysées (voir etageres.ts). Claude Code l'enregistre
// dans les réglages locaux du projet ; en la retirant, il y laisse des listes vides (« extraKnownMarketplaces » et
// « enabledPlugins ») que nous faisons disparaître si c'est nous qui les avions créées.

const LISTE_PLACES = 'extraKnownMarketplaces'

/** Ajoute la place pour vous seul dans ce dossier ; null si la même place (même étagère) y est déjà de notre fait. */
export function installerPlace(c: ContexteChangements, claude: string, d: { nom: string; etagere: string; dossier: string; equipe?: Changement['equipe'] }): Promise<Changement | null> {
  return verrou.runExclusive(async () => {
    const cwd = await cwdDe(c, 'ici', d.dossier)
    const connues = await listerPlaces(claude, c.lancer, cwd)
    const la = connues.find((p) => p.name === d.nom)
    if (la) {
      const emplacement = la.path ?? la.installLocation
      if (emplacement !== undefined && memeChemin(emplacement, d.etagere)) return null
      throw new ChangementError('Une place d’extensions du même nom existe déjà : rien n’a été modifié.')
    }
    const f = await fichierReglages(c, 'ici', cwd)
    const photo = await photographier(f, 'enabledPlugins', d.nom)
    const places = photo.objet[LISTE_PLACES]
    const entree: Changement = {
      id: c.nouvelId(),
      le: c.maintenant().toISOString(),
      etat: 'en-cours',
      nature: 'place-extensions',
      nom: d.nom,
      portee: 'ici',
      dossier: cwd,
      // « enabledPlugins » existait-elle ? Claude Code la crée vide en ajoutant une place
      avant: !photo.listeCreee,
      apres: d.nom,
      fichierCree: photo.fichierCree,
      listeCreee: places === undefined,
      dossierCree: photo.dossierCree,
      forme: photo.forme,
      equipe: d.equipe,
      dependances: []
    }
    await noter(c, entree)
    try {
      await ajouterPlace(claude, c.lancer, d.etagere, cwd)
      if (!(await listerPlaces(claude, c.lancer, cwd)).some((p) => p.name === d.nom)) throw new ExtensionError('Claude Code annonce une réussite, mais la place n’apparaît pas dans sa liste.')
    } catch (erreur) {
      // Ajoutée malgré l'erreur : l'entrée reste, pour pouvoir la retirer. Sinon, elle n'a pas lieu d'être
      const reste = await listerPlaces(claude, c.lancer, cwd).then((l) => l.some((p) => p.name === d.nom), () => true)
      if (!reste) await oublier(c, entree.id)
      throw erreur
    }
    await marquer(c, entree.id, { etat: 'fait' })
    return { ...entree, etat: 'fait' }
  })
}

/** Les listes vides que Claude Code laisse après avoir retiré la place disparaissent, avec le fichier si nous l'avions créé. */
async function nettoyerPlace(c: ContexteChangements, e: Changement): Promise<void> {
  const f = await fichierReglages(c, 'ici', e.dossier)
  const texte = await lireTexte(f.chemin)
  if (texte === null) return
  const objet = analyser(texte)
  const videListe = (cle: string): boolean => objet[cle] !== null && typeof objet[cle] === 'object' && !Array.isArray(objet[cle]) && Object.keys(objet[cle] as object).length === 0
  if (e.listeCreee && videListe(LISTE_PLACES)) delete objet[LISTE_PLACES]
  if (e.avant === false && videListe('enabledPlugins')) delete objet['enabledPlugins']
  if (e.fichierCree && Object.keys(objet).length === 0) {
    await unlink(f.chemin)
    if (e.dossierCree && (await vide(f.dossier))) await rmdir(f.dossier)
    return
  }
  const nouveau = mettreEnForme(objet, e.fichierCree ? formeDe(texte) : e.forme)
  if (nouveau !== texte) await ecrire(f.chemin, nouveau)
}

async function retirerPlaceDuJournal(c: ContexteChangements, claude: string, e: Changement): Promise<'fait' | 'laisse'> {
  const cwd = await cwdDe(c, 'ici', e.dossier)
  const la = (await listerPlaces(claude, c.lancer, cwd)).find((p) => p.name === e.nom)
  if (la) {
    // Une place de même nom qui ne vient plus de notre étagère n'est pas la nôtre
    const emplacement = la.path ?? la.installLocation
    if (emplacement === undefined || !memeChemin(emplacement, dossierEtagere(c.dossierDonnees, e.nom))) return 'laisse'
    await retirerPlace(claude, c.lancer, e.nom, cwd)
    if ((await listerPlaces(claude, c.lancer, cwd)).some((p) => p.name === e.nom)) throw new ExtensionError('La place est toujours là après la demande de retrait.')
  }
  await nettoyerPlace(c, e)
  // L'étagère sert aussi aux autres dossiers qui déclarent cette place
  const autre = c.journal.get().changements.some((x) => x.id !== e.id && x.nature === 'place-extensions' && x.nom === e.nom && actif(x))
  if (!autre) await retirerEtagere(c.dossierDonnees, e.nom)
  return 'fait'
}

const objetDe = (e: Changement): string => (e.nature in CLE_DE ? CLE_DE[e.nature as NatureReglage] : e.nature)

// --- Connexions à des services ------------------------------------------------------------------------------

const fichierEquipe = (c: ContexteChangements, dossier: string) => resoudreDansRacine(dossier, '.mcp.json', c.env, 'fichier')

/** L'entrée de cette connexion, à l'endroit visé ; undefined si elle n'y est pas. */
function entreeDe(d: Declarees, portee: PorteeReglage, nom: string, cle: string | undefined): unknown {
  const serveurs = portee === 'partout' ? d.partout : portee === 'equipe' ? d.equipe : duProjet(d, cle ?? '')
  return Object.hasOwn(serveurs, nom) ? serveurs[nom] : undefined
}

export interface DemandeConnexion {
  nom: string
  /** Sans aucune clé : seules des adresses et des programmes vérifiés arrivent ici. */
  configuration: object
  portee: PorteeReglage
  dossier: string | null
  projetId?: string
  equipe?: Changement['equipe']
}

export function installerConnexion(c: ContexteChangements, claude: string, d: DemandeConnexion): Promise<Changement> {
  return verrou.runExclusive(async () => {
    const cwd = await cwdDe(c, d.portee, d.dossier)
    const dossier = d.portee === 'partout' ? null : cwd
    const racine = dossier === null ? undefined : await racineProjet(dossier)
    const avant = await lireDeclarees(c.poste, d.dossier === null ? null : await verifierRacine(d.dossier, c.env))
    const visibles = [avant.partout, avant.equipe, d.dossier === null ? {} : duProjet(avant, await racineProjet(d.dossier))]
    if (visibles.some((s) => Object.hasOwn(s, d.nom))) throw new ChangementError('Une connexion du même nom existe déjà : rien n’a été modifié.')

    const texte = d.portee === 'equipe' ? await lireTexte(await fichierEquipe(c, cwd)) : null
    const entree: Changement = {
      id: c.nouvelId(),
      le: c.maintenant().toISOString(),
      etat: 'en-cours',
      nature: 'connexion',
      nom: d.nom,
      portee: d.portee,
      dossier,
      avant: null,
      apres: empreinte(d.configuration),
      fichierCree: d.portee === 'equipe' && texte === null,
      listeCreee: d.portee === 'equipe' && !Object.hasOwn(analyser(texte), 'mcpServers'),
      dossierCree: false,
      forme: formeDe(texte),
      cle: d.portee === 'ici' ? racine : undefined,
      projetId: d.projetId,
      equipe: d.equipe,
      dependances: []
    }
    await noter(c, entree)

    /** Ce qui est réellement écrit, et sous quel nom de dossier Claude Code l'a noté. */
    const relire = async (): Promise<{ lue: unknown; cle: string | undefined }> => {
      const apres = await lireDeclarees(c.poste, dossier)
      const cle = d.portee === 'ici' ? (Object.keys(apres.parProjet).find((k) => Object.hasOwn(apres.parProjet[k]!, d.nom) && !Object.hasOwn(avant.parProjet[k] ?? {}, d.nom)) ?? racine) : undefined
      return { lue: entreeDe(apres, d.portee, d.nom, cle), cle }
    }
    let lu: Awaited<ReturnType<typeof relire>>
    try {
      await ajouterParClaude(claude, c.lancer, d.nom, d.configuration, SCOPE_DE[d.portee], cwd)
      lu = await relire()
      if (lu.lue === undefined) throw new ConnexionError('Claude Code annonce une réussite, mais la connexion n’apparaît pas dans ses réglages.')
    } catch (erreur) {
      // Ajoutée malgré l'erreur : l'entrée reste, pour pouvoir la retirer. Sinon, elle n'a pas lieu d'être
      const reste = await relire().catch(() => null)
      if (reste !== null && reste.lue === undefined) await oublier(c, entree.id)
      else if (reste !== null) await marquer(c, entree.id, { apres: empreinte(reste.lue), cle: reste.cle })
      throw erreur
    }
    const fait = { etat: 'fait' as const, apres: empreinte(lu.lue), cle: lu.cle }
    await marquer(c, entree.id, fait)
    return { ...entree, ...fait }
  })
}

/** Claude Code laisse une liste vide après un retrait : elle disparaît, avec le fichier, si nous les avions créés. */
async function nettoyerEquipe(c: ContexteChangements, e: Changement, dossier: string): Promise<void> {
  const chemin = await fichierEquipe(c, dossier)
  const texte = await lireTexte(chemin)
  if (texte === null) return
  const objet = analyser(texte)
  const serveurs = objet['mcpServers']
  if (e.listeCreee && serveurs !== null && typeof serveurs === 'object' && Object.keys(serveurs).length === 0) delete objet['mcpServers']
  if (e.fichierCree && Object.keys(objet).length === 0) return unlink(chemin)
  const nouveau = mettreEnForme(objet, e.fichierCree ? formeDe(texte) : e.forme)
  if (nouveau !== texte) await ecrire(chemin, nouveau)
}

async function retirerConnexion(c: ContexteChangements, claude: string, e: Changement): Promise<'fait' | 'laisse'> {
  const cwd = await cwdDe(c, e.portee, e.dossier)
  const lire = () => lireDeclarees(c.poste, e.dossier === null ? null : cwd)
  const avant = await lire()
  const entree = entreeDe(avant, e.portee, e.nom, e.cle)
  if (entree !== undefined) {
    if (empreinte(entree) !== e.apres) return 'laisse'
    // La connexion au compte est rangée par nom et adresse : elle est gardée si une autre connexion s'en sert
    const adresse = adresseDe(entree)
    const autres = [avant.partout, avant.equipe, ...Object.values(avant.parProjet)].map((s) => s[e.nom]).filter((x) => x !== undefined && adresseDe(x) === adresse)
    if (adresse !== null && autres.length <= 1) await deconnecterParClaude(claude, c.lancer, e.nom, cwd)
    await retirerParClaude(claude, c.lancer, e.nom, SCOPE_DE[e.portee], cwd)
    if (entreeDe(await lire(), e.portee, e.nom, e.cle) !== undefined) throw new ConnexionError('La connexion est toujours là après la demande de retrait.')
  }
  if (e.portee === 'equipe') await nettoyerEquipe(c, e, cwd)
  return 'fait'
}

// --- Outils de l'ordinateur ---------------------------------------------------------------------------------

export interface DemandeOutil {
  /** La commande qui prouve la présence de l'outil ; c'est aussi son nom dans le journal. */
  commande: string
  voie: Voie
  /** Voie « npm » : la version exacte demandée. */
  version?: string
  projetId?: string
  equipe?: Changement['equipe']
}

const moyensActuels = async (c: ContexteChangements): Promise<Moyens> => ({ poste: await posteAJour(c.poste, c.lancer), lancer: c.lancer })

/** Le PATH de la personne ; null quand il ne peut pas être lu : rien ne sera alors attribué à une installation. */
const pathPersonnel = async (c: ContexteChangements): Promise<string[] | null> =>
  c.poste.registre ? ((await lirePathInscrit(c.poste.registre, c.lancer))?.personnel ?? null) : null

/** « winget » laisse au PATH le dossier d'un programme retiré : seuls ceux ajoutés par notre installation partent. */
async function nettoyerPath(c: ContexteChangements, e: Changement): Promise<void> {
  if (c.poste.registre && e.outil?.path) await retirerDossiersDisparus(c.poste.registre, c.lancer, e.outil.path)
}

export function installerOutil(c: ContexteChangements, d: DemandeOutil): Promise<Changement> {
  return verrou.runExclusive(async () => {
    const m = await moyensActuels(c)
    // Deux contrôles : un outil posé autrement n'est connu que par sa commande, un autre seulement par l'installateur
    if ((await trouverCommande(m.poste, m.lancer, d.commande)) !== null || (await declare(m, d.voie)) !== null) {
      throw new ChangementError('Cet outil est déjà là : rien n’a été modifié, et l’application ne le retirera jamais.')
    }
    const entree: Changement = {
      id: c.nouvelId(),
      le: c.maintenant().toISOString(),
      etat: 'en-cours',
      nature: 'outil',
      nom: d.commande,
      portee: 'partout',
      dossier: null,
      avant: null,
      apres: null,
      fichierCree: false,
      listeCreee: false,
      dossierCree: false,
      forme: formeDe(null),
      outil: { paquet: reference(d.voie) },
      projetId: d.projetId,
      equipe: d.equipe,
      dependances: []
    }
    await noter(c, entree)
    const pathAvant = await pathPersonnel(c)

    /** Présent après coup : il était absent juste avant, c'est donc le nôtre. */
    const constater = async (): Promise<Changement | null> => {
      const version = await declare(m, d.voie)
      if (version === null) return null
      const inscrit = pathAvant === null ? null : await pathPersonnel(c)
      const ajouts = (inscrit ?? []).filter((x) => !pathAvant!.includes(x) && x.length <= 2000).slice(0, 20)
      const outil = { paquet: reference(d.voie), temoin: await temoin(await posteAJour(c.poste, c.lancer), d.commande), path: ajouts.length > 0 ? ajouts : undefined }
      const fait = { etat: 'fait' as const, apres: version.slice(0, 100), outil }
      await marquer(c, entree.id, fait)
      return { ...entree, ...fait }
    }
    try {
      await installerPar(m, d.voie, d.version)
    } catch (erreur) {
      // En cas de doute l'entrée reste « en cours » : un tel outil n'est jamais retiré
      if ((await constater().catch(() => entree)) === null) await oublier(c, entree.id)
      throw erreur
    }
    const fait = await constater()
    if (fait === null) {
      await oublier(c, entree.id)
      throw new OutilError('L’installation annonce une réussite, mais l’outil n’apparaît pas.')
    }
    return fait
  })
}

/** Retiré seulement s'il est encore tel que nous l'avons installé : même version, même programme. */
async function retirerOutil(c: ContexteChangements, e: Changement): Promise<'fait' | 'laisse'> {
  const m = await moyensActuels(c)
  const voie = voieDe(e.outil?.paquet)
  const version = await declare(m, voie)
  if (version === null) {
    await nettoyerPath(c, e)
    return 'fait'
  }
  // Installation interrompue : rien ne prouve que ce qui est là vient de nous
  if (e.etat !== 'fait' || version.slice(0, 100) !== e.apres) return 'laisse'
  if (e.outil?.temoin !== undefined && (await temoin(m.poste, e.nom)) !== e.outil.temoin) return 'laisse'
  if (e.nom === 'node' && c.journal.get().changements.some((x) => x.nature === 'outil' && actif(x) && x.outil?.paquet.startsWith('npm:'))) {
    throw new OutilError('Retirez d’abord les outils installés avec Node.js depuis cette application.')
  }
  await desinstallerPar(m, voie)
  if ((await declare(m, voie)) !== null) throw new OutilError('L’outil est toujours là après la demande de retrait.')
  await nettoyerPath(c, e)
  return 'fait'
}

const memeReglage = (a: Changement, b: Changement): boolean =>
  objetDe(a) === objetDe(b) && a.nom === b.nom && a.portee === b.portee && (a.dossier === null ? b.dossier === null : b.dossier !== null && memeChemin(a.dossier, b.dossier))

async function defaireUn(c: ContexteChangements, claude: string | null, e: Changement): Promise<'fait' | 'laisse'> {
  let resultat: 'fait' | 'laisse'
  if (e.nature === 'outil') resultat = await retirerOutil(c, e)
  else if (e.nature === 'connexion-application') resultat = await retirerServeurApplication(c, e)
  else if (e.nature === 'archive-skill') resultat = await retirerArchive(c, e)
  else if (e.nature === 'place-extensions') {
    if (claude === null) throw new ChangementError('Claude Code est introuvable : la place d’extensions ne peut pas être retirée pour le moment.')
    resultat = await retirerPlaceDuJournal(c, claude, e)
  }
  else if (e.nature === 'connexion') {
    if (claude === null) throw new ChangementError('Claude Code est introuvable : la connexion ne peut pas être retirée pour le moment.')
    resultat = await retirerConnexion(c, claude, e)
  } else if (e.nature !== 'extension-installee') {
    const f = await fichierReglages(c, e.portee, e.dossier)
    resultat = await remettre(f, e, [e.apres])
  } else {
    if (claude === null) throw new ChangementError('Claude Code est introuvable : l’extension ne peut pas être retirée pour le moment.')
    const cwd = await cwdDe(c, e.portee, e.dossier)
    const scope = SCOPE_DE[e.portee]
    for (const id of [e.nom, ...e.dependances]) {
      if (presente(await listerInstallees(claude, c.lancer, cwd), id, scope, cwd)) await retirerExtension(claude, c.lancer, id, scope, cwd)
      if (presente(await listerInstallees(claude, c.lancer, cwd), id, scope, cwd)) throw new ExtensionError('L’extension est toujours là après la demande de retrait.')
    }
    // Claude Code laisse une liste vide derrière lui : elle disparaît si elle n'existait pas avant
    const f = await fichierReglages(c, e.portee, e.dossier)
    resultat = await remettre(f, e, [null, true, false])
  }
  await marquer(c, e.id, { etat: resultat === 'fait' ? 'defait' : 'laisse', defaitLe: c.maintenant().toISOString() })
  return resultat
}

/**
 * Les changements plus récents à défaire d'abord : ceux de la même entrée, sinon l'état d'avant ne pourrait pas être
 * retrouvé. Retirer une extension défait aussi ses mises en sommeil, où qu'elles soient, sauf si elle reste installée
 * ailleurs par nous.
 */
function aDefaireAvant(tous: Changement[], rang: number): Changement[] {
  const cible = tous[rang]!
  const retiree = cible.nature === 'extension-installee' && !tous.some((x) => x !== cible && actif(x) && x.nature === 'extension-installee' && x.nom === cible.nom)
  return tous
    .slice(rang + 1)
    .filter(
      (x) =>
        actif(x) &&
        (memeReglage(x, cible) ||
          (retiree && x.nature === 'extension-etat' && x.nom === cible.nom) ||
          // Une place ne part qu'après les extensions qui en ont été posées dans le même dossier
          (cible.nature === 'place-extensions' && x.nature === 'extension-installee' && x.nom.endsWith(`@${cible.nom}`) && x.dossier !== null && cible.dossier !== null && memeChemin(x.dossier, cible.dossier)))
    )
    .reverse()
}

/** Défait un changement, après ceux qui doivent l'être d'abord. */
export function defaire(c: ContexteChangements, claude: string | null, id: string): Promise<'fait' | 'laisse'> {
  return verrou.runExclusive(async () => {
    const tous = c.journal.get().changements
    const rang = tous.findIndex((x) => x.id === id)
    const cible = tous[rang]
    if (!cible || !actif(cible)) throw new ChangementError('Ce changement n’existe pas ou a déjà été défait.')
    for (const avant of aDefaireAvant(tous, rang)) await defaireUn(c, claude, avant)
    return defaireUn(c, claude, cible)
  })
}
