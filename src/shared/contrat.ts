// Contrat IPC entre l'interface et le processus principal : pour chaque canal, le schéma de l'entrée et de la sortie.
// L'interface n'envoie jamais de chemin à ouvrir ni de contenu à écrire : elle désigne des projets, des assistants
// et des skills par leur identifiant, et le processus principal retrouve le reste.
import { z } from 'zod'
import { CHOIX_LANGUE, type Langue } from './i18n'
import { PorteeReglageSchema } from './schemas/changements'
import { EQUIPES, NATURES, STATUTS, VOIES } from './schemas/equipes-types'
import { AssistantIdSchema, LevelIdSchema, SlugSchema } from './schemas/catalog'
import { ProfileSchema, ProjectSchema } from './schemas/state'

export const AppInfoSchema = z.object({
  nom: z.string(),
  version: z.string(),
  plateforme: z.string(),
  /** Installations coupées par un arrêt brutal, remises en ordre au démarrage. */
  reprises: z.number().int().nonnegative(),
  /** Analyse approfondie facultative (outil externe), présente seulement s'il est installé sur l'ordinateur. */
  analyseApprofondie: z.object({ disponible: z.boolean(), version: z.string().optional() })
})
export type AppInfo = z.infer<typeof AppInfoSchema>

const Vide = z.undefined()
const Rien = z.void()
const Id = z.string().min(1).max(80)
const Slugs = z.array(SlugSchema).max(500)
const Analyse = z.enum(['clean', 'warning', 'danger'])

// --- Référentiels et catalogue -----------------------------------------------------------------

/** D'où vient un skill importé : de quoi le retrouver et savoir quelle version on a. Absent pour un skill intégré ou rédigé ici. */
export const ProvenanceVueSchema = z.object({
  repo: z.string(),
  path: z.string(),
  /** Lien permanent vers le fichier, à la version importée (ou à la version courante si elle est inconnue). */
  url: z.string(),
  commit: z.string().optional(),
  /** `null` : le dépôt ne déclare aucune licence ; absent : non relevée. */
  licence: z.string().nullable().optional(),
  version: z.string().optional(),
  importeLe: z.string().optional(),
  misAJourLe: z.string().optional()
})
export type ProvenanceVue = z.infer<typeof ProvenanceVueSchema>

export const SkillVueSchema = z.object({
  slug: SlugSchema,
  name: z.string(),
  description: z.string(),
  category: z.string(),
  tags: z.array(z.string()),
  tokenEstimate: z.number(),
  source: z.enum(['integre', 'genere', 'importe']),
  analyse: Analyse,
  environments: z.array(AssistantIdSchema),
  levels: z.array(LevelIdSchema),
  /** Titres du texte du skill (cinq au plus) : ce qu'il contient, pour l'info-bulle. */
  sections: z.array(z.string()),
  provenance: ProvenanceVueSchema.optional()
})
export type SkillVue = z.infer<typeof SkillVueSchema>

export const ReferentielsSchema = z.object({
  assistants: z.array(z.object({ id: AssistantIdSchema, libelle: z.string(), description: z.string(), verifie: z.boolean() })),
  natures: z.array(z.object({ id: z.string(), name: z.string(), icon: z.string(), description: z.string() })),
  niveaux: z.array(z.object({ id: LevelIdSchema, libelle: z.string(), description: z.string() })),
  objectifs: z.array(z.object({ id: z.string(), libelle: z.string() })),
  besoins: z.array(z.object({ id: z.string(), libelle: z.string(), description: z.string() })),
  /** Services qu'on peut déclarer utiliser, pour l'assistant guidé. */
  services: z.array(z.object({ id: z.string(), nom: z.string() })),
  categories: z.array(z.string()),
  gabarits: z.array(z.object({ id: z.string(), libelle: z.string(), dossiers: z.array(z.string()) }))
})
export type Referentiels = z.infer<typeof ReferentielsSchema>

export const ElementConseilVueSchema = z.object({
  skill: SkillVueSchema,
  score: z.number(),
  raisons: z.array(z.string()),
  besoins: z.array(z.string())
})
export type ElementConseilVue = z.infer<typeof ElementConseilVueSchema>

export const ConseilVueSchema = z.object({
  items: z.array(ElementConseilVueSchema),
  totalTokens: z.number(),
  tokenBudget: z.number(),
  maxSkills: z.number()
})

export const CouvertureVueSchema = z.object({
  besoin: z.string(),
  libelle: z.string(),
  retenus: z.array(SlugSchema),
  disponibles: z.array(SlugSchema),
  lacune: z.boolean(),
  manque: z.number()
})
export type CouvertureVue = z.infer<typeof CouvertureVueSchema>

/** Où en est un skill importé par rapport à son dépôt. « modifie » : le dépôt a une autre version que la nôtre. */
export const EtatMajSkillSchema = z.enum(['a-jour', 'modifie', 'supprime', 'inaccessible', 'fige'])
export type EtatMajSkill = z.infer<typeof EtatMajSkillSchema>

export const BibliothequeSkillSchema = SkillVueSchema.extend({
  selectionneDans: z.array(z.object({ id: Id, nom: z.string() })),
  installe: z.boolean(),
  /** La personne ne veut plus de proposition de mise à jour pour ce skill. */
  fige: z.boolean(),
  /** Une version précédente est gardée : on peut y revenir. */
  precedente: z.boolean(),
  /** Résultat de la dernière vérification (absent : jamais vérifié). */
  verification: EtatMajSkillSchema.optional()
})
export type BibliothequeSkill = z.infer<typeof BibliothequeSkillSchema>

// --- Projets -------------------------------------------------------------------------------------

export const EtatProjetSchema = z.object({
  type: z.enum(['jamais', 'a-jour', 'a-installer']),
  /** Skills à écrire : ceux qui manquent, et ceux qui sont installés dans une version plus ancienne. */
  nombre: z.number().int().nonnegative(),
  /** Parmi eux, ceux qui sont déjà installés mais pas dans leur version actuelle. */
  misesAJour: z.number().int().nonnegative()
})
export type EtatProjet = z.infer<typeof EtatProjetSchema>

export const ProjetCarteSchema = z.object({
  projet: ProjectSchema,
  etat: EtatProjetSchema,
  selectionnes: z.number().int(),
  installes: z.number().int(),
  besoinsLibelles: z.array(z.string())
})
export type ProjetCarte = z.infer<typeof ProjetCarteSchema>

export const SkillProjetVueSchema = SkillVueSchema.extend({
  origine: z.enum(['recommande', 'manuel', 'ia', 'importe']),
  ecarte: z.boolean(),
  pour: z.array(z.string()),
  introuvable: z.boolean()
})
export type SkillProjetVue = z.infer<typeof SkillProjetVueSchema>

