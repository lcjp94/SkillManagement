import { z } from 'zod'
import { CHOIX_LANGUE } from '../i18n'

// Réglages non secrets (settings.json). Les clés d'API ne sont jamais ici : elles vont dans secrets.bin, chiffrées.
export const ReglagesStockesSchema = z.object({
  version: z.literal(1),
  theme: z.enum(['auto', 'clair', 'sombre']),
  /** Langue de l'interface : « auto » suit celle du système. */
  langue: z.enum(CHOIX_LANGUE).optional(),
  ia: z.object({ fournisseur: z.string(), adresse: z.string().optional(), modele: z.string(), consentement: z.boolean().optional() }).optional(),
  /** Dépôts GitHub ajoutés par la personne, en plus des sources par défaut. */
  sources: z.array(z.string()).max(10).optional(),
  /** Accord pour lire les journaux de Claude Code et mesurer la consommation. */
  mesure: z.boolean().optional(),
  /** Vérifier à l'ouverture si les skills importés ont une nouvelle version (elle ne fait que signaler). Désactivée par défaut. */
  verifierSkillsAuto: z.boolean().optional(),
  /** Résultat de la dernière vérification des skills importés. */
  verificationSkills: z
    .object({ verifieLe: z.string(), etats: z.record(z.string(), z.enum(['a-jour', 'modifie', 'supprime', 'inaccessible', 'fige'])) })
    .optional()
})
export type ReglagesStockes = z.infer<typeof ReglagesStockesSchema>
