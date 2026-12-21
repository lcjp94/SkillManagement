// Ce dont tous les services ont besoin, et les conversions vers ce que l'interface voit.
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { titresDuSkill } from '../core/skillmd'
import type { AnalyseImport } from '../core/echange'
import { DISPOSITIONS } from '../core/layouts'
import { LIBELLE_OBJECTIF } from '../core/onboarding'
import type { ResultatScan, StatutScan } from '../core/scan'
import { GABARITS } from '../core/tree'
import type { Poste } from '../fs/claude-code'
import type { Disponible } from '../fs/extensions'
import type { ContexteDisque } from '../fs/contexte'
import { memeChemin } from '../fs/perimetre'
import type { Lancer } from '../fs/processus'
import type { JsonStore } from '../store/json-store'
import { skillsEnAnglais, type Catalogue } from '@shared/data'
import { getAssistant } from '@shared/schemas/assistant'
import type { Referentiels, SkillVue, ProvenanceVue, AppInfo, MiseAJourVue } from '@shared/contrat'
import type { Changements } from '@shared/schemas/changements'
import type { Historique } from '@shared/schemas/mesure'
import type { Langue } from '@shared/i18n'
import type { ReglagesStockes } from '@shared/schemas/reglages'
import type { CoffreCles } from '../ai/coffre'
import type { OptionsRequete } from '../ai/http'
import type { Redactions } from '../ai/redactions'
import type { SkillSpector } from '../securite/skillspector'
import type { Sources } from '../sources/github'
import type { AssistantId, Skill } from '@shared/schemas/catalog'
import type { Project, State } from '@shared/schemas/state'

/** Écrans natifs : remplacés dans les tests, jamais appelés avec un chemin venant de l'interface. */
export interface Dialogues {
  choisirDossier(): Promise<string | null>
  ouvrirDossier(chemin: string): Promise<void>
  /** Texte d'un fichier de projet choisi par la personne, ou null si elle annule. */
  lireFichierProjet(): Promise<string | null>
  /** Enregistre un fichier de projet ; faux si la personne annule. */
  enregistrerFichierProjet(nomSuggere: string, contenu: string): Promise<boolean>
}

export type { ReglagesStockes }

/** Mises à jour de l'application : jamais déclenchées sans la personne. */
export interface MiseAJour {
  etat(): MiseAJourVue
  verifier(): Promise<MiseAJourVue>
  telecharger(): Promise<void>
  installer(): Promise<void>
}

export interface Services {
  /** Langue de l'interface, relue à chaque appel : elle change dès que la personne la choisit. */
  langue: () => Langue
  etat: JsonStore<State>
  reglages: JsonStore<ReglagesStockes>
  ctx: ContexteDisque
  catalogue: Catalogue
  info: AppInfo
  dialogues: Dialogues
  nouvelId: () => string
  maintenant: () => Date
  /** Analyses d'import en attente de confirmation, gardées côté principal : l'interface ne voit qu'un jeton. */
  imports: Map<string, AnalyseImport>
  coffre: CoffreCles
  /** Le stockage sécurisé du système est-il disponible ? Sans lui, aucune clé n'est enregistrée. */
  coffreDisponible: boolean
  redactions: Redactions
  /** Réglages réseau des appels vers les services d'IA (remplacés dans les tests). */
  reseau: OptionsRequete
  skillspector: SkillSpector
  sources: Sources
  miseAJour: MiseAJour
  /** Où Claude Code et l'application Claude rangent leurs fichiers (remplacé dans les tests). */
  poste: Poste
  lancer: Lancer
  /** Dossier choisi pour l'état des lieux ; gardé ici pour que l'interface n'envoie jamais de chemin. */
  dossierInventaire: { chemin: string | null }
  /** Historique de consommation (mesure.json). */
  mesure: JsonStore<Historique>
  /** Ce que l'application a changé dans la configuration de Claude Code (changements.json). */
  changements: JsonStore<Changements>
  /** Liste des extensions proposées, gardée quelques minutes : la demander prend plusieurs secondes. */
  catalogueExtensions: { le: number; liste: Disponible[] } | null
}

export const identifiant = (): string => randomUUID()

/** Erreur dont le message est écrit pour la personne : seul ce type de message traverse l'IPC. */
export class ErreurUtilisateur extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ErreurUtilisateur'
  }
}

export const LIBELLE_NIVEAU = {
  debutant: { libelle: 'Débutant', description: 'Je préfère être guidé, avec peu de choix à faire.' },
  intermediaire: { libelle: 'À l’aise', description: 'J’utilise déjà un assistant IA et je veux plus de choix.' },
  expert: { libelle: 'Expert', description: 'Je connais bien ces outils et je veux un large choix.' }
} as const

/**
 * « Pour tous les projets » n'est proposé que si l'assistant a un tel emplacement, et, pour Claude Code, s'il range
 * bien ses fichiers dans le dossier personnel (sinon les skills écrits ne seraient pas lus).
 */
export const peutPartout = (s: Services, assistant: AssistantId): boolean =>
  DISPOSITIONS[assistant].accepteGlobal && memeChemin(s.poste.dossierClaude, join(s.ctx.env.dossierPersonnel, '.claude'))

