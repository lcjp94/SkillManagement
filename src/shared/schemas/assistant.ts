// Ce que l'assistant guidé peut proposer : quel outil ou quelle connexion répond à un besoin ou à un service utilisé.
// Les identifiants renvoient aux deux listes vérifiées (outils.json, connexions.json).
import { z } from 'zod'
import assistantBrut from '../data/assistant.json'

const ServiceSchema = z.object({
  id: z.string().min(1),
  nom: z.string().min(1),
  outil: z.string().optional(),
  connexion: z.string().optional(),
  /** Une connexion qui ferait double emploi avec l'outil : elle est écartée, avec cette explication. */
  connexionInutile: z.string().optional()
})

const LienSchema = z
  .object({ besoin: z.string().min(1), outil: z.string().optional(), connexion: z.string().optional(), pourquoi: z.string().min(1) })
  .refine((l) => (l.outil === undefined) !== (l.connexion === undefined), 'Un outil ou une connexion, pas les deux')

export const CatalogueAssistantSchema = z.object({ services: z.array(ServiceSchema), besoins: z.array(LienSchema) })
export type CatalogueAssistant = z.infer<typeof CatalogueAssistantSchema>

let memo: CatalogueAssistant | undefined

export function getAssistant(): CatalogueAssistant {
  memo ??= CatalogueAssistantSchema.parse(assistantBrut)
  return memo
}