export const DeploiementVueSchema = z.object({
  assistant: AssistantIdSchema,
  libelle: z.string(),
  description: z.string(),
  dossier: z.string().nullable(),
  /** Installation pour tous les projets (et non dans un dossier) : possible, et choisie. */
  peutPartout: z.boolean(),
  partout: z.boolean(),
  installes: z.array(z.object({ slug: SlugSchema, etat: z.enum(['installe', 'modifie']) })),
  aInstaller: z.array(SlugSchema),
  /** Installés dans ce dossier, mais dans une version plus ancienne que celle du skill aujourd'hui. */
  misesAJour: z.array(SlugSchema),
  /** Texte du bouton d'installation : « Installer 3 nouveaux skills », « Tout est déjà installé »… */
  libelleInstaller: z.string(),
  /** Dernière installation de cet assistant dans ce dossier ; annulable seulement si aucune plus récente n'existe dans le dossier. */
  derniere: z.object({ id: z.string(), creeLe: z.string(), annulable: z.boolean() }).nullable()
})
export type DeploiementVue = z.infer<typeof DeploiementVueSchema>

export const FicheProjetSchema = z.object({
  projet: ProjectSchema,
  etat: EtatProjetSchema,
  skills: z.array(SkillProjetVueSchema),
  couvertures: z.array(CouvertureVueSchema),
  deploiements: z.array(DeploiementVueSchema),
  chevauchements: z.array(z.string()),
  arborescence: z.object({ dossiers: z.array(z.string()), octets: z.number(), installee: z.object({ id: z.string(), creeLe: z.string() }).nullable() })
})
export type FicheProjet = z.infer<typeof FicheProjetSchema>

export const ChangementsVueSchema = z.object({
  ajouts: z.array(ElementConseilVueSchema),
  retraits: z.array(z.object({ slug: SlugSchema, name: z.string(), raison: z.string() }))
})
export type ChangementsVue = z.infer<typeof ChangementsVueSchema>

export const BrouillonProjetSchema = z.object({
  besoins: z.array(z.string()).max(32),
  autreBesoin: z.string().max(300).optional(),
  assistants: z.array(AssistantIdSchema),
  metier: z.string().optional(),
  aisance: LevelIdSchema.optional(),
  /** Assistant guidé (Claude Code) : services déjà utilisés, et dossier choisi avec le sélecteur. */
  services: z.array(z.string().max(40)).max(20).optional(),
  dossier: z.string().max(1000).optional()
})
export type BrouillonProjet = z.infer<typeof BrouillonProjetSchema>

export const ElementEquipementSchema = z.object({
  genre: z.enum(['outil', 'connexion']),
  id: z.string(),
  nom: z.string(),
  editeur: z.string(),
  pourquoi: z.string(),
  /** Ajouté seulement parce qu'un autre élément en a besoin. */
  prerequis: z.boolean(),
  documentation: z.string(),
  licence: z.string().optional(),
  licenceUrl: z.string().optional(),
  /** Il faudra le relier à un compte. */
  compte: z.boolean(),
  enLigne: z.boolean(),
  remarque: z.string().nullable(),
  /** Un autre élément à installer avant celui-ci. */
  requiert: z.string().optional()
})
export type ElementEquipement = z.infer<typeof ElementEquipementSchema>

export const ServeurApplicationSchema = z.object({
  id: z.string(),
  nom: z.string(),
  editeur: z.string(),
  description: z.string(),
  destination: z.string(),
  remarque: z.string().nullable(),
  documentation: z.string(),
  dejaLa: z.boolean(),
  /** Le changement par lequel l'application l'a ajouté, pour le retirer. */
  changementId: z.string().nullable(),
  /** Ce qui manque pour qu'il se lance, ou null. */
  manque: z.string().nullable()
})
export type ServeurApplication = z.infer<typeof ServeurApplicationSchema>

export const ArchivePrepareeSchema = z.object({
  id: z.string(),
  slug: z.string(),
  nom: z.string(),
  fichier: z.string(),
  dossier: z.string(),
  le: z.string(),
  /** Le fichier est toujours dans ce dossier. */
  present: z.boolean()
})
export type ArchivePreparee = z.infer<typeof ArchivePrepareeSchema>

export const PropositionProjetSchema = z.object({
  conseil: ConseilVueSchema,
  couvertures: z.array(CouvertureVueSchema),
  /** Skills qui répondent aux besoins mais ne sont pas proposés. */
  skillsEcartes: z.array(z.object({ name: z.string(), raison: z.string() })),
  /** Outils et connexions : seulement quand Claude Code fait partie des assistants. */
  equipement: z
    .object({
      claudeCode: z.boolean(),
      elements: z.array(ElementEquipementSchema),
      ecartes: z.array(z.object({ genre: z.enum(['outil', 'connexion']), nom: z.string(), raison: z.string() }))
    })
    .nullable(),
  arborescence: z.object({ gabarit: z.string(), dossiers: z.array(z.string()), octets: z.number() })
})

// --- Écriture sur le disque ----------------------------------------------------------------------

const ProblemeSchema = z.object({ severity: z.enum(['high', 'medium', 'low']), category: z.string(), message: z.string(), excerpt: z.string().optional() })

export const ApercuSchema = z.object({
  racine: z.string(),
  lignes: z.array(z.object({ chemin: z.string(), action: z.enum(['create', 'modify', 'unchanged']), skills: z.array(z.string()), ecrase: z.boolean(), avertissement: z.string().optional() })),
  dossiersACreer: z.array(z.string()),
  refus: z.array(z.object({ slug: z.string(), raison: z.string(), problemes: z.array(ProblemeSchema).optional() })),
  aConfirmer: z.array(z.object({ slug: z.string(), problemes: z.array(ProblemeSchema) })),
  ecrasements: z.array(z.string()),
  avertissements: z.array(z.string()),
  octets: z.number(),
  nombreSkills: z.number(),
  arbre: z.string()
})
export type ApercuVue = z.infer<typeof ApercuSchema>

export const ChoixSkillsSchema = z.object({ aEcrire: z.array(z.string()), dejaInstalles: z.array(z.string()), misesAJour: z.array(z.string()), libelle: z.string() })

export const DemandeDeploiementSchema = z.object({
  projetId: Id,
  assistant: AssistantIdSchema,
  /** Dossier choisi avec le sélecteur ; absent = dossier déjà mémorisé pour ce projet. */
  racine: z.string().max(1000).optional(),
  reinstaller: Slugs.optional(),
  tout: z.boolean().optional(),
  avertissementsConfirmes: Slugs.optional(),
  ecrasementsConfirmes: z.array(z.string().max(400)).max(1000).optional(),
  /** Lance l'analyse approfondie (si disponible) sur les skills à écrire. */
  analyseApprofondie: z.boolean().optional()
})

