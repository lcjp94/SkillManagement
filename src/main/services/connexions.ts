// Connexions à des services : la liste proposée, l'ajout et la vérification. Le retrait passe par « Défaire ».
// L'interface désigne une connexion par son nom ou sa fiche ; elle n'envoie jamais de commande à exécuter.
import type { Entree, Sortie } from '@shared/contrat'
import { getConnexions, NOM_CONNEXION, type FicheConnexion } from '@shared/schemas/connexions'
import { verifierAdresse } from '../ai/garde-adresse'
import { assembler, decrireServeur, entreeProjet } from '../core/inventaire'
import { trouverProjet } from '../core/projets'
import { installerConnexion } from '../fs/changements'
import { posteAJour, racineProjet } from '../fs/claude-code'
import { adresseDe, duProjet, lireDeclarees, verifierParClaude, type Serveurs } from '../fs/connexions'
import type { Changement } from '@shared/schemas/changements'
import { variableInscrite } from '../fs/path-windows'
import { assezRecent, trouverNode, trouverUv } from '../fs/outils'
import { trouverExecutable } from '../fs/processus'
import { claudeRequis, contexteChangements } from './changements'
import { ErreurUtilisateur, reprendre, type Services } from './contexte'
import { dossierDemande, releverDossier } from './inventaire'

const NODE_MINIMUM = 20

/** Tout ce qui est déjà branché et visible depuis ce dossier : [nom, configuration]. */
export async function dejaBranchees(s: Services, dossier: string | null): Promise<[string, unknown][]> {
  const d = await lireDeclarees(s.poste, dossier)
  const ici: Serveurs = dossier === null ? {} : duProjet(d, await racineProjet(dossier))
  return [d.partout, d.equipe, ici].flatMap((serveurs) => Object.entries(serveurs))
}

export const memeService = (f: FicheConnexion, nom: string, configuration: unknown): boolean => nom === f.id || (f.type === 'en-ligne' && adresseDe(configuration) === f.url)

export const destinationDe = (f: FicheConnexion): string => (f.type === 'en-ligne' ? new URL(f.url).hostname : `${f.paquet} ${f.version}`)

export async function connexionsProposees(s: Services, e: Entree<'connexions.proposees'>): Promise<Sortie<'connexions.proposees'>> {
  const presentes = await dejaBranchees(s, await dossierDemande(s, e.dossier))
  const catalogue = getConnexions()
  return {
    verifieLe: catalogue.verifieLe,
    // Les fiches propres à une équipe ne se proposent que depuis l'écran « Équipes »
    entrees: catalogue.entrees.filter((f) => f.equipe === undefined).map((f) => ({
      id: f.id,
      nom: f.nom,
      editeur: f.editeur,
      description: f.description,
      destination: destinationDe(f),
      enLigne: f.type === 'en-ligne',
      compte: f.compte,
      remarque: f.remarque ?? null,
      documentation: f.documentation,
      dejaLa: presentes.some(([nom, configuration]) => memeService(f, nom, configuration))
    }))
  }
}

/** Une variable est-elle définie pour la personne (réglages de Windows) ou dans l'environnement de l'application ? Jamais sa valeur. */
export async function cleDefinie(s: Services, nom: string): Promise<boolean> {
  if ((process.env[nom] ?? '') !== '') return true
  return s.poste.registre ? ((await variableInscrite(s.poste.registre, s.lancer, nom)) ?? false) : false
}

/** Ce qu'il faut avoir avant de brancher cette fiche : un programme à poser (« uv », Node.js) et les clés à définir. */
export async function exigencesDe(s: Services, f: FicheConnexion): Promise<{ manque: string | null; cles: { nom: string; definie: boolean }[] }> {
  const poste = await posteAJour(s.poste, s.lancer)
  let manque: string | null = null
  if (f.type === 'programme-python' && (await trouverUv(poste)) === null) manque = 'uv'
  if (f.type === 'programme') {
    const node = await trouverNode({ poste, lancer: s.lancer })
    if (node === null || !assezRecent(node.version, String(NODE_MINIMUM))) manque = `Node.js ${NODE_MINIMUM} ou plus récent`
  }
  return { manque, cles: await Promise.all(f.cles.map(async (nom) => ({ nom, definie: await cleDefinie(s, nom) }))) }
}

async function exigerUv(s: Services): Promise<void> {
  const poste = await posteAJour(s.poste, s.lancer)
  if ((await trouverUv(poste)) === null || (await trouverExecutable('uvx', poste.path, 'win32', ['.exe'])) === null) {
    throw new ErreurUtilisateur('Cette connexion demande uv, qui n’a pas été trouvé sur cet ordinateur. Ajoutez-le depuis « Outils de l’ordinateur », puis réessayez.')
  }
}

async function exigerCles(s: Services, f: FicheConnexion): Promise<void> {
  for (const nom of f.cles) {
    if (!(await cleDefinie(s, nom))) {
      throw new ErreurUtilisateur(`La variable ${nom} n’est pas définie sur cet ordinateur. Définissez-la dans les paramètres de Windows (variables d’environnement de votre compte), puis réessayez : sa valeur n’est jamais lue ici.`)
    }
  }
}

