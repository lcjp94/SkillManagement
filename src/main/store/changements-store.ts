import { join } from 'node:path'
import { ChangementsSchema, changementsVides, type Changements } from '@shared/schemas/changements'
import type { Logger } from '../log'
import { JsonStore } from './json-store'

export function creerStoreChangements(dossierDonnees: string, journal?: Logger): JsonStore<Changements> {
  return new JsonStore<Changements>({
    fichier: join(dossierDonnees, 'changements.json'),
    versionCourante: 1,
    schema: ChangementsSchema,
    creer: changementsVides,
    journal,
    mode: 0o600
  })
}
