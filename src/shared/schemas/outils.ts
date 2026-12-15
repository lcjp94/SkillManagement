// La liste courte des outils proposés. Les identifiants ont été confrontés à la source de Microsoft ou à npm.
import { z } from 'zod'
import outilsBruts from '../data/outils.json'

const Https = z.url({ protocol: /^https$/ })

const Commun = {
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),
  nom: z.string().min(1),
  editeur: z.string().min(1),
  description: z.string().min(1),
  /** Le programme à chercher sur l'ordinateur pour savoir si l'outil est déjà là. */
  commande: z.string().regex(/^[a-z][a-z0-9-]*$/),
  licence: z.string().min(1),
  licenceUrl: Https,
  documentation: Https,
  /** La commande que la personne tapera elle-même pour relier l'outil à son compte. */
  connexion: z.string().optional()
}

const FicheSchema = z.discriminatedUnion('type', [
  // Pas de version : la source de Microsoft donne la version à jour, avec ses correctifs de sécurité.
  // « brew » : la formule Homebrew équivalente, utilisée sous macOS ; sans elle, l'outil n'y est pas proposé.
  z.object({
    ...Commun,
    type: z.literal('winget'),
    paquet: z.string().regex(/^[A-Za-z0-9][\w-]*(\.[\w+-]+)+$/),
    brew: z.string().regex(/^[a-z0-9][a-z0-9@._+-]*$/).optional()
  }),
  // Version exacte : « la dernière » ferait exécuter un code que personne n'a regardé
  z.object({
    ...Commun,
    type: z.literal('npm'),
    paquet: z.string().regex(/^(@[a-z0-9-]+\/)?[a-z0-9][a-z0-9.-]*$/),
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    nodeMinimum: z.string().regex(/^\d+(\.\d+)?$/)
  })
])
export type FicheOutil = z.infer<typeof FicheSchema>

export const CatalogueOutilsSchema = z
  .object({ verifieLe: z.iso.date(), entrees: z.array(FicheSchema) })
  .refine((c) => new Set(c.entrees.map((e) => e.id)).size === c.entrees.length, 'Outil en double')
export type CatalogueOutils = z.infer<typeof CatalogueOutilsSchema>

/** L'installateur de ce système pour cet outil, ou null s'il n'y est pas proposé. */
export function voieSur(f: FicheOutil, plateforme: string): { type: 'winget' | 'brew' | 'npm'; paquet: string } | null {
  if (f.type === 'npm') return { type: 'npm', paquet: f.paquet }
  if (plateforme === 'darwin') return f.brew ? { type: 'brew', paquet: f.brew } : null
  return { type: 'winget', paquet: f.paquet }
}

let memo: CatalogueOutils | undefined

export function getOutils(): CatalogueOutils {
  memo ??= CatalogueOutilsSchema.parse(outilsBruts)
  return memo
}