/** La configuration ne contient que la référence « ${NOM} » : Claude Code la remplace au démarrage du serveur. */
const environnementDe = (f: FicheConnexion): { env?: Record<string, string> } => (f.cles.length === 0 ? {} : { env: Object.fromEntries(f.cles.map((nom) => [nom, `\${${nom}}`])) })

async function exigerNode(s: Services): Promise<void> {
  const poste = await posteAJour(s.poste, s.lancer)
  const node = await trouverNode({ poste, lancer: s.lancer })
  if (node === null || !assezRecent(node.version, String(NODE_MINIMUM)) || (await trouverExecutable('npx', poste.path, poste.plateforme, ['.cmd', '.exe'])) === null) {
    throw new ErreurUtilisateur(`Cette connexion demande Node.js ${NODE_MINIMUM} ou plus récent, qui n’a pas été trouvé sur cet ordinateur. Ajoutez-le depuis « Outils de l’ordinateur », puis réessayez.`)
  }
}

/** Nom et configuration à poser : depuis une fiche vérifiée, ou depuis une adresse saisie (service en ligne seulement). */
async function preparer(s: Services, choix: Entree<'connexions.ajouter'>['choix']): Promise<{ nom: string; configuration: object; fiche?: FicheConnexion }> {
  if ('id' in choix) {
    const fiche = getConnexions().entrees.find((f) => f.id === choix.id)
    if (!fiche) throw new ErreurUtilisateur('Cette connexion n’est pas proposée par l’application.')
    if (fiche.type === 'en-ligne') return { nom: fiche.id, configuration: { type: 'http', url: fiche.url }, fiche }
    await exigerCles(s, fiche)
    if (fiche.type === 'programme-python') {
      await exigerUv(s)
      const lancement = [...(fiche.python ? ['--python', fiche.python] : []), '--from', `${fiche.paquet}==${fiche.version}`, fiche.commande ?? fiche.paquet, ...fiche.args]
      return { nom: fiche.id, configuration: { type: 'stdio', command: 'uvx', args: lancement, ...environnementDe(fiche) }, fiche }
    }
    await exigerNode(s)
    return { nom: fiche.id, configuration: { type: 'stdio', command: 'npx', args: ['-y', `${fiche.paquet}@${fiche.version}`], ...environnementDe(fiche) }, fiche }
  }
  if (!NOM_CONNEXION.test(choix.nom)) throw new ErreurUtilisateur('Le nom ne peut contenir que des minuscules sans accent, des chiffres et des tirets, et commence par une lettre ou un chiffre.')
  const url = (await verifierAdresse(choix.adresse, { resolveur: s.reseau.resolveur })).href
  const configuration = { type: 'http', url }
  if (decrireServeur(configuration).cleEnClair) throw new ErreurUtilisateur('Cette adresse contient une clé : elle serait écrite en clair sur votre ordinateur. Demandez au service une adresse sans clé.')
  return { nom: choix.nom, configuration }
}

/** `equipe` : branché par « Installer l'équipe », et noté comme tel au journal. */
export async function ajouterConnexion(s: Services, e: Entree<'connexions.ajouter'>, equipe?: Changement['equipe']): Promise<Sortie<'connexions.ajouter'>> {
  const dossier = await dossierDemande(s, e.dossier)
  if (e.portee !== 'partout' && dossier === null) throw new ErreurUtilisateur('Choisissez d’abord le dossier concerné.')
  const { nom, configuration, fiche } = await preparer(s, e.choix)
  const double = (await dejaBranchees(s, dossier)).find(([n, c]) => (fiche ? memeService(fiche, n, c) : adresseDe(c) === adresseDe(configuration)))
  if (double) throw new ErreurUtilisateur(`Ce service est déjà connecté sous le nom « ${double[0]} » : rien n’a été modifié.`)
  if (e.projetId !== undefined) trouverProjet(s.etat.get(), e.projetId)
  await installerConnexion(contexteChangements(s), await claudeRequis(s), { nom, configuration, portee: e.portee, dossier, projetId: e.projetId, equipe })
  await reprendre(s, e.projetId)
  return { nom }
}

export async function verifierConnexion(s: Services, e: Entree<'connexions.verifier'>): Promise<Sortie<'connexions.verifier'>> {
  const releve = await releverDossier(s, e.dossier, { programmes: false })
  const c = assembler(releve).connexions.find((x) => x.nom === e.nom && x.portee === e.portee)
  // Un nom qui commence par un tiret serait lu comme une option
  if (!c || c.nom.startsWith('-')) throw new ErreurUtilisateur('Cette connexion ne peut pas être vérifiée : relisez l’état des lieux.')
  if (c.remplacee) throw new ErreurUtilisateur('Une connexion du même nom, plus précise, la remplace dans ce dossier.')
  if (c.etat === 'a-approuver') return { etat: 'a-approuver' }
  if (c.etat !== 'active') return { etat: 'non-verifie' }
  // Démarrer ce qu'un dossier partagé a déclaré suppose que la personne l'ait approuvé dans Claude Code
  if (c.portee === 'equipe' && entreeProjet(releve.claudeJson, releve.racineProjet ?? releve.dossier)['hasTrustDialogAccepted'] !== true) return { etat: 'a-approuver' }
  const cwd = c.portee === 'partout' || releve.dossier === null ? s.poste.accueil : releve.dossier
  return { etat: await verifierParClaude(await claudeRequis(s), s.lancer, c.nom, cwd) }
}
