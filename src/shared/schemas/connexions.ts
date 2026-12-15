// La liste courte des connexions proposées. Chaque fiche a été confrontée à la page officielle de son éditeur.
import { z } from 'zod'
import connexionsBrutes from '../data/connexions.json'

/** Nom donné à Claude Code : jamais de tiret en tête, il serait lu comme une option. */
export const NOM_CONNEXION = /^[a-z0-9][a-z0-9_-]{0,49}$/

const Commun = {
  id: z.string().regex(NOM_CONNEXION),
  nom: z.string().min(1),
  editeur: z.string().min(1),
  description: z.string().min(1),
  /** La personne devra se connecter à son compte chez l'éditeur, depuis Claude Code. */
  compte: z.boolean(),
  remarque: z.string().optional(),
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
