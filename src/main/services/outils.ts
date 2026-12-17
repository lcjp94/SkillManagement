// Outils de l'ordinateur : la liste proposée et l'installation. Le retrait passe par « Défaire ».
// L'interface désigne un outil par sa fiche ; elle n'envoie ni commande ni nom de paquet.
import type { Entree, Sortie } from '@shared/contrat'
import { getOutils, voieSur, type FicheOutil } from '@shared/schemas/outils'
import { trouverProjet } from '../core/projets'
import { installerOutil } from '../fs/changements'
import { posteAJour } from '../fs/claude-code'
import { assezRecent, seLance, trouverCommande, trouverNode, type Moyens } from '../fs/outils'
import { contexteChangements } from './changements'
import { ErreurUtilisateur, reprendre, type Services } from './contexte'

export const moyens = async (s: Services): Promise<Moyens> => ({ poste: await posteAJour(s.poste, s.lancer), lancer: s.lancer })

/** Ce qui manque avant de pouvoir installer cet outil, ou null. */
async function manque(m: Moyens, f: FicheOutil): Promise<string | null> {
  if (f.type !== 'npm') return null
  const node = await trouverNode(m)
  return node?.npm && assezRecent(node.version, f.nodeMinimum) ? null : `Node.js ${f.nodeMinimum} ou plus récent`
}

export async function outilsProposes(s: Services): Promise<Sortie<'outils.proposes'>> {
  const m = await moyens(s)
  const liste = getOutils()
  const entrees: Sortie<'outils.proposes'>['entrees'] = []
  for (const f of liste.entrees) {
    const voie = voieSur(f, m.poste.plateforme)
    if (voie === null) continue
    entrees.push({
      id: f.id,
      nom: f.nom,
      editeur: f.editeur,
      description: f.description,
      commande: f.commande,
      avec: voie.type,
      paquet: f.type === 'npm' ? `${f.paquet} ${f.version}` : voie.paquet,
      licence: f.licence,
      licenceUrl: f.licenceUrl,
      documentation: f.documentation,
      // La commande seule : interroger l'installateur pour toute la liste serait long. Il est consulté avant d'installer
      dejaLa: (await trouverCommande(m.poste, m.lancer, f.commande)) !== null,
      manque: await manque(m, f)
    })
  }
  return { verifieLe: liste.verifieLe, entrees }
}

export async function ajouterOutil(s: Services, e: Entree<'outils.ajouter'>): Promise<Sortie<'outils.ajouter'>> {
  const fiche = getOutils().entrees.find((f) => f.id === e.id)
  if (!fiche) throw new ErreurUtilisateur('Cet outil n’est pas proposé par l’application.')
  const avant = await manque(await moyens(s), fiche)
  if (avant !== null) throw new ErreurUtilisateur(`Cet outil demande ${avant} : ajoutez-le d’abord depuis cette liste.`)
  const voie = voieSur(fiche, (await moyens(s)).poste.plateforme)
  if (voie === null) throw new ErreurUtilisateur('Cet outil n’est pas proposé sur cet ordinateur.')
  if (e.projetId !== undefined) trouverProjet(s.etat.get(), e.projetId)
  const fait = await installerOutil(contexteChangements(s), { commande: fiche.commande, voie, version: fiche.type === 'npm' ? fiche.version : undefined, projetId: e.projetId })
  await reprendre(s, e.projetId)
  return { version: String(fait.apres ?? ''), lancee: await seLance(await moyens(s), voie, fiche.commande), connexion: fiche.connexion ?? null }
}
