// Sommeil, extensions et retour en arrière. Le critère du jalon : après « tout défaire », les fichiers de réglages
// sont identiques, octet pour octet, à ce qu'ils étaient avant.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { analyser, formeDe, mettreEnForme, poser } from '../src/main/core/reglages-claude'
import type { Lancer } from '../src/main/fs/processus'
import { appeler } from '../src/main/services/registre'
import { ecrireFichier, instantane, lireFichier } from './helpers/disque'
import { creerBancServices, type BancServices } from './helpers/services'

const DOSSIER = 'choisi' as const

describe('modifier une entrée de réglages', () => {
  it('rend les mêmes octets quand on pose puis retire, quel que soit le style du fichier', () => {
    for (const origine of ['{\n  "model": "opus"\n}\n', '{\r\n\t"a": [\r\n\t\t1\r\n\t]\r\n}', '﻿{\n    "a": 1\n}\n', '{}\n']) {
      const avec = mettreEnForme(poser(analyser(origine), 'skillOverrides', 'x', 'off'), formeDe(origine))
      expect(analyser(avec)).toMatchObject({ skillOverrides: { x: 'off' } })
      expect(mettreEnForme(poser(analyser(avec), 'skillOverrides', 'x', null, { retirerListeVide: true }), formeDe(avec))).toBe(origine)
    }
  })

  it('remet les rubriques dans leur ordre d’avant', () => {
    const origine = '{\n  "enabledPlugins": {},\n  "model": "opus"\n}'
    expect(mettreEnForme({ model: 'opus', enabledPlugins: {} }, formeDe(origine))).toBe(origine)
  })

  it('ne touche pas aux autres entrées et garde une liste qui existait, même vide', () => {
    const objet = analyser('{"skillOverrides":{"autre":"off"},"model":"opus"}')
    expect(poser(poser(objet, 'skillOverrides', 'x', 'off'), 'skillOverrides', 'x', null, { retirerListeVide: true })).toEqual(objet)
    expect(poser({ enabledPlugins: {} }, 'enabledPlugins', 'a@b', null)).toEqual({ enabledPlugins: {} })
  })

  it('refuse d’écraser ce qu’il ne comprend pas', () => {
    expect(() => analyser('{ // commentaire\n}')).toThrow(/pas lisible/)
    expect(() => analyser('[1]')).toThrow(/pas lisible/)
    expect(() => poser({ skillOverrides: 'tout' }, 'skillOverrides', 'x', 'off')).toThrow(/pas lisible/)
    expect(() => poser({ skillOverrides: { x: ['a'] } }, 'skillOverrides', 'x', null)).toThrow(/pas lisible/)
    expect(() => poser({}, 'skillOverrides', '__proto__', 'off')).toThrow(/ne peut pas/)
  })
})

/** Un faux « claude plugin » : il tient la liste et écrit « enabledPlugins » comme le vrai. */
function fauxClaude(banc: () => BancServices, options: { dependances?: Record<string, string[]>; echec?: 'installe-quand-meme' | 'rien' } = {}) {
  const installes: { id: string; scope: string; projectPath?: string }[] = []
  const appels: string[][] = []
  const fichierDe = (scope: string): string =>
    scope === 'user' ? join(banc().home, '.claude', 'settings.json') : join(banc().projet, '.claude', scope === 'project' ? 'settings.json' : 'settings.local.json')
  const lireReglages = async (scope: string): Promise<{ texte: string | null; objet: Record<string, unknown> }> => {
    const texte = await readFile(fichierDe(scope), 'utf8').catch(() => null)
    return { texte, objet: analyser(texte) }
  }
  const regler = async (scope: string, id: string, valeur: boolean | null): Promise<void> => {
    const { texte, objet } = await lireReglages(scope)
    // Comme le vrai : la liste reste, même vide, après un retrait
    const relatif = scope === 'user' ? '.claude/settings.json' : `.claude/settings${scope === 'local' ? '.local' : ''}.json`
    const trie = Object.fromEntries(Object.entries(poser(objet, 'enabledPlugins', id, valeur)).sort(([a], [b]) => a.localeCompare(b)))
    await ecrireFichier(scope === 'user' ? banc().home : banc().projet, relatif, mettreEnForme(trie, { ...formeDe(texte), rubriques: [] }))
  }
  const liste = async () => Promise.all(installes.map(async (p) => ({ ...p, enabled: (((await lireReglages(p.scope)).objet['enabledPlugins'] ?? {}) as Record<string, unknown>)[p.id] === true })))
  const disponibles = [
    { pluginId: 'outil@claude-plugins-official', name: 'outil', description: 'Aide à la rédaction', marketplaceName: 'claude-plugins-official', source: './plugins/outil', installCount: 10 },
    { pluginId: 'autre@claude-plugins-official', name: 'autre', description: 'Vérifie le référencement', marketplaceName: 'claude-plugins-official', source: { source: 'git-subdir', url: 'https://moi:secret@github.com/a/b.git', sha: 'abcdef0123456789' }, installCount: 99 },
    { pluginId: 'commande@claude-plugins-official', name: 'commande', marketplaceName: 'claude-plugins-official', source: { source: 'command' } },
    { pluginId: 'etranger@ailleurs', name: 'etranger', marketplaceName: 'ailleurs', source: './x' },
    { illisible: true }
  ]
  const lancer: Lancer = async (_f, args) => {
    appels.push(args)
    if (args[0] === '--version') return { code: 0, stdout: '2.1.330 (Claude Code)' }
    const [, action, id = '', , scope = ''] = args
    if (action === 'list') return { code: 0, stdout: JSON.stringify(args.includes('--available') ? { installed: await liste(), available: disponibles } : await liste()) }
    const chemin = scope === 'user' ? {} : { projectPath: banc().projet }
    if (action === 'install') {
      if (options.echec === 'rien') return { code: 1, stdout: '' }
      for (const nouveau of [id, ...(options.dependances?.[id] ?? [])]) {
        installes.push({ id: nouveau, scope, ...chemin })
        await regler(scope, nouveau, true)
      }
      return { code: options.echec === 'installe-quand-meme' ? 1 : 0, stdout: '' }
    }
    if (action === 'uninstall') {
      const rang = installes.findIndex((p) => p.id === id && p.scope === scope)
      if (rang < 0) return { code: 1, stdout: '' }
      installes.splice(rang, 1)
      await regler(scope, id, null)
      return { code: 0, stdout: '' }
    }
    return { code: 1, stdout: '' }
  }
  return { lancer, installes, appels }
}

