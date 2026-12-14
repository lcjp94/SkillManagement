// Historique de consommation (mesure.json) : des chiffres et des noms, jamais un mot d'une conversation.
// Claude Code efface ses journaux au bout de quelques semaines : l'historique garde ce qui a déjà été relevé.
import { z } from 'zod'

const Nombre = z.number().nonnegative()

/** [instant, session, modèle, nouveaux, relus, mis en cache, produits, tâche déléguée] */
export const RequeteSchema = z.tuple([Nombre, z.string(), z.string(), Nombre, Nombre, Nombre, Nombre, z.union([z.literal(0), z.literal(1)])])
export type Requete = z.infer<typeof RequeteSchema>

/** [instant, session, « s » pour un skill ou « c » pour une connexion, nom] */
export const AppelSchema = z.tuple([Nombre, z.string(), z.enum(['s', 'c']), z.string()])
export type Appel = z.infer<typeof AppelSchema>

export const HistoriqueSchema = z.object({
  version: z.literal(1),
  /** Par identifiant de requête : une même requête figure sur plusieurs lignes, et parfois dans plusieurs fichiers. */
  requetes: z.record(z.string(), RequeteSchema),
  /** Dossier où chaque session a commencé. */
  sessions: z.record(z.string(), z.object({ debut: Nombre, projet: z.string() })),
  appels: z.record(z.string(), AppelSchema),
  /** Coût estimé par Claude Code lui-même, quand il l'écrit : [dollars, début de la session]. */
  couts: z.record(z.string(), z.tuple([Nombre, Nombre])),
  /** Limites d'abonnement atteintes, par « fenêtre|heure de remise à zéro ». */
  limites: z.record(z.string(), Nombre),
  /** Taille et date des fichiers déjà lus : un fichier inchangé n'est pas relu. */
  fichiers: z.record(z.string(), z.tuple([Nombre, Nombre]))
})
export type Historique = z.infer<typeof HistoriqueSchema>

export const historiqueVide = (): Historique => ({ version: 1, requetes: {}, sessions: {}, appels: {}, couts: {}, limites: {}, fichiers: {} })
