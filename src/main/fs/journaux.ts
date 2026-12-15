// Lecture des journaux de Claude Code (~/.claude/projects). Lecture seule, ligne par ligne : ils pèsent vite
// plus d'un gigaoctet. Seuls les fichiers nouveaux ou modifiés sont relus.
import { createReadStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { createInterface } from 'node:readline'
import type { Historique } from '@shared/schemas/mesure'
import { absorber, ligneUtile } from '../core/mesure'

/** Au-delà d'un an, les requêtes sortent de l'historique : aucun écran ne les montre. */
const CONSERVATION_MS = 400 * 86_400_000

export interface BilanLecture {
  change: boolean
  illisibles: number
}

export async function lireJournaux(dossierClaude: string, h: Historique, maintenant: Date): Promise<BilanLecture> {
  const base = join(dossierClaude, 'projects')
  let entrees
  try {
    entrees = await readdir(base, { withFileTypes: true, recursive: true })
  } catch (erreur) {
    if ((erreur as NodeJS.ErrnoException).code === 'ENOENT') return { change: false, illisibles: 0 }
    return { change: false, illisibles: 1 }
  }

  const limite = maintenant.getTime() - CONSERVATION_MS
  let change = false
  let illisibles = 0
  const vus = new Set<string>()
  for (const e of entrees) {
    if (!e.isFile() || !e.name.endsWith('.jsonl')) continue
    const chemin = join(e.parentPath, e.name)
    const cle = relative(base, chemin).replaceAll('\\', '/')
    vus.add(cle)
    try {
      // Taille et date relevées avant la lecture : ce qui s'ajoute pendant sera relu la fois suivante
      const { size, mtimeMs } = await stat(chemin)
      const connu = h.fichiers[cle]
      if (connu && connu[0] === size && connu[1] === mtimeMs) continue
      for await (const ligne of createInterface({ input: createReadStream(chemin, 'utf8'), crlfDelay: Infinity })) {
        if (!ligneUtile(ligne)) continue
        let brut: unknown
        try {
          brut = JSON.parse(ligne)
        } catch {
          // Ligne coupée par un arrêt brutal : les autres restent bonnes
          continue
        }
        absorber(h, brut, limite)
      }
      h.fichiers[cle] = [size, mtimeMs]
      change = true
    } catch {
      illisibles++
    }
  }

  // Un journal effacé par Claude Code garde ses chiffres dans l'historique ; seul son repère de lecture disparaît
  for (const cle of Object.keys(h.fichiers)) {
    if (!vus.has(cle)) {
      delete h.fichiers[cle]
      change = true
    }
  }

  // Tout l'historique suit la même durée de conservation : sans cela, le fichier grossirait sans fin
  const elaguer = <T>(table: Record<string, T>, instant: (v: T) => number): void => {
    for (const [id, v] of Object.entries(table)) {
      if (instant(v) < limite) {
        delete table[id]
        change = true
      }
    }
  }
  elaguer(h.requetes, (r) => r[0])
  elaguer(h.appels, (a) => a[0])
  elaguer(h.couts, (c) => c[1])
  elaguer(h.limites, (t) => t)
  // Une session reste tant qu'une requête, un appel ou un coût y renvoie : sa date de début peut être plus ancienne
  const utiles = new Set([...Object.values(h.requetes).map((r) => r[1]), ...Object.values(h.appels).map((a) => a[1]), ...Object.keys(h.couts)])
  for (const [id, s] of Object.entries(h.sessions)) {
    if (s.debut < limite && !utiles.has(id)) {
      delete h.sessions[id]
      change = true
    }
  }
  return { change, illisibles }
}