describe('changements', () => {
  let banc: BancServices
  let claude: ReturnType<typeof fauxClaude>
  let options: Parameters<typeof fauxClaude>[1]

  async function monter(): Promise<void> {
    claude = fauxClaude(() => banc, options)
    banc = await creerBancServices({ lancer: claude.lancer })
    await ecrireFichier(banc.home, 'bin/claude.exe', '')
    await ecrireFichier(banc.home, '.claude/skills/redaction/SKILL.md', '---\nname: redaction\ndescription: "Rédiger"\n---\nCorps')
    await ecrireFichier(banc.projet, '.claude/skills/revue/SKILL.md', '---\nname: revue\ndescription: "Relire"\n---\nCorps')
    banc.ecrans.dossiers.push(banc.projet)
    await appeler(banc.s, 'inventaire.choisirDossier', undefined)
  }

  beforeEach(() => {
    options = {}
  })
  afterEach(() => banc.nettoyer())

  const reglagesPerso = () => lireFichier(banc.home, '.claude/settings.json')
  const vueSkill = async (nom: string) => (await appeler(banc.s, 'inventaire.lire', { dossier: DOSSIER })).skills.find((s) => s.nom === nom)!
  const sommeil = (nom: string, ou: 'partout' | 'ici' = 'partout') => appeler(banc.s, 'changements.skill', { dossier: DOSSIER, nom, action: 'sommeil', ou })
  const reveil = (nom: string) => appeler(banc.s, 'changements.skill', { dossier: DOSSIER, nom, action: 'reveil', ou: 'partout' })

  it('met en sommeil partout, réveille, et le fichier revient à l’identique', async () => {
    await monter()
    const origine = '{\n  "model": "opus",\n  "permissions": {\n    "deny": []\n  }\n}\n'
    await ecrireFichier(banc.home, '.claude/settings.json', origine)

    expect(await sommeil('redaction')).toEqual({ message: null })
    expect(analyser(await reglagesPerso())).toMatchObject({ model: 'opus', skillOverrides: { redaction: 'user-invocable-only' } })
    expect((await vueSkill('redaction')).sommeil).toBe('sur-demande')
    expect((await appeler(banc.s, 'changements.liste', undefined))[0]).toMatchObject({ nature: 'skill', nom: 'redaction', etat: 'fait', dossier: null })

    expect(await reveil('redaction')).toEqual({ message: null })
    expect(await reglagesPerso()).toBe(origine)
    expect((await appeler(banc.s, 'changements.liste', undefined))[0]).toMatchObject({ etat: 'defait' })
  })

  it('« dans ce dossier » écrit un réglage privé ; tout défaire ne laisse aucune trace', async () => {
    await monter()
    const avantProjet = await instantane(banc.projet)
    const avantPerso = await instantane(banc.home)

    await sommeil('redaction', 'ici')
    await sommeil('revue', 'ici')
    expect(analyser(await lireFichier(banc.projet, '.claude/settings.local.json'))).toEqual({ skillOverrides: { redaction: 'user-invocable-only', revue: 'user-invocable-only' } })
    expect((await instantane(banc.home))['.claude/settings.json']).toBeUndefined()

    expect(await appeler(banc.s, 'changements.defaireTout', undefined)).toEqual({ defaits: 2, laisses: [] })
    expect(await instantane(banc.projet)).toEqual(avantProjet)
    expect(await instantane(banc.home)).toEqual(avantPerso)
  })

  it('réveille un skill mis en sommeil par la personne, sans toucher au fichier partagé de l’équipe', async () => {
    await monter()
    const equipe = '{"skillOverrides":{"revue":"off"}}'
    await ecrireFichier(banc.projet, '.claude/settings.json', equipe)

    await reveil('revue')
    expect(await lireFichier(banc.projet, '.claude/settings.json')).toBe(equipe)
    expect(analyser(await lireFichier(banc.projet, '.claude/settings.local.json'))).toEqual({ skillOverrides: { revue: 'on' } })
    expect((await vueSkill('revue')).sommeil).toBe('actif')

    await appeler(banc.s, 'changements.defaireTout', undefined)
    expect((await instantane(banc.projet))['.claude/settings.local.json']).toBeUndefined()
  })

  it('laisse en place ce qui a été modifié depuis', async () => {
    await monter()
    await sommeil('redaction')
    await writeFile(join(banc.home, '.claude', 'settings.json'), '{"skillOverrides":{"redaction":"name-only"}}')
    const id = (await appeler(banc.s, 'changements.liste', undefined))[0]!.id
    expect((await appeler(banc.s, 'changements.defaire', { id })).laisses).toHaveLength(1)
    expect(await reglagesPerso()).toBe('{"skillOverrides":{"redaction":"name-only"}}')
    expect((await appeler(banc.s, 'changements.liste', undefined))[0]!.etat).toBe('laisse')
    await expect(appeler(banc.s, 'changements.defaire', { id })).rejects.toThrow(/déjà été défait/)
  })

  it('ne modifie pas un fichier de réglages illisible', async () => {
    await monter()
    await ecrireFichier(banc.home, '.claude/settings.json', '{ pas du JSON')
    await expect(sommeil('redaction')).rejects.toThrow(/SM\|.*pas lisible/)
    expect(await reglagesPerso()).toBe('{ pas du JSON')
    expect(await appeler(banc.s, 'changements.liste', undefined)).toEqual([])
  })

  it('refuse un skill inconnu', async () => {
    await monter()
    await expect(sommeil('__proto__')).rejects.toThrow(/plus là/)
    await expect(sommeil('jamais-vu')).rejects.toThrow(/plus là/)
  })

  it('ne propose que la place de marché d’Anthropic, sans « commande » ni identifiants d’adresse', async () => {
    await monter()
    const r = await appeler(banc.s, 'extensions.disponibles', { recherche: '' })
    expect(r.entrees.map((e) => e.id)).toEqual(['autre@claude-plugins-official', 'outil@claude-plugins-official'])
    expect(r.entrees[0]).toMatchObject({ source: 'github.com/a/b', version: 'abcdef012345' })
    expect(JSON.stringify(r)).not.toContain('secret')
    expect((await appeler(banc.s, 'extensions.disponibles', { recherche: 'redaction' })).entrees.map((e) => e.nom)).toEqual(['outil'])
    for (const id of ['etranger@ailleurs', 'commande@claude-plugins-official', '--help@claude-plugins-official']) {
      await expect(appeler(banc.s, 'extensions.installer', { dossier: 'aucun', id, portee: 'partout' })).rejects.toThrow(/pas proposée/)
    }
    expect(claude.appels.filter((a) => a[1] === 'install')).toEqual([])
  })

  it('installe une extension puis la retire : réglages identiques', async () => {
    await monter()
    await ecrireFichier(banc.home, '.claude/settings.json', '{\n  "model": "opus",\n  "autoUpdates": false\n}\n')
    const avantPerso = await instantane(banc.home)
    const avantProjet = await instantane(banc.projet)

    await appeler(banc.s, 'extensions.installer', { dossier: 'aucun', id: 'outil@claude-plugins-official', portee: 'partout' })
    await appeler(banc.s, 'extensions.installer', { dossier: DOSSIER, id: 'autre@claude-plugins-official', portee: 'ici' })
    expect(claude.installes.map((p) => `${p.id} ${p.scope}`)).toEqual(['outil@claude-plugins-official user', 'autre@claude-plugins-official local'])
    // Jamais d'accord donné d'office à une commande
    expect(claude.appels.flat()).not.toContain('-y')
    await expect(appeler(banc.s, 'extensions.installer', { dossier: 'aucun', id: 'outil@claude-plugins-official', portee: 'partout' })).rejects.toThrow(/déjà installée/)

    expect(await appeler(banc.s, 'changements.defaireTout', undefined)).toEqual({ defaits: 2, laisses: [] })
    expect(claude.installes).toEqual([])
    expect(await instantane(banc.home)).toEqual(avantPerso)
    expect(await instantane(banc.projet)).toEqual(avantProjet)
    expect(claude.appels.filter((a) => a[1] === 'uninstall').every((a) => a.includes('--keep-data'))).toBe(true)
  })

  it('désigne un skill par le nom de son dossier, comme Claude Code', async () => {
    await monter()
    await ecrireFichier(banc.home, '.claude/skills/mon-dossier/SKILL.md', '---\nname: autre-nom\ndescription: "x"\n---\n')
    await sommeil('autre-nom')
    expect(analyser(await reglagesPerso())).toEqual({ skillOverrides: { 'mon-dossier': 'user-invocable-only' } })
    expect((await vueSkill('autre-nom')).sommeil).toBe('sur-demande')
  })

  it('désactive puis réactive une extension ; retirer défait aussi la désactivation', async () => {
    await monter()
    const id = 'outil@claude-plugins-official'
    const regler = (action: 'activer' | 'desactiver', ou: 'partout' | 'ici' = 'ici') => appeler(banc.s, 'changements.extension', { dossier: DOSSIER, id, action, ou })
    await appeler(banc.s, 'extensions.installer', { dossier: 'aucun', id, portee: 'partout' })
    const installe = await reglagesPerso()

    await regler('desactiver')
    expect(analyser(await lireFichier(banc.projet, '.claude/settings.local.json'))).toEqual({ enabledPlugins: { [id]: false } })
    expect(await reglagesPerso()).toBe(installe)
    await regler('desactiver', 'partout')
    expect(analyser(await reglagesPerso())).toEqual({ enabledPlugins: { [id]: false } })

    const installation = (await appeler(banc.s, 'changements.liste', undefined)).at(-1)!
    expect(installation.nature).toBe('extension-installee')
    await appeler(banc.s, 'changements.defaire', { id: installation.id })
    expect(claude.installes).toEqual([])
    expect((await appeler(banc.s, 'changements.liste', undefined)).every((c) => c.etat === 'defait')).toBe(true)
    expect((await instantane(banc.home))['.claude/settings.json']).toBeUndefined()
    expect((await instantane(banc.projet))['.claude/settings.local.json']).toBeUndefined()
  })

  it('retire aussi ce qui a été installé par dépendance', async () => {
    options = { dependances: { 'outil@claude-plugins-official': ['socle@claude-plugins-official'] } }
    await monter()
    await appeler(banc.s, 'extensions.installer', { dossier: 'aucun', id: 'outil@claude-plugins-official', portee: 'partout' })
    await appeler(banc.s, 'changements.defaireTout', undefined)
    expect(claude.installes).toEqual([])
  })

  it('après un échec, ne note que ce qui a réellement été installé', async () => {
    options = { echec: 'rien' }
    await monter()
    const demande = { dossier: 'aucun' as const, id: 'outil@claude-plugins-official', portee: 'partout' as const }
    await expect(appeler(banc.s, 'extensions.installer', demande)).rejects.toThrow(/SM\|Claude Code a refusé/)
    expect(await appeler(banc.s, 'changements.liste', undefined)).toEqual([])

    await banc.nettoyer()
    options = { echec: 'installe-quand-meme' }
    await monter()
    await expect(appeler(banc.s, 'extensions.installer', demande)).rejects.toThrow(/refusé/)
    expect((await appeler(banc.s, 'changements.liste', undefined))[0]).toMatchObject({ etat: 'en-cours' })
    await appeler(banc.s, 'changements.defaireTout', undefined)
    expect(claude.installes).toEqual([])
  })

  it('sans Claude Code, le sommeil marche mais pas les extensions', async () => {
    banc = await creerBancServices()
    await ecrireFichier(banc.home, '.claude/skills/redaction/SKILL.md', '---\nname: redaction\n---\n')
    await appeler(banc.s, 'changements.skill', { dossier: 'aucun', nom: 'redaction', action: 'sommeil', ou: 'partout' })
    await expect(appeler(banc.s, 'extensions.disponibles', { recherche: '' })).rejects.toThrow(/pas été trouvé/)
    await expect(appeler(banc.s, 'changements.skill', { dossier: 'aucun', nom: 'redaction', action: 'reveil', ou: 'ici' })).rejects.toThrow(/dossier/)
  })
})