export const ApprofondieVueSchema = z.object({
  disponible: z.boolean(),
  executee: z.boolean(),
  /** Skills pour lesquels l'analyse n'a pas pu se terminer (elle n'est jamais bloquante). */
  erreurs: z.array(z.string())
})
export type ApprofondieVue = z.infer<typeof ApprofondieVueSchema>

export const ApercuDeploiementSchema = z.object({
  choix: ChoixSkillsSchema,
  apercu: ApercuSchema,
  chevauchements: z.array(z.string()),
  dossier: z.string(),
  approfondie: ApprofondieVueSchema
})

export const ResultatApplicationSchema = ApercuDeploiementSchema.extend({
  statut: z.enum(['applique', 'confirmation-requise', 'rien-a-faire']),
  id: z.string().optional()
})

export const RapportRetraitSchema = z.object({
  retires: z.array(z.string()),
  restaures: z.array(z.string()),
  conserves: z.array(z.object({ chemin: z.string(), raison: z.string() })),
  dossiersRetires: z.array(z.string())
})
export type RapportRetraitVue = z.infer<typeof RapportRetraitSchema>

export const HistoriqueSchema = z.array(
  z.object({
    id: z.string(),
    creeLe: z.string(),
    cible: z.string(),
    libelleCible: z.string(),
    dossier: z.string(),
    etat: z.enum(['termine', 'annule', 'en-cours']),
    nbFichiers: z.number(),
    nbSkills: z.number(),
    retires: z.number(),
    annuleLe: z.string().optional()
  })
)
export type HistoriqueVue = z.infer<typeof HistoriqueSchema>

export const DemandeArborescenceSchema = z.object({
  projetId: Id,
  racine: z.string().max(1000).optional(),
  gabarit: z.string().max(64),
  extras: z.array(z.string().max(64)).max(50),
  readme: z.boolean()
})

export const ApercuArborescenceSchema = z.object({ apercu: ApercuSchema, dossier: z.string() })

// --- Import et export ----------------------------------------------------------------------------

export const AnalyseImportVueSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(false), erreur: z.string() }),
  z.object({
    ok: z.literal(true),
    jeton: z.string(),
    nom: z.string(),
    nbSkills: z.number(),
    aConfirmer: z.array(z.object({ slug: z.string(), name: z.string(), problemes: z.array(ProblemeSchema) })),
    refuses: z.array(z.object({ slug: z.string(), raison: z.string() })),
    inconnus: z.array(z.string()),
    besoinsInconnus: z.array(z.string())
  })
])
export type AnalyseImportVue = z.infer<typeof AnalyseImportVueSchema>

// --- Réglages ------------------------------------------------------------------------------------

export const ReglagesSchema = z.object({ theme: z.enum(['auto', 'clair', 'sombre']), langue: z.enum(CHOIX_LANGUE) })
export type Reglages = z.infer<typeof ReglagesSchema>

// --- IA facultative ------------------------------------------------------------------------------

export const FournisseurVueSchema = z.object({
  id: z.string(),
  libelle: z.string(),
  adresse: z.string(),
  modele: z.string(),
  cle: z.enum(['oui', 'non', 'selon']),
  lien: z.string(),
  note: z.string().optional(),
  /** Texte à accepter avant d'enregistrer ce service (il envoie la demande à des tiers qu'il choisit). */
  consentement: z.string().optional(),
  local: z.boolean()
})

export const IaEtatSchema = z.object({
  fournisseurs: z.array(FournisseurVueSchema),
  /** Le choix enregistré. La clé n'est jamais renvoyée : seulement le fait qu'elle existe. */
  choix: z.object({ fournisseur: z.string(), adresse: z.string(), modele: z.string(), cleEnregistree: z.boolean(), consentement: z.boolean() }).nullable(),
  /** Vrai si une rédaction est possible : un service choisi et, s'il en demande une, une clé enregistrée. */
  configure: z.boolean(),
  stockageSecurise: z.boolean()
})
export type IaEtat = z.infer<typeof IaEtatSchema>

export const IaReglageSchema = z.object({
  fournisseur: z.string().max(32),
  adresse: z.string().max(300).optional(),
  modele: z.string().max(200),
  cle: z.string().max(4096).optional(),
  /** Consentement donné pour un service qui envoie la demande à des tiers. */
  consentement: z.boolean().optional()
})

export const RedactionVueSchema = z.object({
  etat: z.enum(['en-cours', 'termine', 'erreur', 'annule']),
  texte: z.string(),
  erreur: z.string().optional(),
  skill: z.object({ slug: SlugSchema, name: z.string(), description: z.string(), corps: z.string() }).optional()
})
export type RedactionVue = z.infer<typeof RedactionVueSchema>

export const AnalyseSkillVueSchema = z.object({
  analyse: Analyse,
  problemes: z.array(ProblemeSchema),
  approfondie: z.object({
    disponible: z.boolean(),
    executee: z.boolean(),
    statut: Analyse.optional(),
    problemes: z.array(ProblemeSchema),
    erreur: z.string().optional()
  })
})
export type AnalyseSkillVue = z.infer<typeof AnalyseSkillVueSchema>

export const NouveauSkillSchema = z.object({
  slug: SlugSchema.optional(),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(1024),
  content: z.string().min(1).max(100_000)
})

// --- Sources en ligne ----------------------------------------------------------------------------

export const ReferenceSkillSchema = z.object({ repo: z.string().max(200), path: z.string().max(300), ref: z.string().regex(/^[A-Za-z0-9._-]{1,100}$/).optional() })

export const VerificationSkillVueSchema = z.object({ slug: SlugSchema, name: z.string(), repo: z.string(), etat: EtatMajSkillSchema, message: z.string().optional() })
export const MisesAJourSkillsVueSchema = z.object({
  /** Date de la dernière vérification (null : jamais). */
  verifieLe: z.string().nullable(),
  /** La vérification automatique à l'ouverture est-elle activée ? Désactivée par défaut. */
  auto: z.boolean(),
  etats: z.record(SlugSchema, EtatMajSkillSchema)
})
export type MisesAJourSkillsVue = z.infer<typeof MisesAJourSkillsVueSchema>

