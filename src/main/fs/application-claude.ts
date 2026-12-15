// L'application Claude (discussion) : son fichier de serveurs, et les fichiers ZIP de skills. Mêmes règles que les
// autres changements : noté avant d'être fait, défait seulement si c'est encore tel que nous l'avons laissé.
import { readFile, realpath, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import type { Changement } from '@shared/schemas/changements'
import { lireServeur, poserServeur, type Archive } from '../core/application-claude'
import { analyser, formeDe, mettreEnForme } from '../core/reglages-claude'
import { ecrireAtomique } from './atomic'
import { dossierApplicationClaude, type Poste } from './claude-code'
import { empreinte } from './connexions'
import { ChangementError, marquer, noter, oublier, verrou, type ContexteChangements } from './journal'
import { sha256 } from '../core/empreinte'
import { existe, lireTexte } from './lecture'
import { resoudreDansRacine, verifierRacine, type Environnement } from './perimetre'
import type { Lancer } from './processus'

const FICHIER = 'claude_desktop_config.json'
export const FERMER_L_APPLICATION =
  'Fermez complètement l’application Claude (clic droit sur son icône près de l’horloge, puis Quitter), recommencez ici, puis rouvrez-la : elle ne relit ses serveurs qu’au démarrage.'
export const FERMER_L_APPLICATION_MAC =
  'Fermez complètement l’application Claude (menu Claude, puis Quitter Claude, ou Cmd+Q), recommencez ici, puis rouvrez-la : elle ne relit ses serveurs qu’au démarrage.'

/** Le fichier de serveurs de l'application Claude, trajet vérifié ; null si l'application n'est pas installée. */
export async function fichierConfiguration(c: { poste: Poste; env: Environnement }): Promise<string | null> {
  const dossier = await dossierApplicationClaude(c.poste)
  if (dossier === null) return null
  return resoudreDansRacine(await realpath(dossier), FICHIER, c.env, 'fichier')
}

// Le programme de l'application est « Claude.exe » dans son dossier « app » ; Claude Code, lui, est un « claude.exe »
// rangé ailleurs. Les chemins seuls les distinguent.
const PROGRAMME_APPLICATION = /\\app(-[\d.]+)?\\claude\.exe$/i
// macOS : « ps » donne le chemin de chaque programme ; le paquet embarqué de Claude Code s'écrit « claude.app » en minuscules
const PROGRAMME_APPLICATION_MAC = /\/Claude\.app\/Contents\/MacOS\/Claude$/
const LISTER = "$ErrorActionPreference='Stop'\n[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)\nGet-Process -Name claude -ErrorAction SilentlyContinue|ForEach-Object{$_.Path}|Where-Object{$_}"

/** L'application est-elle ouverte ? null quand on ne peut pas le savoir. */
export async function applicationOuverte(poste: Poste, lancer: Lancer): Promise<boolean | null> {
  if (poste.plateforme === 'darwin') {
    if (!poste.processusReels) return null
    try {
      const { code, stdout } = await lancer('/bin/ps', ['-axo', 'comm='], { timeoutMs: 20_000 })
      return code === 0 ? stdout.split('\n').some((l) => PROGRAMME_APPLICATION_MAC.test(l.trim())) : null
    } catch {
      return null
    }
  }
  if (!poste.registre) return null
  try {
    const { code, stdout } = await lancer(poste.registre.powershell, ['-NoProfile', '-NonInteractive', '-Command', LISTER], { timeoutMs: 20_000 })
    return code === 0 ? stdout.split(/\r?\n/).some((l) => PROGRAMME_APPLICATION.test(l.trim())) : null
  } catch {
    return null
  }
}

async function exigerFermee(c: ContexteChangements): Promise<void> {
  if ((await applicationOuverte(c.poste, c.lancer)) === true) throw new ChangementError(`L’application Claude est ouverte. ${c.poste.plateforme === 'darwin' ? FERMER_L_APPLICATION_MAC : FERMER_L_APPLICATION}`)
}

export interface DemandeServeurApplication {
  nom: string
  /** Sans aucune clé : seuls des programmes vérifiés arrivent ici. */
  configuration: object
}

export function installerServeurApplication(c: ContexteChangements, d: DemandeServeurApplication): Promise<Changement> {
  return verrou.runExclusive(async () => {
    const chemin = await fichierConfiguration(c)
    if (chemin === null) throw new ChangementError('L’application Claude n’a pas été trouvée sur cet ordinateur.')
    await exigerFermee(c)
    const texte = await lireTexte(chemin)
    const objet = analyser(texte)
    if (lireServeur(objet, d.nom) !== undefined) throw new ChangementError('Un serveur du même nom existe déjà dans l’application Claude : rien n’a été modifié.')
    const forme = formeDe(texte)
    const entree: Changement = {
      id: c.nouvelId(),
      le: c.maintenant().toISOString(),
      etat: 'en-cours',
      nature: 'connexion-application',
      nom: d.nom,
      portee: 'partout',
      dossier: null,
      avant: null,
      apres: empreinte(d.configuration),
      fichierCree: texte === null,
      listeCreee: !Object.hasOwn(objet, 'mcpServers'),
      dossierCree: false,
      forme,
      dependances: []
    }
    await noter(c, entree)
    try {
      await ecrireAtomique(chemin, mettreEnForme(poserServeur(objet, d.nom, d.configuration), forme))
      const relu = lireServeur(analyser(await lireTexte(chemin)), d.nom)
      if (relu === undefined || empreinte(relu) !== entree.apres) throw new ChangementError('Le fichier a été écrit, mais le serveur n’y apparaît pas tel quel : l’application Claude l’a peut-être réécrit.')
    } catch (erreur) {
      // Écriture atomique : si le serveur n'y est pas, rien n'a changé et l'entrée n'a pas lieu d'être
      const present = await lireTexte(chemin).then((t) => lireServeur(analyser(t), d.nom) !== undefined, () => true)
      if (!present) await oublier(c, entree.id)
      if (erreur instanceof ChangementError) throw erreur
      throw new ChangementError('Le fichier de l’application Claude n’a pas pu être écrit (il est peut-être ouvert ailleurs). Rien n’a été modifié ; réessayez.')
    }
    await marquer(c, entree.id, { etat: 'fait' })
    return { ...entree, etat: 'fait' }
  })
}

/** Retiré seulement s'il est encore tel que nous l'avons écrit ; le reste du fichier (réglages de l'application) n'est pas touché. */
export async function retirerServeurApplication(c: ContexteChangements, e: Changement): Promise<'fait' | 'laisse'> {
  const chemin = await fichierConfiguration(c)
  if (chemin === null) return 'fait'
  const texte = await lireTexte(chemin)
  if (texte === null) return 'fait'
  const objet = analyser(texte)
  const courant = lireServeur(objet, e.nom)
  if (courant === undefined) return 'fait'
  if (empreinte(courant) !== e.apres) return 'laisse'
  await exigerFermee(c)
  const suivant = poserServeur(objet, e.nom, undefined, { retirerListeVide: e.listeCreee })
  if (e.fichierCree && Object.keys(suivant).length === 0) await unlink(chemin)
  else await ecrireAtomique(chemin, mettreEnForme(suivant, formeDe(texte)))
  return 'fait'
}

// --- Fichiers ZIP de skills -----------------------------------------------------------------------------------

export type ResultatArchive = { etat: 'ecrit'; changement: Changement } | { etat: 'inchange' }

/** Écrit « <skill>.zip » dans le dossier choisi. Un fichier du même nom qui n'est pas identique n'est jamais remplacé. */
export function ecrireArchive(c: ContexteChangements, d: { dossier: string; archive: Archive }): Promise<ResultatArchive> {
  return verrou.runExclusive(async () => {
    const racine = await verifierRacine(d.dossier, c.env)
    const chemin = await resoudreDansRacine(racine, d.archive.fichier, c.env, 'fichier')
    const empreinteZip = sha256(d.archive.zip)
    if (await existe(chemin)) {
      if (sha256(await readFile(chemin)) === empreinteZip) return { etat: 'inchange' }
      throw new ChangementError(`Un fichier « ${d.archive.fichier} » existe déjà dans ce dossier : choisissez un autre dossier, ou renommez-le d’abord.`)
    }
    const entree: Changement = {
      id: c.nouvelId(),
      le: c.maintenant().toISOString(),
      etat: 'en-cours',
      nature: 'archive-skill',
      nom: d.archive.slug,
      portee: 'partout',
      dossier: racine,
      avant: null,
      apres: empreinteZip,
      fichierCree: true,
      listeCreee: false,
      dossierCree: false,
      forme: formeDe(null),
      dependances: []
    }
    await noter(c, entree)
    try {
      await ecrireAtomique(chemin, d.archive.zip)
    } catch {
      await oublier(c, entree.id)
      throw new ChangementError('Le fichier n’a pas pu être écrit dans ce dossier. Choisissez-en un autre.')
    }
    await marquer(c, entree.id, { etat: 'fait' })
    return { etat: 'ecrit', changement: { ...entree, etat: 'fait' } }
  })
}

/** Le fichier part s'il est encore celui que nous avons écrit. Ce qui a été envoyé à l'application Claude n'est pas concerné. */
export async function retirerArchive(c: ContexteChangements, e: Changement): Promise<'fait' | 'laisse'> {
  if (e.dossier === null) return 'fait'
  const racine = await verifierRacine(e.dossier, c.env).catch(() => null)
  if (racine === null) return 'fait'
  const chemin = join(racine, `${e.nom}.zip`)
  if (!(await existe(chemin))) return 'fait'
  if (sha256(await readFile(await resoudreDansRacine(racine, `${e.nom}.zip`, c.env, 'fichier'))) !== e.apres) return 'laisse'
  await unlink(chemin)
  return 'fait'
}
