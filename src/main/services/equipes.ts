// Équipes : la liste des lots d'éléments vérifiés, avec ce qui est déjà présent sur l'ordinateur.
// Lecture seule : rien n'est installé ni retiré ici. L'état est relu à chaque demande, jamais mémorisé.
import type { MembreVue, Sortie } from '@shared/contrat'
import { getEquipes, type MembreEquipe } from '@shared/schemas/equipes'
import { posteAJour } from '../fs/claude-code'
import { trouverCommande } from '../fs/outils'
import { releverDossier } from './inventaire'
import type { Services } from './contexte'

type Etat = MembreVue['etat']

/** Ce que l'on sait relever avec les mêmes lectures que l'état des lieux : une extension, un programme. */
async function relever(s: Services, membres: MembreEquipe[]): Promise<(m: MembreEquipe) => Etat> {
  const besoinPlugins = membres.some((m) => m.voie === 'plugin')
  const plugins = besoinPlugins ? (await releverDossier(s, 'aucun')).plugins.entrees : []
  const poste = await posteAJour(s.poste, s.lancer)
  const commandes = new Map<string, boolean>()
  for (const c of new Set(membres.flatMap((m) => (m.commande ? [m.commande] : [])))) commandes.set(c, (await trouverCommande(poste, s.lancer, c)) !== null)
  return (m) => {
    if (m.voie === 'plugin' && m.place) return plugins.some((p) => p.id.endsWith(`@${m.place}`)) ? 'present' : 'absent'
    if (m.commande) return commandes.get(m.commande) ? 'present' : 'absent'
    return 'non-releve'
  }
}

export async function listerEquipes(s: Services): Promise<Sortie<'equipes.liste'>> {
  const catalogue = getEquipes()
  const etatDe = await relever(s, catalogue.membres)
  return {
    verifieLe: catalogue.verifieLe,
    equipes: catalogue.equipes.map((e) => ({
      ...e,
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
          etat: etatDe(m)
        }))
    }))
  }
}
