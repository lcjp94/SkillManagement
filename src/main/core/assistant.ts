// Assistant guidé, sans IA : quels outils et connexions proposer, lesquels écarter et pourquoi, et la première
// demande à donner à l'assistant. Logique pure : ce qui est déjà là sur l'ordinateur lui est fourni.
import type { CatalogueAssistant } from '@shared/schemas/assistant'
import type { LevelId } from '@shared/schemas/catalog'
import type { CatalogueConnexions } from '@shared/schemas/connexions'
import type { CatalogueOutils } from '@shared/schemas/outils'

/** Le strict nécessaire : au-delà, l'élément est montré comme écarté. Node.js, simple prérequis, ne compte pas. */
export const PLAFONDS: Record<LevelId, number> = { debutant: 2, intermediaire: 3, expert: 5 }

export type Genre = 'outil' | 'connexion'

export interface Element {
  genre: Genre
  id: string
  pourquoi: string
  /** Ajouté seulement parce qu'un autre élément en a besoin. */
  prerequis: boolean
}

export interface Ecarte {
  genre: Genre
  id: string
  raison: string
}

export interface DemandeEquipement {
  besoins: string[]
  services: string[]
  niveau: LevelId
  /** Le dossier choisi a un historique de versions. */
  depot: boolean
  claudeCode: boolean
  outilsPresents: ReadonlySet<string>
  connexionsPresentes: ReadonlySet<string>
}

export interface Catalogues {
  assistant: CatalogueAssistant
  outils: CatalogueOutils
  connexions: CatalogueConnexions
}

export function choisirEquipement(d: DemandeEquipement, c: Catalogues): { elements: Element[]; ecartes: Ecarte[] } {
  const elements: Element[] = []
  const ecartes: Ecarte[] = []
  const vus = new Set<string>()
  const compte: Record<Genre, number> = { outil: 0, connexion: 0 }

  const considerer = (genre: Genre, id: string, pourquoi: string): void => {
    const cle = `${genre}:${id}`
    if (vus.has(cle)) return
    vus.add(cle)
    const ecarter = (raison: string): void => void ecartes.push({ genre, id, raison })
    if (genre === 'outil') {
      const fiche = c.outils.entrees.find((o) => o.id === id)
      if (!fiche) return
      if (d.outilsPresents.has(id)) return ecarter('Déjà sur votre ordinateur : rien à installer.')
      if (compte.outil >= PLAFONDS[d.niveau]) return ecarter('Au-delà du nombre conseillé pour votre niveau.')
      // Les outils de Node.js demandent Node.js : il est posé d'abord
      if (fiche.type === 'npm' && !d.outilsPresents.has('node') && !vus.has('outil:node')) {
        vus.add('outil:node')
        elements.push({ genre: 'outil', id: 'node', pourquoi: `Nécessaire à « ${fiche.nom} ».`, prerequis: true })
      }
    } else {
      if (!c.connexions.entrees.some((x) => x.id === id)) return
      if (d.connexionsPresentes.has(id)) return ecarter('Déjà connectée : rien à ajouter.')
      if (!d.claudeCode) return ecarter('Claude Code n’a pas été trouvé sur cet ordinateur : il est nécessaire pour ajouter une connexion.')
      if (compte.connexion >= PLAFONDS[d.niveau]) return ecarter('Au-delà du nombre conseillé pour votre niveau.')
    }
    compte[genre]++
    elements.push({ genre, id, pourquoi, prerequis: false })
  }

  // Ce que la personne utilise déjà passe avant ce qu'on déduit de ses besoins
  for (const service of c.assistant.services) {
    if (!d.services.includes(service.id)) continue
    const pourquoi = `Vous utilisez ${service.nom}.`
    if (service.outil) considerer('outil', service.outil, pourquoi)
    if (service.connexion) considerer('connexion', service.connexion, pourquoi)
    if (service.connexionInutile) {
      vus.add(`connexion:${service.connexionInutile}`)
      ecartes.push({ genre: 'connexion', id: service.connexionInutile, raison: 'L’outil suffit : pas besoin d’une connexion en plus.' })
    }
  }
  for (const besoin of d.besoins) {
    for (const lien of c.assistant.besoins.filter((l) => l.besoin === besoin)) {
      if (lien.outil) considerer('outil', lien.outil, lien.pourquoi)
      else considerer('connexion', lien.connexion!, lien.pourquoi)
    }
  }
  if (d.depot) considerer('outil', 'git', 'Le dossier choisi a un historique de versions.')
  return { elements, ecartes }
}

export interface Objectif {
  besoins: string[]
  description?: string
  autreBesoin?: string
  metier?: string
  niveau: LevelId
  reussite?: string
}

const finir = (texte: string): string => (/[.!?…]$/.test(texte) ? texte : `${texte}.`)

/** La demande de départ, à copier dans Claude Code : l'objectif, puis les garde-fous demandés à l'assistant. */
export function premiereDemande(o: Objectif): string {
  const objectif = [o.besoins.join(', '), o.autreBesoin].filter(Boolean).join(', ')
  return [
    objectif && `Mon objectif : ${finir(objectif)}`,
    o.description && finir(o.description),
    o.metier && `Mon métier : ${finir(o.metier)}`,
    o.niveau === 'debutant' && 'Je débute : expliquez-moi simplement ce que vous faites.',
    o.reussite && `Ce sera réussi quand : ${finir(o.reussite)}`,
    'Avant d’agir, proposez-moi un plan court et attendez mon accord.',
    'Demandez-moi avant toute action payante, toute publication, tout envoi et toute suppression.'
  ]
    .filter(Boolean)
    .join('\n')
}
