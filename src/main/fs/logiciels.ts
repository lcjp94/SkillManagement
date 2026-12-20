// Savoir si un logiciel tiers (IDA, Ghidra, Burp…) est sur l'ordinateur, sans rien écrire ni rien lancer : le PATH,
// puis les dossiers où il s'installe d'habitude. Un logiciel posé ailleurs n'est pas vu : l'état le dit sans l'affirmer absent.
import { readdir } from 'node:fs/promises'
import type { LogicielTiersEquipe } from '@shared/schemas/equipes'
import type { Poste } from './claude-code'
import { trouverCommande } from './outils'
import type { Lancer } from './processus'

/** « non-trouve » : cherché aux endroits habituels sans le voir ; « non-releve » : aucun moyen sûr de le chercher. */
export type EtatLogiciel = 'present' | 'non-trouve' | 'non-releve'

const racines = (poste: Poste, racine: LogicielTiersEquipe['dossiers'][number]['racine']): string[] => {
  if (racine === 'programmes') return poste.emplacements?.programmes ?? []
  if (racine === 'disque') return poste.emplacements?.disque ? [poste.emplacements.disque] : []
  return [racine === 'local' ? poste.localAppData : poste.accueil]
}

/** Un dossier de cette racine dont le nom commence par ce préfixe (les logiciels ajoutent leur version au nom). */
async function dossierCommencantPar(base: string, prefixe: string): Promise<boolean> {
  try {
    const bas = prefixe.toLowerCase()
    return (await readdir(base, { withFileTypes: true })).some((e) => e.isDirectory() && e.name.toLowerCase().startsWith(bas))
  } catch {
    return false
  }
}

export async function releverLogiciel(poste: Poste, lancer: Lancer | null, l: LogicielTiersEquipe): Promise<EtatLogiciel> {
  if (l.commandes.length === 0 && l.dossiers.length === 0) return 'non-releve'
  for (const c of l.commandes) if ((await trouverCommande(poste, lancer, c)) !== null) return 'present'
  for (const d of l.dossiers) for (const base of racines(poste, d.racine)) if (await dossierCommencantPar(base, d.prefixe)) return 'present'
  return 'non-trouve'
}
