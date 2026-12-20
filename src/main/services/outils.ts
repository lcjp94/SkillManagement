// Outils de l'ordinateur : la liste proposée et l'installation. Le retrait passe par « Défaire ».
// L'interface désigne un outil par sa fiche ; elle n'envoie ni commande ni nom de paquet.
import type { Entree, Sortie } from '@shared/contrat'
import type { Changement } from '@shared/schemas/changements'
import { getOutils, type FicheOutil } from '@shared/schemas/outils'
import { trouverProjet } from '../core/projets'
import { installerOutil } from '../fs/changements'
import { posteAJour } from '../fs/claude-code'
import { assezRecent, declare, seLance, trouverCommande, trouverNode, trouverUv, uvDansLePath, type Moyens, type Voie } from '../fs/outils'
import { contexteChangements } from './changements'
import { ErreurUtilisateur, reprendre, type Services } from './contexte'

export const moyens = async (s: Services): Promise<Moyens> => ({ poste: await posteAJour(s.poste, s.lancer), lancer: s.lancer })

/** La voie d'installation d'une fiche, telle que la couche d'installation la comprend. */
const voieDe = (f: FicheOutil): Voie => (f.type === 'uv' ? { type: 'uv', paquet: f.paquet, ...(f.python ? { python: f.python } : {}) } : { type: f.type, paquet: f.paquet })

/** Ce qui manque avant de pouvoir installer cet outil, avec la fiche de l'outil qui le fournit, ou null. */
export async function aInstallerAvant(m: Moyens, f: FicheOutil): Promise<{ libelle: string; fiche: FicheOutil } | null> {
  const fiche = (id: string): FicheOutil => getOutils().entrees.find((x) => x.id === id)!
  if (f.type === 'uv') return (await trouverUv(m.poste)) === null ? { libelle: 'uv', fiche: fiche('uv') } : null
  if (f.type !== 'npm') return null
  const node = await trouverNode(m)
  return node?.npm && assezRecent(node.version, f.nodeMinimum) ? null : { libelle: `Node.js ${f.nodeMinimum} ou plus récent`, fiche: fiche('node') }
}

const manque = async (m: Moyens, f: FicheOutil): Promise<string | null> => (await aInstallerAvant(m, f))?.libelle ?? null

/** Déjà sur l'ordinateur. uv ne touche pas au PATH : un programme qu'il a posé n'est connu que de lui. */
export async function dejaLa(m: Moyens, f: FicheOutil): Promise<boolean> {
  return (await trouverCommande(m.poste, m.lancer, f.commande)) !== null || (f.type === 'uv' && (await declare(m, voieDe(f)).catch(() => null)) !== null)
}

export async function outilsProposes(s: Services): Promise<Sortie<'outils.proposes'>> {
  const m = await moyens(s)
  const liste = getOutils()
  const entrees: Sortie<'outils.proposes'>['entrees'] = []
  for (const f of liste.entrees) {
    entrees.push({
      id: f.id,
      nom: f.nom,
      editeur: f.editeur,
      description: f.description,
      commande: f.commande,
      avec: f.type,
      paquet: f.type === 'winget' ? f.paquet : `${f.paquet} ${f.version}`,
      licence: f.licence,
      licenceUrl: f.licenceUrl,
      documentation: f.documentation,
      // La commande seule : interroger l'installateur pour toute la liste serait long. Il est consulté avant d'installer
      dejaLa: await dejaLa(m, f),
      manque: await manque(m, f)
    })
  }
  return { verifieLe: liste.verifieLe, entrees }
}

/** `equipe` : posé par « Installer l'équipe », et noté comme tel au journal. */
export async function ajouterOutil(s: Services, e: Entree<'outils.ajouter'>, equipe?: Changement['equipe']): Promise<Sortie<'outils.ajouter'>> {
  const fiche = getOutils().entrees.find((f) => f.id === e.id)
  if (!fiche) throw new ErreurUtilisateur('Cet outil n’est pas proposé par l’application.')
  const avant = await manque(await moyens(s), fiche)
  if (avant !== null) throw new ErreurUtilisateur(`Cet outil demande ${avant} : ajoutez-le d’abord depuis cette liste.`)
  const voie = voieDe(fiche)
  if (e.projetId !== undefined) trouverProjet(s.etat.get(), e.projetId)
  const fait = await installerOutil(contexteChangements(s), { commande: fiche.commande, voie, version: fiche.type === 'winget' ? undefined : fiche.version, projetId: e.projetId, equipe })
  await reprendre(s, e.projetId)
  const apres = await moyens(s)
  return {
    version: String(fait.apres ?? ''),
    lancee: await seLance(apres, voie, fiche.commande, fiche.essai),
    connexion: fiche.connexion ?? null,
    // uv ne modifie pas le PATH : la commande qui l'y inscrit est à taper par la personne
    pathAjouter: fiche.type === 'uv' && !(await uvDansLePath(apres).catch(() => true)) ? 'uv tool update-shell' : null
  }
}
