import { join } from 'node:path'
import { HistoriqueSchema, historiqueVide, type Historique } from '@shared/schemas/mesure'
import type { Logger } from '../log'
import { JsonStore } from './json-store'

export function creerStoreMesure(dossierDonnees: string, journal?: Logger): JsonStore<Historique> {
  return new JsonStore<Historique>({
    fichier: join(dossierDonnees, 'mesure.json'),
    versionCourante: 1,
    schema: HistoriqueSchema,
    creer: historiqueVide,
    journal,
    mode: 0o600,
    // Des milliers de lignes de chiffres : l'indentation doublerait la taille pour personne
    indentation: 0
  })
}
