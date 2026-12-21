// La liste courte des connexions proposées. Chaque fiche a été confrontée à la page officielle de son éditeur.
import { z } from 'zod'
import connexionsBrutes from '../data/connexions.json'
import { EQUIPES } from './equipes-types'

/** Nom donné à Claude Code : jamais de tiret en tête, il serait lu comme une option. */
export const NOM_CONNEXION = /^[a-z0-9][a-z0-9_-]{0,49}$/

/** Nom d'une variable d'environnement : majuscules, chiffres et tirets bas. */
export const NOM_VARIABLE = /^[A-Z][A-Z0-9_]{1,63}$/

const Commun = {
  id: z.string().regex(NOM_CONNEXION),
  nom: z.string().min(1),
  editeur: z.string().min(1),
  description: z.string().min(1),
  /** La personne devra se connecter à son compte chez l'éditeur, depuis Claude Code. */
  compte: z.boolean(),
  remarque: z.string().optional(),
  /** Variables d'environnement que le serveur lit (clés d'API). Jamais saisies ni lues ici : la configuration ne porte que « ${NOM} ». */
  cles: z.array(z.string().regex(NOM_VARIABLE)).default([]),
  /** Fiche réservée à une équipe : proposée depuis l'écran « Équipes », pas dans la liste générale. */
  equipe: z.enum(EQUIPES).optional(),
  documentation: z.url({ protocol: /^https$/ })
}

const FicheSchema = z.discriminatedUnion('type', [
  z.object({ ...Commun, type: z.literal('en-ligne'), url: z.url({ protocol: /^https$/ }) }),
  // La version est exacte : « la dernière » ferait exécuter un code que personne n'a regardé
  z.object({
    ...Commun,
    type: z.literal('programme'),
    paquet: z.string().regex(/^(@[a-z0-9-]+\/)?[a-z0-9][a-z0-9.-]*$/),
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    /** Version de Node.js qu'il demande : l'application Claude lance ces programmes avec celle de l'ordinateur. */
    nodeMinimum: z.string().regex(/^\d+\.\d+\.\d+$/).optional()
  }),
  // Lancé par « uvx » à la version exacte : rien de permanent n'est posé, retirer la connexion suffit
  z.object({
    ...Commun,
    type: z.literal('programme-python'),
    paquet: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    /** Programme du paquet à lancer, quand il porte un autre nom que le paquet. */
    commande: z.string().regex(/^[a-z0-9][a-z0-9_-]*$/).optional(),
    /** Arguments fixes de la commande (par exemple « mcp »). */
    args: z.array(z.string().regex(/^[a-z0-9][a-z0-9-]*$/)).max(4).default([]),
    python: z.string().regex(/^3\.\d+$/).optional()
  })
])
export type FicheConnexion = z.infer<typeof FicheSchema>

export const CatalogueConnexionsSchema = z
  .object({ verifieLe: z.iso.date(), entrees: z.array(FicheSchema) })
  .refine((c) => new Set(c.entrees.map((e) => e.id)).size === c.entrees.length, 'Connexion en double')
export type CatalogueConnexions = z.infer<typeof CatalogueConnexionsSchema>

let memo: CatalogueConnexions | undefined

export function getConnexions(): CatalogueConnexions {
  memo ??= CatalogueConnexionsSchema.parse(connexionsBrutes)
  return memo
}