/** La portée choisie et le dossier concerné ; null tant qu'aucun dossier n'est choisi. */
export function destination(s: Services, projet: Project, assistant: AssistantId): { portee: 'projet' | 'global'; racine: string } | null {
  if (projet.portees?.[assistant] === 'global' && peutPartout(s, assistant)) return { portee: 'global', racine: s.ctx.env.dossierPersonnel }
  const racine = projet.dossiers[assistant]
  return racine ? { portee: 'projet', racine } : null
}

/** Une installation pour un projet vidé par « Tout retirer » : il retient de nouveau ce qu'il utilise. */
export async function reprendre(s: Services, projetId: string | undefined): Promise<void> {
  if (!s.etat.get().projects.some((p) => p.id === projetId && p.retireLe !== undefined)) return
  await s.etat.update((etat) => ({ ...etat, projects: etat.projects.map((p) => (p.id === projetId ? { ...p, retireLe: undefined } : p)) }))
}

/** Les skills du catalogue dans la langue de l'interface : c'est aussi ce qui s'écrit sur le disque. */
export const skillsIntegres = (s: Services): readonly Skill[] => (s.langue() === 'en' ? skillsEnAnglais(s.catalogue.skills) : s.catalogue.skills)

/** Tous les skills connus : ceux du catalogue puis ceux de la personne. */
export const tousLesSkills = (s: Services, etat: State = s.etat.get()): Skill[] => [...skillsIntegres(s), ...etat.userSkills]

// L'analyse d'un skill intégré ne change pas : elle est calculée une fois
const analysesIntegrees = new Map<string, StatutScan>()

export function analyseDe(s: Services, skill: Skill): StatutScan {
  const calcul = (): ResultatScan => s.ctx.scanner(`${skill.name}\n${skill.description}\n${skill.content}`)
  if (skill.source !== 'integre') return calcul().status
  // La clé porte aussi la langue : le corps anglais est un autre texte, donc une autre analyse
  const cle = `${skill.slug}|${skill.content.length}`
  let statut = analysesIntegrees.get(cle)
  if (!statut) {
    statut = calcul().status
    analysesIntegrees.set(cle, statut)
  }
  return statut
}

export function vueSkill(s: Services, skill: Skill): SkillVue {
  return {
    slug: skill.slug,
    name: skill.name,
    description: skill.description,
    category: skill.category,
    tags: skill.tags,
    tokenEstimate: skill.tokenEstimate,
    source: skill.source,
    analyse: analyseDe(s, skill),
    environments: skill.environments,
    levels: skill.levels,
    sections: titresDuSkill(skill.content),
    ...(skill.sourceRepo && skill.sourcePath ? { provenance: provenanceDe(skill, skill.sourceRepo, skill.sourcePath) } : {})
  }
}

/** Lien permanent : à la version importée quand on la connaît, sinon à la version courante du dépôt. */
function provenanceDe(skill: Skill, repo: string, path: string): ProvenanceVue {
  const chemin = path.split('/').map(encodeURIComponent).join('/')
  return {
    repo,
    path,
    url: `https://github.com/${repo}/blob/${skill.sourceCommit ?? 'HEAD'}/${chemin}`,
    ...(skill.sourceCommit ? { commit: skill.sourceCommit } : {}),
    ...(skill.sourceLicence !== undefined ? { licence: skill.sourceLicence } : {}),
    ...(skill.sourceVersion ? { version: skill.sourceVersion } : {}),
    ...(skill.importeLe ? { importeLe: skill.importeLe } : {}),
    ...(skill.misAJourLe ? { misAJourLe: skill.misAJourLe } : {})
  }
}

export function referentiels(s: Services): Referentiels {
  const { profiles, skills } = s.catalogue
  return {
    assistants: Object.values(DISPOSITIONS).map((d) => ({ id: d.id, libelle: d.libelle, description: d.decrire('projet'), verifie: d.verifie })),
    natures: profiles.natures.map((n) => ({ id: n.id, name: n.name, icon: n.icon, description: n.description })),
    niveaux: (Object.keys(LIBELLE_NIVEAU) as (keyof typeof LIBELLE_NIVEAU)[]).map((id) => ({ id, ...LIBELLE_NIVEAU[id] })),
    objectifs: Object.keys(profiles.objectiveCategories).map((id) => ({ id, libelle: LIBELLE_OBJECTIF[id] ?? id })),
    besoins: profiles.besoins.map((b) => ({ id: b.id, libelle: b.libelle, description: b.description })),
    services: getAssistant().services.map((x) => ({ id: x.id, nom: x.nom })),
    categories: Array.from(new Set(skills.map((k) => k.category))).sort((a, b) => a.localeCompare(b, 'fr')),
    gabarits: Object.entries(GABARITS).map(([id, g]) => ({ id, libelle: g.libelle, dossiers: g.dossiers }))
  }
}

export const libelleAssistant = (id: string): string => (Object.hasOwn(DISPOSITIONS, id) ? DISPOSITIONS[id as AssistantId].libelle : id)
