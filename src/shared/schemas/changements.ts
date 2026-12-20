// Ce que SkillManagement a changé dans la configuration de Claude Code (hors écriture de skills, suivie par les
// manifestes). Chaque entrée dit l'état d'avant, pour pouvoir le remettre. Aucun contenu de fichier n'est copié :
// les réglages peuvent contenir des clés.
import { z } from 'zod'
import { EQUIPES } from './equipes-types'

export const PorteeReglageSchema = z.enum(['partout', 'equipe', 'ici'])
export type PorteeReglage = z.infer<typeof PorteeReglageSchema>

const Valeur = z.union([z.string().max(100), z.boolean(), z.null()])

export const ChangementSchema = z.object({
  id: z.string().min(1).max(80),
  le: z.iso.datetime(),
  /** « en-cours » resté : coupure au milieu. « laisse » : modifié depuis par quelqu'un d'autre, on n'y touche plus. */
  etat: z.enum(['en-cours', 'fait', 'defait', 'laisse']),
  defaitLe: z.iso.datetime().optional(),
  nature: z.enum(['skill', 'extension-etat', 'extension-installee', 'connexion', 'outil', 'connexion-application', 'archive-skill', 'place-extensions']),
  /** Nom du skill, de la connexion, commande de l'outil, ou identifiant « nom@place-de-marché » de l'extension. Archive de skill : le skill ; le fichier est « <nom>.zip » dans `dossier`. Place d'extensions : son nom ; l'étagère est « etageres/<nom> » dans les données de l'application. */
  nom: z.string().min(1).max(200),
  portee: PorteeReglageSchema,
  /** Null quand la portée est « partout ». Propre à cet ordinateur. */
  dossier: z.string().nullable(),
  /** Place d'extensions : la liste « enabledPlugins » existait-elle avant (Claude Code la crée en ajoutant une place) ? */
  avant: Valeur,
  /** Connexion : empreinte de la configuration posée, jamais la configuration. Outil : version installée. Archive de skill : empreinte du fichier écrit. */
  apres: Valeur,
  /** Ce qui n'existait pas avant : à faire disparaître en défaisant, si plus rien d'autre ne s'y trouve. */
  fichierCree: z.boolean(),
  listeCreee: z.boolean(),
  dossierCree: z.boolean(),
  /** Mise en forme d'avant : Claude Code réécrit le fichier en installant et peut changer l'ordre des rubriques. */
  forme: z.object({ retrait: z.string().max(16), crlf: z.boolean(), bom: z.boolean(), finale: z.boolean(), rubriques: z.array(z.string().max(100)).max(200) }),
  /** Outil ou connexion ajouté par l'assistant guidé : le projet pour lequel il l'a été. */
  projetId: z.string().max(80).optional(),
  /** Outil posé par « Installer l'équipe » : l'équipe pour laquelle il l'a été, de quoi retirer l'équipe sans toucher au reste. */
  equipe: z.enum(EQUIPES).optional(),
  /** Connexion « vous seul ici » : le nom sous lequel Claude Code a noté le dossier. */
  cle: z.string().optional(),
  /** Outil : par où il a été installé, de quoi reconnaître que c'est toujours le même, et les dossiers que
   *  l'installation a ajoutés au PATH de la personne. */
  outil: z.object({ paquet: z.string().max(220), temoin: z.string().max(40).optional(), path: z.array(z.string().max(2000)).max(20).optional() }).optional(),
  /** Extensions installées en même temps parce que celle demandée en dépend. */
  dependances: z.array(z.string().max(200)).default([])
})
export type Changement = z.infer<typeof ChangementSchema>

export const ChangementsSchema = z.object({ version: z.literal(1), changements: z.array(ChangementSchema) })
export type Changements = z.infer<typeof ChangementsSchema>

export const changementsVides = (): Changements => ({ version: 1, changements: [] })
