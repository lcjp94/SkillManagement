// Consommation : ce qui est compté une seule fois, ce qui n'est jamais retenu, et rien sans accord.
import { rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { absorber, cleProjet, conseiller, ligneUtile, lireQuotas, resumer, sansTrace } from '../src/main/core/mesure'
import { lireJournaux } from '../src/main/fs/journaux'
import { appeler } from '../src/main/services/registre'
import { historiqueVide, type Historique } from '../src/shared/schemas/mesure'
import { ecrireFichier, lireFichier } from './helpers/disque'
import { creerBancServices, type BancServices } from './helpers/services'

const SECRET = 'TEXTE-DE-CONVERSATION-A-NE-JAMAIS-GARDER'
const MAINTENANT = new Date('2026-12-14T12:00:00')
const ilYA = (heures: number): string => new Date(MAINTENANT.getTime() - heures * 3_600_000).toISOString()

interface Echange {
  id?: string
  session?: string
  cwd?: string
  heures?: number
  nouveaux?: number
  relus?: number
  mis?: number
  produits?: number
  delegue?: boolean
  outils?: { id: string; name: string; input?: unknown }[]
  plus?: Record<string, unknown>
}

const echange = (e: Echange = {}): Record<string, unknown> => ({
  type: 'assistant',
  sessionId: e.session ?? 's1',
  requestId: e.id ?? 'r1',
  cwd: e.cwd ?? '/projets/site',
  timestamp: ilYA(e.heures ?? 1),
  isSidechain: e.delegue === true,
  message: {
    id: `msg-${e.id ?? 'r1'}`,
    model: 'claude-essai',
    content: [{ type: 'text', text: SECRET }, ...(e.outils ?? []).map((o) => ({ type: 'tool_use', ...o }))],
    usage: { input_tokens: e.nouveaux ?? 1, cache_read_input_tokens: e.relus ?? 100, cache_creation_input_tokens: e.mis ?? 10, output_tokens: e.produits ?? 5 }
  },
  ...e.plus
})

const depuis = (...lignes: unknown[]): Historique => {
  const h = historiqueVide()
  for (const l of lignes) absorber(h, l)
  return h
}
const semaine = (h: Historique, projet?: string): ReturnType<typeof resumer> => resumer(h, { periode: 'semaine', projet, maintenant: MAINTENANT })

describe('absorber', () => {
  it('compte une requête une seule fois, quel que soit le nombre de lignes, avec ses plus grands chiffres', () => {
    const h = depuis(echange({ produits: 2 }), echange({ produits: 40 }), echange({ produits: 40 }))
    expect(semaine(h).totaux).toMatchObject({ requetes: 1, produits: 40, relus: 100, nouveaux: 1, misEnCache: 10 })
  })

  it('ne compte pas deux fois une requête recopiée dans une session reprise', () => {
    const h = depuis(echange({ session: 'origine' }), echange({ session: 'reprise' }))
    expect(semaine(h).totaux).toMatchObject({ requetes: 1, sessions: 1 })
  })

  it('ne retient aucun texte de conversation', () => {
    const h = depuis(echange({ outils: [{ id: 'a', name: 'Bash', input: { command: SECRET } }, { id: 'b', name: 'mcp__carnet__lire', input: { q: SECRET } }, { id: 'c', name: 'Skill', input: { skill: 'pdf', args: SECRET } }] }))
    expect(JSON.stringify(h)).not.toContain(SECRET)
    expect(Object.values(h.appels).map((a) => [a[2], a[3]])).toEqual([['c', 'carnet'], ['s', 'pdf']])
  })

  it('rattache une session au dossier où elle a commencé, même si elle en change ensuite', () => {
    const h = depuis(echange({ id: 'r2', heures: 1, cwd: '/projets/site/sous-dossier' }), echange({ id: 'r1', heures: 3, cwd: '/projets/site' }))
    expect(semaine(h).projets.map((p) => [p.nom, p.sessions])).toEqual([['site', 1]])
  })

  it('ignore ce qui est incomplet, inventé ou sans modèle réel', () => {
    const h = depuis(null, 3, [], {}, { type: 'assistant' }, { sessionId: 's', type: 'user' }, echange({ plus: { timestamp: 'hier' } }), echange({ plus: { message: { model: '<synthetic>', usage: {} } } }))
    expect(semaine(h).totaux.requetes).toBe(0)
    expect(absorber(historiqueVide(), echange({ plus: { message: 'x', cwd: 7 } }))).toBeUndefined()
  })

  it('n’analyse que les lignes utiles', () => {
    expect([ligneUtile('{"usage":{}}'), ligneUtile('{"type":"cost-state"}'), ligneUtile('{"type":"user"}')]).toEqual([true, true, false])
  })
})

describe('resumer', () => {
  it('limite à la période et au dossier choisi, sans perdre la liste des dossiers', () => {
    const h = depuis(echange({ id: 'a', session: 'a', heures: 1 }), echange({ id: 'b', session: 'b', heures: 72, cwd: '/autres/site' }), echange({ id: 'c', session: 'c', heures: 24 * 40 }))
    expect(resumer(h, { periode: 'jour', maintenant: MAINTENANT }).totaux.requetes).toBe(1)
    expect(semaine(h).totaux.requetes).toBe(2)
    const un = semaine(h, cleProjet('/autres/site'))
    expect(un.totaux.requetes).toBe(1)
    // Deux dossiers de même nom sont distingués par leur dossier parent
    expect(un.projets.map((p) => p.nom).sort()).toEqual(['autres/site', 'projets/site'])
    expect(un.jours).toHaveLength(7)
    expect(un.historiqueDepuis).toBe(ilYA(24 * 40))
  })

  it('reconnaît le même dossier quelles que soient les barres et la casse', () => {
    expect(cleProjet('C:\\Projets\\Site')).toBe(cleProjet('c:/projets/site'))
  })

  it('donne la taille de la conversation principale et la part des conversations longues', () => {
    const h = depuis(echange({ id: 'a', heures: 3, relus: 200_000 }), echange({ id: 'b', heures: 2, relus: 1000 }), echange({ id: 'c', heures: 1, relus: 999_000, delegue: true }))
    const r = semaine(h)
    expect(r.sessionsLourdes[0]!.taille).toBe(1016)
    expect(r.partConversationsLongues).toBeCloseTo(200_000 / 1_200_000)
  })

  it('dit le coût indisponible plutôt que nul, et ne compte que les sessions commencées dans la période', () => {
    expect(semaine(depuis(echange())).cout).toBeNull()
    const cout = (session: string, usd: number, heures: number): unknown => ({ type: 'cost-state', sessionId: session, totalCostUSD: usd, startTime: MAINTENANT.getTime() - heures * 3_600_000 })
    const h = depuis(echange({ session: 'a', id: 'a' }), echange({ session: 'b', id: 'b' }), cout('a', 2, 2), cout('a', 5, 2), cout('a', 3, 2), cout('b', 90, 24 * 40))
    expect(semaine(h).cout).toEqual({ usd: 5, sessions: 1 })
  })

  it('compte les skills par session, les connexions par appel et les limites une fois', () => {
    const skill = (id: string, session: string): Echange => ({ id, session, plus: { attributionSkill: 'revue' } })
    const limite = { quotaLimits: { status: 'rejected', rateLimitType: 'five_hour', resetsAt: 123 } }
    const outil = { outils: [{ id: 'o1', name: 'mcp__carnet__lire' }] }
    const h = depuis(echange(skill('a', 's1')), echange(skill('b', 's1')), echange(skill('c', 's2')), echange({ id: 'd', ...outil, plus: limite }), echange({ id: 'e', ...outil, plus: limite }))
    const r = semaine(h)
    expect(r.skills).toEqual([{ nom: 'revue', sessions: 2 }])
    expect(r.connexions).toEqual([{ nom: 'carnet', appels: 1 }])
    expect(r.limitesAtteintes).toBe(1)
  })
})

describe('ce qui dort', () => {
  it('rapproche les noms malgré la ponctuation et le préfixe d’une extension', () => {
    const h = depuis(
      echange({ outils: [{ id: 'a', name: 'Skill', input: { skill: 'compte:pdf' } }, { id: 'b', name: 'mcp__claude_ai_Gmail__lire' }] })
    )
    const installes = [
      { genre: 'skill' as const, nom: 'pdf' },
      { genre: 'skill' as const, nom: 'jamais' },
      { genre: 'connexion' as const, nom: 'claude.ai Gmail' },
      { genre: 'connexion' as const, nom: 'carnet' }
    ]
    expect(sansTrace(installes, h, 0).map((i) => i.nom)).toEqual(['jamais', 'carnet'])
    // Appelé par son nom déclaré ou par le nom de son dossier : il a servi
    expect(sansTrace([{ genre: 'connexion', nom: 'autre', autreNom: 'carnet-inconnu' }, ...installes.map((i) => ({ ...i, autreNom: i.nom }))], h, 0).map((i) => i.nom)).toEqual(['autre', 'jamais', 'carnet'])
  })
})

describe('quotas', () => {
  const releve = (heures: number): unknown => ({ version: 2, samples: [{ t: MAINTENANT.getTime() - 999 * 3_600_000, u: { fh: 99, sd: 99 } }, { t: MAINTENANT.getTime() - heures * 3_600_000, org: 'x', u: { fh: 12, sd: 34 } }] })

  it('ne garde une valeur que tant que sa fenêtre n’est pas dépassée', () => {
    expect(lireQuotas(releve(1), MAINTENANT)).toMatchObject({ cinqHeures: 12, septJours: 34 })
    expect(lireQuotas(releve(6), MAINTENANT)).toMatchObject({ cinqHeures: null, septJours: 34 })
    expect(lireQuotas(releve(200), MAINTENANT)).toMatchObject({ cinqHeures: null, septJours: null })
  })

  it('répond « rien » à un fichier absent ou d’une autre forme', () => {
    for (const n of [null, {}, { samples: 'x' }, { samples: [{ u: {} }] }]) expect(lireQuotas(n, MAINTENANT)).toBeNull()
  })
})

describe('conseils', () => {
  it('au plus trois, et aucun sans mesure qui le porte', () => {
    expect(conseiller({ limitesAtteintes: 0, partConversationsLongues: 0.29, consignesLongues: [], sansTrace: 0 })).toEqual([])
    const tous = conseiller({ limitesAtteintes: 2, partConversationsLongues: 0.5, consignesLongues: [{ projet: 'site', lignes: 400, requetes: 7 }], sansTrace: 3 })
    expect(tous.map((c) => c.sujet)).toEqual(['limite-atteinte', 'conversations-longues', 'consigne-longue'])
  })
})

describe('mesure.lire, sur un faux poste', () => {
  let banc: BancServices
  let lancements = 0
  const journal = '.claude/projects/p/s1.jsonl'
  const lignes = (...v: unknown[]): string => v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n') + '\n'
  const lire = async (projet?: string) => {
    const v = await appeler(banc.s, 'mesure.lire', { periode: 'semaine', ...(projet ? { projet } : {}) })
    if (!v.accord) throw new Error('accord attendu')
    return v
  }

  beforeEach(async () => {
    lancements = 0
    banc = await creerBancServices({ lancer: async () => ({ code: ++lancements, stdout: '' }) })
    banc.s.maintenant = () => MAINTENANT
    await ecrireFichier(banc.home, journal, lignes(echange({ cwd: banc.projet }), '{"usage": ligne coupée', { type: 'user', message: SECRET }))
    await ecrireFichier(banc.home, '.claude/projects/p/s1/subagents/agent-1.jsonl', lignes(echange({ id: 'r2', delegue: true, cwd: banc.projet })))
    await ecrireFichier(banc.home, 'bin/claude.exe', '')
    await ecrireFichier(banc.home, '.claude/skills/oublie/SKILL.md', '---\nname: oublie\n---\nx')
    await ecrireFichier(banc.projet, 'CLAUDE.md', 'ligne\n'.repeat(300))
  })
  afterEach(() => banc.nettoyer())

  it('ne lit rien et ne garde rien sans accord', async () => {
    expect(await appeler(banc.s, 'mesure.lire', { periode: 'semaine' })).toEqual({ accord: false })
    expect(banc.s.mesure.get().requetes).toEqual({})
  })

  it('après accord, compte les sessions et leurs tâches déléguées, et conseille sur pièces', async () => {
    await appeler(banc.s, 'mesure.accorder', { accord: true })
    const v = await lire()
    expect(v.totaux).toMatchObject({ requetes: 2, sessions: 1 })
    expect(v.dormants).toEqual([{ genre: 'skill', nom: 'oublie' }])
    expect(v.conseils.map((c) => [c.sujet, c.valeur])).toEqual([['consigne-longue', 300], ['sans-trace', 1]])
    expect(lancements).toBe(0)
    expect(v.quotas).toBeNull()
    expect(v.cout).toBeNull()
    const garde = await lireFichier(banc.donnees, 'mesure.json')
    expect(garde).not.toContain(SECRET)
    // Un seul projet affiché : « ce qui dort » ne se juge que sur l'ensemble
    expect((await lire(v.projets[0]!.cle)).dormants).toEqual([])
  })

  it('ne relit pas un journal inchangé, ajoute ce qui arrive et garde ce que Claude Code a effacé', async () => {
    await appeler(banc.s, 'mesure.accorder', { accord: true })
    await lire()
    const avant = (await stat(join(banc.donnees, 'mesure.json'))).mtimeMs
    await lire()
    expect((await stat(join(banc.donnees, 'mesure.json'))).mtimeMs).toBe(avant)

    await ecrireFichier(banc.home, journal, lignes(echange({ cwd: banc.projet }), echange({ id: 'r3', cwd: banc.projet })))
    expect((await lire()).totaux.requetes).toBe(3)

    await rm(join(banc.home, '.claude', 'projects'), { recursive: true })
    expect((await lire()).totaux.requetes).toBe(3)
  })

  it('l’historique entier suit la durée de conservation : requêtes, appels, coûts et limites anciens partent, les sessions encore citées restent', async () => {
    const ancien = MAINTENANT.getTime() - 500 * 86_400_000
    const recent = MAINTENANT.getTime() - 3_600_000
    const h = historiqueVide()
    h.requetes['vieille'] = [ancien, 'sv', 'm', 1, 1, 1, 1, 0]
    h.requetes['neuve'] = [recent, 'sl', 'm', 1, 1, 1, 1, 0]
    h.appels['a-vieux'] = [ancien, 'sv', 's', 'seo']
    h.appels['a-neuf'] = [recent, 'sl', 's', 'seo']
    h.couts['sv'] = [1, ancien]
    h.couts['sl'] = [2, recent]
    h.limites['5h|1'] = ancien
    h.limites['5h|2'] = recent
    h.sessions['sv'] = { debut: ancien, projet: '/vieux' }
    h.sessions['sl'] = { debut: ancien, projet: '/long' } // commencée il y a longtemps, mais une requête récente y renvoie
    // Un journal que Claude Code n'a pas encore effacé, avec une très vieille ligne : elle ne doit pas revenir
    await ecrireFichier(banc.home, journal, lignes(echange({ id: 'rv', session: 'sx', heures: 24 * 500, cwd: banc.projet })))
    const bilan = await lireJournaux(join(banc.home, '.claude'), h, MAINTENANT)
    expect(bilan.change).toBe(true)
    // (le faux journal de ce banc apporte aussi une requête récente, « r2 », et sa session)
    expect(Object.keys(h.requetes).sort()).toEqual(['neuve', 'r2'])
    expect(Object.keys(h.appels)).toEqual(['a-neuf'])
    expect(Object.keys(h.couts)).toEqual(['sl'])
    expect(Object.keys(h.limites)).toEqual(['5h|2'])
    expect(Object.keys(h.sessions)).toContain('sl')
    expect(Object.keys(h.sessions)).not.toContain('sv')
    expect(Object.keys(h.sessions)).not.toContain('sx')
  })

  it('efface l’historique et sa copie quand l’accord est retiré', async () => {
    await appeler(banc.s, 'mesure.accorder', { accord: true })
    await lire()
    await appeler(banc.s, 'mesure.accorder', { accord: false })
    expect(banc.s.mesure.get()).toEqual(historiqueVide())
    expect(await lireFichier(banc.donnees, 'mesure.json')).not.toContain('r1')
    await expect(stat(join(banc.donnees, 'mesure.json.bak'))).rejects.toThrow()
  })
})
