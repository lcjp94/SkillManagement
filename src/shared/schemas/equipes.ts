// Les équipes : des lots d'éléments (skills, extensions, connexions, outils) relevés et vérifiés un à un.
// Cette étape ne fait que les décrire. Chaque membre est lié à un commit précis du dépôt, jamais à « la dernière version ».
import { z } from 'zod'
import equipesBrutes from '../data/equipes.json'
import { EQUIPES, NATURES, STATUTS, VOIES } from './equipes-types'

const Https = z.url({ protocol: /^https$/ })

const Analyse = z.object({ propres: z.number().int().min(0), aExaminer: z.number().int().min(0), refuses: z.number().int().min(0), illisibles: z.number().int().min(0) })

/** Où un logiciel tiers s'installe d'habitude : l'application ne le cherche qu'à ces endroits, sans rien parcourir d'autre. */
const Emplacement = z.object({ racine: z.enum(['programmes', 'local', 'accueil', 'disque']), prefixe: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9 ._-]{1,39}$/) })

/** Un logiciel dont le serveur dépend et que l'application ne pose pas : elle dit seulement s'il est là. */
const LogicielTiers = z.object({
  nom: z.string().min(1),
  payant: z.boolean().default(false),
  commandes: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/)).default([]),
  dossiers: z.array(Emplacement).default([])
})

/** Ce que l'on explique pour un élément à installer soi-même : rien de ceci n'est exécuté par l'application. */
const Guide = z.object({
  logiciels: z.array(LogicielTiers).default([]),
  etapes: z.array(z.string().min(1)).min(1),
  avertissements: z.array(z.string().min(1)).default([]),
  /** Commandes du guide d'origine, montrées telles quelles ; « {commit} » et « {version} » sont remplacés par ce qui a été vérifié. */
  commandes: z.array(z.string().min(1)).default([])
})

const MembreSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),
    equipe: z.enum(EQUIPES),
    nom: z.string().min(1),
    depot: Https.refine((u) => new URL(u).hostname === 'github.com', 'Depot GitHub attendu'),
    /** Le commit relevé à la vérification : 40 caractères, jamais une branche. */
    commit: z.string().regex(/^[0-9a-f]{40}$/),
    licence: z.string().min(1),
    nature: z.enum(NATURES),
    voie: z.enum(VOIES),
    statut: z.enum(STATUTS),
    /** Version exacte (3 nombres, éventuellement précédés d'un « v ») : « la dernière » ferait exécuter un code non relu. */
    version: z.string().regex(/^v?\d+\.\d+(\.\d+)?$/).optional(),
    paquet: z.string().min(1).optional(),
    /** Nom de la place d'extensions Claude Code : sert à retrouver l'extension sur le disque. */
    place: z.string().min(1).optional(),
    /** Le programme à chercher sur l'ordinateur pour savoir s'il est déjà là. */
    commande: z.string().regex(/^[a-z][a-z0-9-]*$/).optional(),
    /** Variables de clé attendues : l'application ne les saisit ni ne les lit jamais. */
    cles: z.array(z.string().regex(/^[A-Z][A-Z0-9_]*$/)).default([]),
    /** Fiche de `connexions.json` qui branche ce serveur à Claude Code (« semgrep mcp », par exemple). */
    connexion: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,49}$/).optional(),
    prerequis: z.array(z.string().min(1)).default([]),
    analyse: Analyse.optional(),
    guide: Guide.optional(),
    /** Fichiers qui accompagnent les skills (scripts, références) : l'analyse ne les couvre pas. */
    compagnons: z.number().int().min(0).optional(),
    remarque: z.string().min(1)
  })
  .superRefine((m, ctx) => {
    const exige = (ok: boolean, message: string) => !ok && ctx.addIssue({ code: 'custom', message: `${m.id} ${message}` })
    exige(m.voie !== 'npm' && m.voie !== 'uv' ? true : m.paquet !== undefined && m.version !== undefined && /^\d+\.\d+\.\d+$/.test(m.version), 'Paquet npm/uv : version exacte manquante')
    exige(m.voie !== 'plugin' || m.place !== undefined, 'Extension : place manquante')
    exige(m.statut !== 'retenu' || m.voie !== 'aucune', 'Membre retenu : voie requise')
    exige((m.statut === 'retenu-guide') === (m.guide !== undefined), 'Guide required for guided items, and only for them')
    exige(m.guide === undefined || !m.guide.commandes.some((c) => c.includes('{version}')) || m.version !== undefined, 'Guide uses the version placeholder without a version')
  })

const EquipeSchema = z.object({ id: z.enum(EQUIPES), nom: z.string().min(1), mission: z.string().min(1), avertissement: z.string().min(1).nullable() })

export const CatalogueEquipesSchema = z
  .object({ verifieLe: z.iso.date(), equipes: z.array(EquipeSchema), membres: z.array(MembreSchema) })
  .refine((c) => new Set(c.membres.map((m) => m.id)).size === c.membres.length, 'Membre en double')
  .refine((c) => c.equipes.length === EQUIPES.length && c.equipes.every((e) => EQUIPES.includes(e.id)), 'Equipes incompletes')
export type CatalogueEquipes = z.infer<typeof CatalogueEquipesSchema>
export type MembreEquipe = z.infer<typeof MembreSchema>
export type LogicielTiersEquipe = z.infer<typeof LogicielTiers>

let memo: CatalogueEquipes | undefined

export function getEquipes(): CatalogueEquipes {
  memo ??= CatalogueEquipesSchema.parse(equipesBrutes)
  return memo
}
