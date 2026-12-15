// Consommation de Claude Code : extraction d'une ligne de journal, puis résumé. Aucun accès disque ici.
// Le format des journaux n'est pas documenté : tout est lu avec méfiance, ce qui manque est ignoré, et aucun texte
// de conversation n'est retenu.
import type { MesureDonnees, PeriodeMesure } from '@shared/contrat'
import type { Historique, Requete } from '@shared/schemas/mesure'
import { sha256 } from './empreinte'

/** Au-delà, une conversation pèse lourd à chaque échange : seuil du conseil « repartir à neuf ». */
export const SEUIL_CONVERSATION_LONGUE = 150_000
const JOUR = 86_400_000
const DUREE: Record<PeriodeMesure, number> = { jour: 1, semaine: 7, mois: 30 }

const objet = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const nombre = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
const chaine = (v: unknown, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : '')

/** Lignes à analyser : les autres sont écartées sans être décodées (elles pèsent l'essentiel des journaux). */
export const ligneUtile = (ligne: string): boolean => ligne.includes('"usage"') || ligne.includes('"cost-state"')

/** Ajoute à l'historique ce qu'apporte une ligne. Relire la même ligne ne change rien. */
export function absorber(h: Historique, brut: unknown, depuis = 0): void {
  const o = objet(brut)
  const session = chaine(o['sessionId'], 80)
  if (!session) return

  if (o['type'] === 'cost-state') {
    const usd = o['totalCostUSD']
    const debut = nombre(o['startTime'])
    // Cumul depuis le début de la session : la dernière valeur, la plus grande, l'emporte
    if (typeof usd === 'number' && Number.isFinite(usd) && usd >= 0 && debut && debut >= depuis) h.couts[session] = [Math.max(usd, h.couts[session]?.[0] ?? 0), debut]
    return
  }
  if (o['type'] !== 'assistant') return

  const t = Date.parse(chaine(o['timestamp'], 40))
  // Au-delà de la durée de conservation, la ligne n'entre pas : elle serait retirée aussitôt, puis relue à chaque changement
  if (!Number.isFinite(t) || t < depuis) return
  const message = objet(o['message'])
  const cwd = chaine(o['cwd'], 1000)
  const connue = h.sessions[session]
  if (cwd && (!connue || t < connue.debut)) h.sessions[session] = { debut: t, projet: cwd }

  const limite = objet(o['quotaLimits'])
  if (limite['status'] === 'rejected') h.limites[`${chaine(limite['rateLimitType'], 40)}|${nombre(limite['resetsAt'])}`] ??= t

  const contenu = Array.isArray(message['content']) ? message['content'] : []
  for (const bloc of contenu.map(objet)) {
    if (bloc['type'] !== 'tool_use') continue
    const id = chaine(bloc['id'], 80)
    const outil = chaine(bloc['name'])
    if (!id) continue
    if (outil === 'Skill') {
      const nom = chaine(objet(bloc['input'])['skill'], 100)
      if (nom) h.appels[id] = [t, session, 's', nom]
    } else if (outil.startsWith('mcp__')) {
      const nom = outil.slice(5).split('__')[0]!.slice(0, 100)
      if (nom) h.appels[id] = [t, session, 'c', nom]
    }
  }
  // Un skill peut servir sans appel visible (lancé par son nom) : la ligne porte alors sa marque
  const marque = chaine(o['attributionSkill'], 100)
  if (marque) h.appels[`${session}|${marque}`] ??= [t, session, 's', marque]

  const u = objet(message['usage'])
  const modele = chaine(message['model'], 80)
  const id = chaine(o['requestId'], 80) || chaine(message['id'], 80)
  if (!id || !modele || modele === '<synthetic>') return
  const avant = h.requetes[id]
  // Les lignes d'une même requête répètent ses chiffres : on garde le plus grand, sans jamais additionner
  const max = (rang: 3 | 4 | 5 | 6, v: unknown): number => Math.max(nombre(v), avant?.[rang] ?? 0)
  h.requetes[id] = [
    avant?.[0] ?? t,
    avant?.[1] ?? session,
    modele,
    max(3, u['input_tokens']),
    max(4, u['cache_read_input_tokens']),
    max(5, u['cache_creation_input_tokens']),
    max(6, u['output_tokens']),
    o['isSidechain'] === true ? 1 : 0
  ]
}

/** Début de la période, à minuit (heure de l'ordinateur). */
export function debutPeriode(periode: PeriodeMesure, maintenant: Date): number {
  const minuit = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate())
  minuit.setDate(minuit.getDate() - (DUREE[periode] - 1))
  return minuit.getTime()
}

const jourLocal = (t: number): string => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Identifiant d'un projet transmis à l'interface : jamais son chemin en retour. */
export const cleProjet = (chemin: string): string => sha256(chemin.replaceAll('\\', '/').toLocaleLowerCase('fr')).slice(0, 16)