const VersionDistanteVueSchema = z.object({
  commit: z.string().optional(),
  version: z.string().optional(),
  licence: z.string().nullable().optional(),
  date: z.string().optional()
})
export const ApercuMiseAJourVueSchema = z.object({
  slug: SlugSchema,
  name: z.string(),
  /** Le dépôt a exactement la même version que la nôtre. */
  identique: z.boolean(),
  actuelle: VersionDistanteVueSchema,
  nouvelle: VersionDistanteVueSchema,
  /** La licence déclarée par le dépôt n'est plus celle de l'import. */
  licenceChangee: z.boolean(),
  analyse: AnalyseSkillVueSchema,
  ajoutees: z.number().int(),
  retirees: z.number().int(),
  lignes: z.array(z.object({ type: z.enum(['+', '-', ' ']), texte: z.string() })),
  tronque: z.boolean()
})
export type ApercuMiseAJourVue = z.infer<typeof ApercuMiseAJourVueSchema>

export const SkillDistantVueSchema = ReferenceSkillSchema.extend({ name: z.string(), description: z.string(), url: z.string() })
export type SkillDistantVue = z.infer<typeof SkillDistantVueSchema>

export const ApercuImportVueSchema = z.object({
  name: z.string(),
  slug: SlugSchema,
  description: z.string(),
  extrait: z.string(),
  url: z.string(),
  licence: z.string().nullable(),
  analyse: AnalyseSkillVueSchema,
  dejaImporte: z.object({ slug: SlugSchema, identique: z.boolean() }).nullable()
})
export type ApercuImportVue = z.infer<typeof ApercuImportVueSchema>

// --- Mises à jour de l'application ----------------------------------------------------------------

export const MiseAJourVueSchema = z.object({
  statut: z.enum(['inactive', 'aucune-source', 'a-verifier', 'a-jour', 'disponible', 'telechargement', 'pret', 'erreur']),
  version: z.string().optional(),
  progression: z.number().min(0).max(100).optional(),
  message: z.string().optional()
})
export type MiseAJourVue = z.infer<typeof MiseAJourVueSchema>

// --- État des lieux ------------------------------------------------------------------------------
// Ce qui est installé pour Claude Code et l'application Claude. Aucune valeur de clé ne figure dans ces données.

const PorteeSchema = z.enum(['partout', 'equipe', 'ici', 'compte'])
const PorteeDisqueSchema = z.enum(['partout', 'equipe', 'ici'])
const ConnexionDecriteSchema = z.object({ nom: z.string(), genre: z.enum(['programme', 'en-ligne']), cible: z.string(), cleEnClair: z.boolean() })

export const InventaireVueSchema = z.object({
  luLe: z.string(),
  dossier: z.string().nullable(),
  claudeCode: z.array(z.object({ origine: z.enum(['commande', 'application']), version: z.string().nullable() })),
  skills: z.array(
    z.object({
      nom: z.string(),
      description: z.string(),
      portee: PorteeSchema,
      sommeil: z.enum(['actif', 'nom-seul', 'sur-demande', 'eteint']),
      /** Le sommeil vient d'un réglage (on peut le lever), pas du skill lui-même. */
      sommeilRegle: z.boolean(),
      pose: z.boolean(),
      masque: z.boolean()
    })
  ),
  extensions: z.array(z.object({ nom: z.string(), marche: z.string(), version: z.string(), portee: PorteeSchema, active: z.boolean(), skills: z.number(), connexions: z.number() })),
  extensionsPartielles: z.boolean(),
  connexions: z.array(ConnexionDecriteSchema.extend({ portee: PorteeDisqueSchema, etat: z.enum(['active', 'en-sommeil', 'a-approuver', 'refusee']), remplacee: z.boolean() })),
  consignes: z.array(z.object({ chemin: z.string(), portee: PorteeDisqueSchema, lignes: z.number(), octets: z.number() })),
  protections: z.array(z.object({ portee: PorteeSchema, regle: z.string() })),
  autorisations: z.number(),
  automatismes: z.array(z.object({ portee: PorteeSchema, evenement: z.string(), nombre: z.number() })),
  barreEtat: z.boolean(),
  outils: z.array(z.object({ nom: z.string(), present: z.boolean() })),
  application: z.object({ presente: z.boolean(), connexions: z.array(ConnexionDecriteSchema) }),
  attention: z.array(z.object({ sujet: z.enum(['sans-demande', 'cle-en-clair', 'skill-masque', 'consigne-longue']), nom: z.string(), lignes: z.number().optional() })),
  /** Fichiers présents mais illisibles : leur contenu manque à l'état des lieux. */
  illisibles: z.array(z.string())
})
export type InventaireVue = z.infer<typeof InventaireVueSchema>

/** Le dossier examiné : aucun, celui choisi avec le sélecteur, ou celui d'un projet. Jamais un chemin. */
export const DossierInventaireSchema = z.union([z.literal('aucun'), z.literal('choisi'), z.object({ projetId: Id })])
export type DossierInventaire = z.infer<typeof DossierInventaireSchema>

// --- Consommation --------------------------------------------------------------------------------
// Chiffres relevés dans les journaux de Claude Code, avec l'accord de la personne. Aucun texte de conversation.

export const PeriodeMesureSchema = z.enum(['jour', 'semaine', 'mois'])
export type PeriodeMesure = z.infer<typeof PeriodeMesureSchema>

const VolumeSchema = z.object({ nouveaux: z.number(), relus: z.number(), misEnCache: z.number(), produits: z.number(), requetes: z.number() })

const MesureDonneesSchema = z.object({
  luLe: z.string(),
  periode: PeriodeMesureSchema,
  depuis: z.string(),
  /** Date de la plus ancienne requête connue : avant elle, rien n'a été mesuré. */
  historiqueDepuis: z.string().nullable(),
  totaux: VolumeSchema.extend({ sessions: z.number() }),
  jours: z.array(VolumeSchema.extend({ jour: z.string() })),
  projets: z.array(z.object({ cle: z.string(), nom: z.string(), chemin: z.string(), sessions: z.number(), total: z.number(), produits: z.number() })),
  modeles: z.array(z.object({ nom: z.string(), total: z.number(), produits: z.number(), requetes: z.number() })),
  sessionsLourdes: z.array(z.object({ debut: z.string(), projet: z.string(), requetes: z.number(), taille: z.number(), total: z.number() })),
  /** Null : Claude Code n'a fourni aucun coût pour la période. Ce n'est pas zéro. */
  cout: z.object({ usd: z.number(), sessions: z.number() }).nullable(),
  /** Null : aucun relevé. Une valeur null : le relevé est trop ancien pour sa fenêtre. */
  quotas: z.object({ releveLe: z.string(), cinqHeures: z.number().nullable(), septJours: z.number().nullable() }).nullable(),
  limitesAtteintes: z.number(),
  skills: z.array(z.object({ nom: z.string(), sessions: z.number() })),
  connexions: z.array(z.object({ nom: z.string(), appels: z.number() })),
  /** Installés mais sans trace dans la période ; vide quand un seul projet est affiché. */
  dormants: z.array(z.object({ genre: z.enum(['skill', 'connexion']), nom: z.string() })),
  conseils: z.array(
    z.object({ sujet: z.enum(['limite-atteinte', 'conversations-longues', 'consigne-longue', 'sans-trace']), valeur: z.number(), nom: z.string().optional(), requetes: z.number().optional() })
  ),
  /** Journaux présents mais illisibles : les totaux sont alors incomplets. */
  illisibles: z.number()
})
export type MesureDonnees = z.infer<typeof MesureDonneesSchema>

