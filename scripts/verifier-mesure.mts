// Recoupement du calcul de consommation avec les totaux que Claude Code écrit lui-même (« cost-state »), sur les
// journaux de ce poste. Lecture seule ; n'affiche que des chiffres.
// Usage : npm run verifier:mesure
import { createReadStream } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { posteReel } from '../src/main/fs/claude-code'
import { lireJournaux } from '../src/main/fs/journaux'
import { historiqueVide } from '../src/shared/schemas/mesure'

const poste = posteReel(homedir())
const historique = historiqueVide()
const debut = performance.now()
const { illisibles } = await lireJournaux(poste.dossierClaude, historique, new Date())
const duree = (performance.now() - debut) / 1000

type Totaux = [nouveaux: number, relus: number, misEnCache: number, produits: number]
const officiel = new Map<string, Totaux>()
const base = join(poste.dossierClaude, 'projects')
for (const e of await readdir(base, { withFileTypes: true, recursive: true })) {
  if (!e.isFile() || !e.name.endsWith('.jsonl')) continue
  for await (const ligne of createInterface({ input: createReadStream(join(e.parentPath, e.name), 'utf8'), crlfDelay: Infinity })) {
    if (!ligne.includes('"cost-state"')) continue
    try {
      const o = JSON.parse(ligne) as { type: string; sessionId: string; modelUsage: Record<string, Record<string, number>> }
      if (o.type !== 'cost-state') continue
      const t: Totaux = [0, 0, 0, 0]
      for (const m of Object.values(o.modelUsage)) {
        t[0] += m['inputTokens'] ?? 0
        t[1] += m['cacheReadInputTokens'] ?? 0
        t[2] += m['cacheCreationInputTokens'] ?? 0
        t[3] += m['outputTokens'] ?? 0
      }
      officiel.set(o.sessionId, t)
    } catch {
      // ligne coupée
    }
  }
}

const calcule = new Map<string, Totaux>()
for (const [, session, , nouveaux, relus, mis, produits] of Object.values(historique.requetes)) {
  const t = calcule.get(session) ?? [0, 0, 0, 0]
  t[0] += nouveaux
  t[1] += relus
  t[2] += mis
  t[3] += produits
  calcule.set(session, t)
}

const somme = (t: Totaux): number => t[0] + t[1] + t[2] + t[3]
const comparees = [...officiel].filter(([s]) => calcule.has(s))
const ecarts = comparees.map(([s, o]) => somme(calcule.get(s)!) / somme(o)).sort((a, b) => a - b)
const q = (p: number): string => `${(ecarts[Math.floor(p * (ecarts.length - 1))]! * 100).toFixed(1)} %`
const cumul = (rang: number): string => {
  const o = comparees.reduce((n, [, t]) => n + t[rang]!, 0)
  const c = comparees.reduce((n, [s]) => n + calcule.get(s)![rang]!, 0)
  return `${c.toLocaleString('fr')} calculés pour ${o.toLocaleString('fr')} officiels (${((c / o) * 100).toFixed(1)} %)`
}

console.log(`Lecture : ${duree.toFixed(1)} s, ${Object.keys(historique.requetes).length} requêtes, ${Object.keys(historique.sessions).length} sessions, ${illisibles} journal illisible.`)
console.log(`Sessions comparables : ${comparees.length} sur ${officiel.size} dotées d'un total officiel.`)
console.log(`Calculé rapporté à l'officiel, par session : 10e centile ${q(0.1)}, médiane ${q(0.5)}, 90e centile ${q(0.9)}.`)
for (const [rang, nom] of ['Nouveaux', 'Relus', 'Mis en cache', 'Produits'].entries()) console.log(`${nom} : ${cumul(rang)}`)
