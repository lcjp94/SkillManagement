// Ce que tous les changements ont en commun : un seul à la fois, et chacun noté dans le journal avant d'être fait.
// Séparé de changements.ts pour que les changements propres à l'application Claude (discussion) s'y appuient sans cycle.
import { Mutex } from 'async-mutex'
import type { Changement, Changements } from '@shared/schemas/changements'
import type { JsonStore } from '../store/json-store'
import type { Poste } from './claude-code'
import type { Environnement } from './perimetre'
import type { Lancer } from './processus'

export class ChangementError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ChangementError'
  }
}

export interface ContexteChangements {
  poste: Poste
  env: Environnement
  lancer: Lancer
  /** Dossier de données de l'application : les étagères des places d'extensions y sont rangées. */
  dossierDonnees: string
  journal: JsonStore<Changements>
  maintenant: () => Date
  nouvelId: () => string
}

/** Un seul changement à la fois : chacun relit, écrit et note, sans se croiser avec un autre. */
export const verrou = new Mutex()

export const noter = (c: ContexteChangements, entree: Changement) => c.journal.update((j) => void j.changements.push(entree))
export const oublier = (c: ContexteChangements, id: string) => c.journal.update((j) => ({ ...j, changements: j.changements.filter((x) => x.id !== id) }))
export const marquer = (c: ContexteChangements, id: string, modification: Partial<Changement>) =>
  c.journal.update((j) => ({ ...j, changements: j.changements.map((x) => (x.id === id ? { ...x, ...modification } : x)) }))

export const actif = (e: Changement): boolean => e.etat === 'fait' || e.etat === 'en-cours'