export const MesureVueSchema = z.discriminatedUnion('accord', [z.object({ accord: z.literal(false) }), MesureDonneesSchema.extend({ accord: z.literal(true) })])
export type MesureVue = z.infer<typeof MesureVueSchema>

// --- Changements dans la configuration de Claude Code -------------------------------------------------

/** « partout » : tous les projets ; « ici » : le dossier examiné, pour vous seul. */
const OuSchema = z.enum(['partout', 'ici'])
const Message = z.object({ message: z.string().nullable() })

export const ChangementVueSchema = z.object({
  id: z.string(),
  le: z.string(),
  nature: z.enum(['skill', 'extension-etat', 'extension-installee', 'connexion', 'outil', 'connexion-application', 'archive-skill', 'place-extensions']),
  nom: z.string(),
  portee: PorteeReglageSchema,
  dossier: z.string().nullable(),
  etat: z.enum(['en-cours', 'fait', 'defait', 'laisse']),
  apres: z.union([z.string(), z.boolean(), z.null()])
})
export type ChangementVue = z.infer<typeof ChangementVueSchema>

export const BilanSchema = z.object({ defaits: z.number(), laisses: z.array(z.object({ nom: z.string(), raison: z.string() })) })
export type Bilan = z.infer<typeof BilanSchema>

export const ExtensionProposeeSchema = z.object({
  id: z.string(),
  nom: z.string(),
  description: z.string(),
  /** Dépôt d'où vient le code. */
  source: z.string(),
  version: z.string(),
  installations: z.number().nullable()
})
export type ExtensionProposee = z.infer<typeof ExtensionProposeeSchema>

// --- Connexions à des services --------------------------------------------------------------------

export const EtatVerificationSchema = z.enum(['repond', 'compte-a-connecter', 'en-panne', 'a-approuver', 'non-verifie'])
export type EtatVerification = z.infer<typeof EtatVerificationSchema>

export const ConnexionProposeeSchema = z.object({
  id: z.string(),
  nom: z.string(),
  editeur: z.string(),
  description: z.string(),
  /** Hôte du service, ou programme et version exacte. */
  destination: z.string(),
  enLigne: z.boolean(),
  compte: z.boolean(),
  remarque: z.string().nullable(),
  documentation: z.string(),
  dejaLa: z.boolean()
})
export type ConnexionProposee = z.infer<typeof ConnexionProposeeSchema>

// --- Outils de l'ordinateur -----------------------------------------------------------------------

export const OutilProposeSchema = z.object({
  id: z.string(),
  nom: z.string(),
  editeur: z.string(),
  description: z.string(),
  commande: z.string(),
  avec: z.enum(['winget', 'brew', 'npm', 'uv']),
  paquet: z.string(),
  licence: z.string(),
  licenceUrl: z.string(),
  documentation: z.string(),
  dejaLa: z.boolean(),
  /** Ce qu'il faut ajouter avant, ou null. */
  manque: z.string().nullable()
})
export type OutilPropose = z.infer<typeof OutilProposeSchema>

// --- Équipes ---------------------------------------------------------------------------------------

export const MembreVueSchema = z.object({
  id: z.string(),
  nom: z.string(),
  nature: z.enum(NATURES),
  voie: z.enum(VOIES),
  statut: z.enum(STATUTS),
  depot: z.string(),
  commit: z.string(),
  licence: z.string(),
  version: z.string().nullable(),
  paquet: z.string().nullable(),
  cles: z.array(z.string()),
  prerequis: z.array(z.string()),
  analyse: z.object({ propres: z.number(), aExaminer: z.number(), refuses: z.number(), illisibles: z.number() }).nullable(),
  compagnons: z.number().nullable(),
  remarque: z.string(),
  /** Relu sur l'ordinateur ; « non-releve » quand l'application n'a aucun moyen sûr de le savoir. */
  etat: z.enum(['present', 'absent', 'non-releve']),
  /** Vrai si un guide d'installation existe pour cet élément. */
  aUnGuide: z.boolean()
})
export type MembreVue = z.infer<typeof MembreVueSchema>

/** Le guide d'un élément à installer soi-même : ce qui est déjà là sur l'ordinateur, les étapes, ce qu'il faut savoir avant. */
export const GuideMembreSchema = z.object({
  membre: z.string(),
  nom: z.string(),
  logiciels: z.array(z.object({ nom: z.string(), payant: z.boolean(), etat: z.enum(['present', 'non-trouve', 'non-releve']) })),
  etapes: z.array(z.string()),
  avertissements: z.array(z.string()),
  /** Clés que le serveur lit : seule leur présence est connue, jamais leur valeur. */
  cles: z.array(z.object({ nom: z.string(), definie: z.boolean() })),
  commandes: z.array(z.string()),
  /** Le guide d'origine, tel qu'il était au commit relevé. */
  lien: z.string()
})
export type GuideMembre = z.infer<typeof GuideMembreSchema>

export const EquipeVueSchema = z.object({ id: z.enum(EQUIPES), nom: z.string(), mission: z.string(), avertissement: z.string().nullable(), retirables: z.number(), membres: z.array(MembreVueSchema) })
export type EquipeVue = z.infer<typeof EquipeVueSchema>

/** Un skill d'une collection d'équipe, avec le verdict de la pré-analyse faite sur le fichier du commit relevé. */
const EtapeEquipeSchema = z.object({
  membre: z.string(),
  nom: z.string(),
  /** Ce que l'application sait en faire : « outil » se pose en un clic ; « skills » se choisit ; le reste n'est pas posé par ce bouton. */
  action: z.enum(['outil', 'skills', 'plugin', 'connexion', 'guide', 'lien', 'a-decider']),
  etat: z.enum(['a-poser', 'deja-la', 'pose', 'pas-ici']),
  detail: z.string().nullable(),
  /** Ce qu'il faut poser avant lui (uv, Node.js). */
  manque: z.string().nullable(),
  /** Clés que le serveur lit : seule leur présence est connue, jamais leur valeur. */
  cles: z.array(z.object({ nom: z.string(), definie: z.boolean() })),
  importes: z.number()
})
export const ApercuEquipeSchema = z.object({
  equipe: z.enum(EQUIPES),
  nom: z.string(),
  avertissement: z.string().nullable(),
  etapes: z.array(EtapeEquipeSchema),
  aPoser: z.number(),
  avant: z.array(z.string()),
  /** Ce que « Retirer l'équipe » défairait : outils posés pour elle et skills qu'elle a fait importer. */
  retirables: z.number()
})
export type ApercuEquipe = z.infer<typeof ApercuEquipeSchema>