const nomCourt = (chemin: string, niveaux = 1): string => chemin.replaceAll('\\', '/').replace(/\/+$/, '').split('/').slice(-niveaux).join('/')

interface Volume {
  nouveaux: number
  relus: number
  misEnCache: number
  produits: number
  requetes: number
}
const volume = (): Volume => ({ nouveaux: 0, relus: 0, misEnCache: 0, produits: 0, requetes: 0 })
const ajouter = (v: Volume, r: Requete): void => {
  v.nouveaux += r[3]
  v.relus += r[4]
  v.misEnCache += r[5]
  v.produits += r[6]
  v.requetes++
}
const poids = (v: Volume): number => v.nouveaux + v.relus + v.misEnCache + v.produits

export interface DemandeResume {
  periode: PeriodeMesure
  /** Clé d'un projet, ou absent pour tous. */
  projet?: string
  maintenant: Date
}

export type Resume = Omit<MesureDonnees, 'quotas' | 'dormants' | 'conseils' | 'luLe' | 'illisibles'> & { partConversationsLongues: number }

export function resumer(h: Historique, { periode, projet, maintenant }: DemandeResume): Resume {
  const depuis = debutPeriode(periode, maintenant)
  const chemins = new Map<string, string>()
  const clePar = new Map<string, string>()
  const cleDe = (session: string): string => {
    const chemin = h.sessions[session]?.projet ?? ''
    let cle = clePar.get(chemin)
    if (cle === undefined) clePar.set(chemin, (cle = chemin ? cleProjet(chemin) : ''))
    if (chemin && !chemins.has(cle)) chemins.set(cle, chemin)
    return cle
  }
  const retenu = (t: number, session: string): boolean => t >= depuis && (projet === undefined || cleDe(session) === projet)

  const totaux = volume()
  const jours = new Map<string, Volume>()
  for (let j = new Date(depuis); j.getTime() <= maintenant.getTime(); j.setDate(j.getDate() + 1)) jours.set(jourLocal(j.getTime()), volume())
  const projets = new Map<string, Volume & { sessions: Set<string> }>()
  const modeles = new Map<string, Volume>()
  const sessions = new Map<string, Volume & { debut: number; dernier: number; contexte: number }>()
  let premier: number | null = null
  let relusLongs = 0

  for (const r of Object.values(h.requetes)) {
    const [t, session, modele, nouveaux, relus, mis, produits, delegue] = r
    if (premier === null || t < premier) premier = t
    if (t < depuis) continue
    // La liste des projets reste complète quand un seul est choisi, pour pouvoir en changer
    const cle = cleDe(session)
    let p = projets.get(cle)
    if (!p) projets.set(cle, (p = { ...volume(), sessions: new Set() }))
    ajouter(p, r)
    p.sessions.add(session)
    if (projet !== undefined && cle !== projet) continue

    ajouter(totaux, r)
    const jour = jours.get(jourLocal(t))
    if (jour) ajouter(jour, r)
    let m = modeles.get(modele)
    if (!m) modeles.set(modele, (m = volume()))
    ajouter(m, r)
    let s = sessions.get(session)
    if (!s) sessions.set(session, (s = { ...volume(), debut: t, dernier: 0, contexte: 0 }))
    ajouter(s, r)
    s.debut = Math.min(s.debut, t)
    const contexte = nouveaux + relus + mis + produits
    // La taille de la conversation est celle du dernier échange principal, pas d'une tâche déléguée
    if (!delegue) {
      if (t >= s.dernier) {
        s.dernier = t
        s.contexte = contexte
      }
      if (contexte > SEUIL_CONVERSATION_LONGUE) relusLongs += relus
    }
  }

  const skills = new Map<string, Set<string>>()
  const connexions = new Map<string, number>()
  for (const [t, session, genre, nom] of Object.values(h.appels)) {
    if (!retenu(t, session)) continue
    if (genre === 'c') connexions.set(nom, (connexions.get(nom) ?? 0) + 1)
    else {
      let s = skills.get(nom)
      if (!s) skills.set(nom, (s = new Set()))
      s.add(session)
    }
  }

  let usd = 0
  let avecCout = 0
  for (const session of sessions.keys()) {
    const cout = h.couts[session]
    // Seules les sessions commencées dans la période : le coût d'une session plus ancienne la dépasserait
    if (cout && cout[1] >= depuis) {
      usd += cout[0]
      avecCout++
    }
  }

  const homonymes = new Map<string, number>()
  for (const cle of projets.keys()) {
    const court = nomCourt(chemins.get(cle) ?? '')
    homonymes.set(court, (homonymes.get(court) ?? 0) + 1)
  }

  return {
    periode,
    depuis: new Date(depuis).toISOString(),
    historiqueDepuis: premier === null ? null : new Date(premier).toISOString(),
    totaux: { ...totaux, sessions: sessions.size },
    jours: [...jours].map(([jour, v]) => ({ jour, ...v })),
    projets: [...projets]
      .map(([cle, p]) => {
        const chemin = chemins.get(cle) ?? ''
        const court = nomCourt(chemin)
        return { cle, nom: chemin ? nomCourt(chemin, (homonymes.get(court) ?? 0) > 1 ? 2 : 1) : 'Dossier inconnu', chemin, sessions: p.sessions.size, total: poids(p), produits: p.produits }
      })
      .sort((a, b) => b.total - a.total),
    modeles: [...modeles].map(([nom, v]) => ({ nom, total: poids(v), produits: v.produits, requetes: v.requetes })).sort((a, b) => b.total - a.total),
    sessionsLourdes: [...sessions]
      .map(([id, s]) => ({ debut: new Date(s.debut).toISOString(), projet: nomCourt(h.sessions[id]?.projet ?? '') || 'Dossier inconnu', requetes: s.requetes, taille: s.contexte, total: poids(s) }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8),
    cout: avecCout > 0 ? { usd, sessions: avecCout } : null,
    skills: [...skills].map(([nom, s]) => ({ nom, sessions: s.size })).sort((a, b) => b.sessions - a.sessions || a.nom.localeCompare(b.nom, 'fr')),
    connexions: [...connexions].map(([nom, appels]) => ({ nom, appels })).sort((a, b) => b.appels - a.appels || a.nom.localeCompare(b.nom, 'fr')),
    limitesAtteintes: Object.values(h.limites).filter((t) => t >= depuis).length,
    partConversationsLongues: totaux.relus > 0 ? relusLongs / totaux.relus : 0
  }
}

/** Même nom à la ponctuation près, avec ou sans le préfixe d'une extension (« anthropic-skills:pdf » vaut « pdf »). */
const normal = (nom: string): string => nom.toLowerCase().replace(/[^a-z0-9:]+/g, '_')

export function sansTrace(
  installes: { genre: 'skill' | 'connexion'; nom: string; autreNom?: string }[],
  h: Historique,
  depuis: number
): { genre: 'skill' | 'connexion'; nom: string }[] {
  const vus = { skill: new Set<string>(), connexion: new Set<string>() }
  for (const [t, , genre, nom] of Object.values(h.appels)) {
    if (t < depuis) continue
    const ensemble = genre === 's' ? vus.skill : vus.connexion
    ensemble.add(normal(nom))
    if (genre === 's' && nom.includes(':')) ensemble.add(normal(nom.slice(nom.indexOf(':') + 1)))
  }
  // Un skill peut être appelé par le nom de son dossier comme par celui qu'il déclare
  return installes.filter((i) => ![i.nom, i.autreNom].some((n) => n !== undefined && vus[i.genre].has(normal(n)))).map(({ genre, nom }) => ({ genre, nom }))
}

/** Dernier relevé de quota de l'application Claude (format non documenté, lu avec méfiance). */
export function lireQuotas(brut: unknown, maintenant: Date): MesureDonnees['quotas'] {
  const releves = Array.isArray(objet(brut)['samples']) ? (objet(brut)['samples'] as unknown[]).map(objet) : []
  const dernier = releves.filter((r) => nombre(r['t']) > 0 && nombre(r['t']) <= maintenant.getTime()).sort((a, b) => nombre(a['t']) - nombre(b['t'])).at(-1)
  if (!dernier) return null
  const u = objet(dernier['u'])
  const age = maintenant.getTime() - nombre(dernier['t'])
  const part = (v: unknown, duree: number): number | null => (typeof v === 'number' && v >= 0 && v <= 100 && age < duree ? v : null)
  // « fh » : fenêtre de 5 heures ; « sd » : 7 jours. Au-delà de sa fenêtre, un relevé ne dit plus rien
  return { releveLe: new Date(nombre(dernier['t'])).toISOString(), cinqHeures: part(u['fh'], 5 * 3_600_000), septJours: part(u['sd'], 7 * JOUR) }
}

export interface Matiere {
  limitesAtteintes: number
  partConversationsLongues: number
  /** Fichiers de consignes trop longs des projets les plus gourmands. */
  consignesLongues: { projet: string; lignes: number; requetes: number }[]
  sansTrace: number
}

/** Trois conseils au plus, chacun appuyé sur un chiffre mesuré. */
export function conseiller(m: Matiere): MesureDonnees['conseils'] {
  const conseils: MesureDonnees['conseils'] = []
  if (m.limitesAtteintes > 0) conseils.push({ sujet: 'limite-atteinte', valeur: m.limitesAtteintes })
  if (m.partConversationsLongues >= 0.3) conseils.push({ sujet: 'conversations-longues', valeur: Math.round(m.partConversationsLongues * 100) })
  const consigne = m.consignesLongues[0]
  if (consigne) conseils.push({ sujet: 'consigne-longue', valeur: consigne.lignes, nom: consigne.projet, requetes: consigne.requetes })
  if (m.sansTrace > 0) conseils.push({ sujet: 'sans-trace', valeur: m.sansTrace })
  return conseils.slice(0, 3)
}