export const SkillEquipeVueSchema = z.object({
  path: z.string(),
  name: z.string(),
  description: z.string(),
  verdict: z.enum(['clean', 'warning', 'danger', 'illisible']),
  raisons: z.array(z.string()),
  dejaImporte: z.boolean()
})
export type SkillEquipeVue = z.infer<typeof SkillEquipeVueSchema>
export const SkillsEquipeVueSchema = z.object({
  membre: z.string(),
  nom: z.string(),
  depot: z.string(),
  commit: z.string(),
  licence: z.string(),
  /** GitHub n'a pas rendu toute la liste : des skills peuvent manquer. */
  tronque: z.boolean(),
  domaines: z.array(z.object({ nom: z.string(), skills: z.array(SkillEquipeVueSchema) }))
})
export type SkillsEquipeVue = z.infer<typeof SkillsEquipeVueSchema>

const ProblemeExtension = z.object({ chemin: z.string(), raison: z.string() })
export const ExtensionAnalyseeVueSchema = z.object({
  nom: z.string(),
  description: z.string(),
  version: z.string().nullable(),
  composants: z.object({ skills: z.number(), agents: z.number(), commandes: z.number() }),
  fichiers: z.number(),
  /** Une partie seulement est listée ; le total dit combien il y en a. */
  ecartes: z.array(ProblemeExtension),
  ecartesTotal: z.number(),
  aExaminer: z.array(z.object({ chemin: z.string(), raisons: z.array(z.string()) })),
  aExaminerTotal: z.number(),
  lance: z.object({ crochets: z.array(z.string()), serveurs: z.array(z.string()) }),
  refus: z.string().nullable(),
  /** Un accord explicite est demandé : points à examiner, ou programmes lancés par l'extension. */
  confirmation: z.boolean(),
  /** Posée par l'application pour cette équipe. */
  pose: z.boolean()
})
export type ExtensionAnalyseeVue = z.infer<typeof ExtensionAnalyseeVueSchema>
export const ExtensionEquipeVueSchema = z.object({
  membre: z.string(),
  nom: z.string(),
  depot: z.string(),
  commit: z.string(),
  licence: z.string(),
  extensions: z.array(ExtensionAnalyseeVueSchema),
  horsAnalyse: z.array(z.object({ nom: z.string(), raison: z.string() }))
})
export type ExtensionEquipeVue = z.infer<typeof ExtensionEquipeVueSchema>

// --- Les canaux ----------------------------------------------------------------------------------

export const CONTRAT = {
  'app.info': { entree: Vide, sortie: AppInfoSchema },
  'inventaire.lire': { entree: z.object({ dossier: DossierInventaireSchema }), sortie: InventaireVueSchema },
  'inventaire.choisirDossier': { entree: Vide, sortie: z.boolean() },
  'mesure.lire': { entree: z.object({ periode: PeriodeMesureSchema, projet: z.string().max(32).optional() }), sortie: MesureVueSchema },
  'mesure.accorder': { entree: z.object({ accord: z.boolean() }), sortie: Rien },
  'changements.liste': { entree: Vide, sortie: z.array(ChangementVueSchema) },
  'changements.skill': { entree: z.object({ dossier: DossierInventaireSchema, nom: z.string().max(100), action: z.enum(['sommeil', 'reveil']), ou: OuSchema }), sortie: Message },
  'changements.extension': { entree: z.object({ dossier: DossierInventaireSchema, id: z.string().max(210), action: z.enum(['activer', 'desactiver']), ou: OuSchema }), sortie: Message },
  'changements.defaire': { entree: z.object({ id: Id }), sortie: BilanSchema },
  'changements.defaireTout': { entree: Vide, sortie: BilanSchema },
  'extensions.disponibles': { entree: z.object({ recherche: z.string().max(100) }), sortie: z.object({ entrees: z.array(ExtensionProposeeSchema), total: z.number() }) },
  'extensions.installer': { entree: z.object({ dossier: DossierInventaireSchema, id: z.string().max(210), portee: PorteeReglageSchema }), sortie: Rien },
  'equipes.liste': { entree: Vide, sortie: z.object({ verifieLe: z.string(), equipes: z.array(EquipeVueSchema) }) },
  'equipes.guide': { entree: z.object({ membre: z.string().max(40) }), sortie: GuideMembreSchema },
  'equipes.skills': { entree: z.object({ membre: z.string().max(40) }), sortie: SkillsEquipeVueSchema },
  // Lit toute l'extension au commit relevé et l'analyse : rien n'est écrit
  'equipes.extension': { entree: z.object({ membre: z.string().max(40) }), sortie: ExtensionEquipeVueSchema },
  // « confirme » : les points signalés et les programmes lancés ont été lus ; « accord » : la mise en garde de l'équipe a été lue ;
  // « projetId » : les extensions sont posées pour vous seul, dans le dossier de ce projet
  'equipes.poserExtensions': {
    entree: z.object({ membre: z.string().max(40), extensions: z.array(z.string().max(100)).min(1).max(20), projetId: Id, accord: z.boolean(), confirme: z.boolean().optional() }),
    sortie: z.object({ resultats: z.array(z.object({ nom: z.string(), issue: z.enum(['pose', 'echec']), message: z.string().nullable() })) })
  },
  'equipes.importerSkills': {
    entree: z.object({ membre: z.string().max(40), chemins: z.array(z.string().max(300)).min(1).max(100), confirme: z.boolean().optional() }),
    sortie: z.object({ importes: z.array(SlugSchema), dejaLa: z.number(), refuses: z.array(z.object({ path: z.string(), raison: z.string() })) })
  },
  // « projetId » : le projet dont le dossier reçoit les connexions (pour vous seul, jamais « partout »)
  'equipes.apercu': { entree: z.object({ equipe: z.enum(EQUIPES), projetId: Id.optional() }), sortie: ApercuEquipeSchema },
  // « accord » : la mise en garde de l'équipe a été lue (exigé seulement pour celles qui en ont une)
  'equipes.installer': {
    entree: z.object({ equipe: z.enum(EQUIPES), accord: z.boolean(), projetId: Id.optional() }),
    sortie: z.object({ resultats: z.array(z.object({ nom: z.string(), issue: z.enum(['pose', 'deja-la', 'echec', 'saute']), message: z.string().nullable() })) })
  },
  'equipes.retirer': { entree: z.object({ equipe: z.enum(EQUIPES) }), sortie: BilanSchema },
  'outils.proposes': { entree: Vide, sortie: z.object({ verifieLe: z.string(), entrees: z.array(OutilProposeSchema) }) },
  // « accord » : la personne a accepté la licence et l'installation d'un programme sur son ordinateur
  'outils.ajouter': { entree: z.object({ id: z.string().max(40), accord: z.literal(true), projetId: Id.optional() }), sortie: z.object({ version: z.string(), lancee: z.boolean().nullable(), connexion: z.string().nullable(), pathAjouter: z.string().nullable() }) },
  'connexions.proposees': { entree: z.object({ dossier: DossierInventaireSchema }), sortie: z.object({ verifieLe: z.string(), entrees: z.array(ConnexionProposeeSchema) }) },
  'connexions.ajouter': {
    entree: z.object({
      dossier: DossierInventaireSchema,
      portee: PorteeReglageSchema,
      /** Ajout demandé par l'assistant guidé : la connexion partira avec « Tout retirer » de ce projet. */
      projetId: Id.optional(),
      // Une fiche de la liste, ou l'adresse d'un service en ligne : jamais un programme à lancer
      choix: z.union([z.strictObject({ id: z.string().max(60) }), z.strictObject({ nom: z.string().max(60), adresse: z.string().max(500) })])
    }),
    sortie: z.object({ nom: z.string() })
  },
  'connexions.verifier': { entree: z.object({ dossier: DossierInventaireSchema, nom: z.string().max(100), portee: PorteeReglageSchema }), sortie: z.object({ etat: EtatVerificationSchema }) },
  'application.etat': {
    entree: Vide,
    sortie: z.object({
      /** L'application Claude est installée pour cette personne : son fichier de serveurs a été trouvé. */
      presente: z.boolean(),
      /** Ouverte en ce moment ; null quand on ne peut pas le savoir. */
      ouverte: z.boolean().nullable(),
      serveurs: z.array(ServeurApplicationSchema),
      archives: z.array(ArchivePrepareeSchema)
    })
  },
  'application.ajouterServeur': { entree: z.object({ id: z.string().max(50), accord: z.literal(true) }), sortie: z.object({ nom: z.string() }) },
  'application.ouvrirDossier': { entree: z.object({ id: z.string().max(80) }), sortie: Rien },
  'application.preparerSkills': {
    entree: z.object({ slugs: z.array(SlugSchema).min(1).max(20), dossier: z.string().min(1).max(1000), confirmes: z.array(SlugSchema).max(20).optional() }),
    sortie: z.object({
      prepares: z.array(z.string()),
      dejaPrets: z.array(z.string()),
      refus: z.array(z.object({ slug: z.string(), raison: z.string() })),
      aConfirmer: z.array(z.object({ slug: z.string(), name: z.string(), problemes: z.array(ProblemeSchema) }))
    })
  },
  'assistant.etat': {
    entree: z.object({ projetId: Id }),
    sortie: z.object({
      claudeCode: z.boolean(),
      /** La demande de départ, à copier dans Claude Code. */
      demande: z.string(),
      elements: z.array(
        ElementEquipementSchema.extend({
          present: z.boolean(),
          /** Ajouté par l'application pour ce projet. */
          parNous: z.boolean(),
          /** Ce que la personne tapera pour relier l'outil à son compte. */
          commandeCompte: z.string().nullable(),
          /** La connexion telle qu'elle est déclarée, pour la vérifier. */
          branchement: z.object({ nom: z.string(), portee: PorteeReglageSchema }).nullable()
        })
      )
    })
  },
  'assistant.retirer': {
    entree: z.object({ projetId: Id }),
    sortie: z.object({ retires: z.array(z.string()), conserves: z.array(z.object({ nom: z.string(), raison: z.string() })), aFaire: z.array(z.string()) })
  },
  'referentiels.get': { entree: Vide, sortie: ReferentielsSchema },
  'reglages.get': { entree: Vide, sortie: ReglagesSchema },
  'reglages.set': { entree: ReglagesSchema.extend({ langue: z.enum(CHOIX_LANGUE).optional() }), sortie: ReglagesSchema },
  'profil.get': { entree: Vide, sortie: ProfileSchema.nullable() },
  'profil.set': { entree: ProfileSchema, sortie: ProfileSchema },
  'onboarding.conseil': {
    entree: z.object({ metier: z.string(), aisance: LevelIdSchema, objectifs: z.array(z.string()).max(32), assistants: z.array(AssistantIdSchema), objectifLibre: z.string().max(300).optional() }),
    sortie: ConseilVueSchema
  },
  'onboarding.terminer': { entree: z.object({ profil: ProfileSchema, slugs: Slugs }), sortie: z.object({ projetId: z.string() }) },
  'catalogue.liste': { entree: Vide, sortie: z.array(BibliothequeSkillSchema) },
  'catalogue.detail': { entree: z.object({ slug: SlugSchema }), sortie: SkillVueSchema.extend({ content: z.string() }) },
  'projets.liste': { entree: z.object({ archives: z.boolean().optional() }), sortie: z.array(ProjetCarteSchema) },
  'projets.fiche': { entree: z.object({ id: Id }), sortie: FicheProjetSchema },
  'projets.proposition': { entree: BrouillonProjetSchema, sortie: PropositionProjetSchema },
  'projets.creer': {
    entree: z.object({
      nom: z.string(),
      description: z.string().max(2000).optional(),
      brouillon: BrouillonProjetSchema,
      slugs: Slugs,
      dossiers: z.partialRecord(AssistantIdSchema, z.string().max(1000)).optional(),
      miseEnPlace: ProjectSchema.shape.miseEnPlace
    }),
    sortie: z.object({ id: z.string() })
  },
  'projets.modifier': {
    entree: z.object({
      id: Id,
      nom: z.string().optional(),
      description: z.string().max(2000).optional(),
      besoins: z.array(z.string()).max(32).optional(),
      autreBesoin: z.string().max(300).optional(),
      assistants: z.array(AssistantIdSchema).optional(),
      arborescence: z.object({ gabarit: z.string().max(64), extras: z.array(z.string().max(64)).max(50) }).optional()
    }),
    sortie: z.object({ id: z.string() })
  },
  'projets.skills': { entree: z.object({ id: Id, retenir: Slugs, ecarter: Slugs }), sortie: z.object({ id: z.string() }) },
  'projets.propositionChangements': { entree: z.object({ id: Id }), sortie: ChangementsVueSchema },
  'projets.accepterChangements': { entree: z.object({ id: Id, ajouter: Slugs, retirer: Slugs }), sortie: z.object({ id: z.string() }) },
  'projets.dupliquer': { entree: z.object({ id: Id }), sortie: z.object({ id: z.string() }) },
  'projets.archiver': { entree: z.object({ id: Id, archiver: z.boolean() }), sortie: z.object({ id: z.string() }) },
  'projets.supprimer': { entree: z.object({ id: Id }), sortie: Rien },
  'projets.exporter': { entree: z.object({ id: Id }), sortie: z.object({ enregistre: z.boolean() }) },
  'projets.importer.choisir': { entree: Vide, sortie: AnalyseImportVueSchema.nullable() },
  'projets.importer.confirmer': { entree: z.object({ jeton: z.string(), confirmes: Slugs }), sortie: z.object({ id: z.string(), laisses: z.array(z.object({ slug: z.string(), raison: z.string() })) }) },
  'dossier.choisir': { entree: Vide, sortie: z.string().nullable() },
  'dossier.ouvrir': { entree: z.object({ projetId: Id, assistant: AssistantIdSchema }), sortie: Rien },
  'deploiement.portee': { entree: z.object({ projetId: Id, assistant: AssistantIdSchema, partout: z.boolean() }), sortie: Rien },
  'deploiement.apercu': { entree: DemandeDeploiementSchema, sortie: ApercuDeploiementSchema },
  'deploiement.appliquer': { entree: DemandeDeploiementSchema, sortie: ResultatApplicationSchema },
  'deploiement.desinstaller': { entree: z.object({ projetId: Id, assistant: AssistantIdSchema, slugs: z.union([Slugs, z.literal('tous')]) }), sortie: RapportRetraitSchema },
  'deploiement.annuler': { entree: z.object({ projetId: Id, assistant: AssistantIdSchema }), sortie: RapportRetraitSchema },
  'deploiement.historique': { entree: z.object({ projetId: Id }), sortie: HistoriqueSchema },
  'arborescence.apercu': { entree: DemandeArborescenceSchema, sortie: ApercuArborescenceSchema },
  'arborescence.appliquer': { entree: DemandeArborescenceSchema, sortie: z.object({ statut: z.enum(['applique', 'rien-a-faire']), apercu: ApercuSchema }) },
  'arborescence.retirer': { entree: z.object({ projetId: Id }), sortie: RapportRetraitSchema },
  'ia.etat': { entree: Vide, sortie: IaEtatSchema },
  'ia.enregistrer': { entree: IaReglageSchema.extend({ supprimerCle: z.boolean().optional() }), sortie: IaEtatSchema },
  'ia.tester': { entree: IaReglageSchema, sortie: z.object({ ok: z.boolean(), message: z.string(), modeles: z.array(z.string()) }) },
  'ia.rediger': { entree: z.object({ sujet: z.string().trim().min(3).max(500), besoin: z.string().max(200).optional() }), sortie: z.object({ id: z.string() }) },
  'ia.lire': { entree: z.object({ id: z.string().max(80) }), sortie: RedactionVueSchema },
  'ia.annuler': { entree: z.object({ id: z.string().max(80) }), sortie: Rien },
  'skills.analyser': { entree: NouveauSkillSchema, sortie: AnalyseSkillVueSchema },
  'skills.creer': { entree: NouveauSkillSchema.extend({ confirme: z.boolean().optional() }), sortie: z.object({ slug: SlugSchema }) },
  'skills.supprimer': { entree: z.object({ slug: SlugSchema }), sortie: Rien },
  'sources.liste': {
    entree: Vide,
    sortie: z.object({ defaut: z.array(z.object({ repo: z.string(), libelle: z.string(), licence: z.string().nullable(), verifieLe: z.string() })), perso: z.array(z.string()) })
  },
  'sources.ajouter': { entree: z.object({ repo: z.string().max(200) }), sortie: z.object({ perso: z.array(z.string()) }) },
  'sources.retirer': { entree: z.object({ repo: z.string().max(200) }), sortie: z.object({ perso: z.array(z.string()) }) },
  'sources.adresse': { entree: z.object({ adresse: z.string().max(600) }), sortie: ReferenceSkillSchema.nullable() },
  'sources.rechercher': {
    entree: z.object({ requete: z.string().max(200), repos: z.array(z.string().max(200)).max(20) }),
    sortie: z.object({
      resultats: z.array(SkillDistantVueSchema),
      total: z.number(),
      erreurs: z.array(z.object({ repo: z.string(), message: z.string() })),
      /** Dépôts dont GitHub n'a pas rendu tous les fichiers : la recherche y est partielle. */
      incomplets: z.array(z.string())
    })
  },
  'sources.apercu': { entree: ReferenceSkillSchema, sortie: ApercuImportVueSchema },
  'maj.etat': { entree: Vide, sortie: MiseAJourVueSchema },
  'maj.verifier': { entree: Vide, sortie: MiseAJourVueSchema },
  'maj.telecharger': { entree: Vide, sortie: Rien },
  'maj.installer': { entree: Vide, sortie: Rien },
  'skills.verifierMisesAJour': { entree: Vide, sortie: z.object({ verifieLe: z.string(), skills: z.array(VerificationSkillVueSchema) }) },
  'skills.misesAJour': { entree: Vide, sortie: MisesAJourSkillsVueSchema },
  'skills.apercuMiseAJour': { entree: z.object({ slug: SlugSchema }), sortie: ApercuMiseAJourVueSchema },
  'skills.revenir': { entree: z.object({ slug: SlugSchema }), sortie: Rien },
  'skills.figer': { entree: z.object({ slug: SlugSchema, fige: z.boolean() }), sortie: Rien },
  'skills.verificationAuto': { entree: z.object({ actif: z.boolean() }), sortie: Rien },
  'sources.importer': { entree: ReferenceSkillSchema.extend({ confirme: z.boolean().optional(), remplacer: z.boolean().optional() }), sortie: z.object({ slug: SlugSchema }) }
} as const satisfies Record<string, { entree: z.ZodType; sortie: z.ZodType }>

export type Canal = keyof typeof CONTRAT
export type Entree<C extends Canal> = z.input<(typeof CONTRAT)[C]['entree']>
export type Sortie<C extends Canal> = z.output<(typeof CONTRAT)[C]['sortie']>

// Surface exposée à l'interface par le preload : un seul point d'entrée, restreint à la liste des canaux
export interface SkillManagementApi {
  invoke<C extends Canal>(canal: C, entree?: Entree<C>): Promise<Sortie<C>>
  /** Langue de l'interface, connue dès le chargement de la page (relevée par le preload). */
  readonly langue: Langue
}
