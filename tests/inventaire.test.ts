// État des lieux : ce qui est relevé, où, et surtout ce qui ne sort jamais (clés, arguments, adresses complètes).
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { assembler, decrireServeur, type Releve } from '../src/main/core/inventaire'
import { appeler } from '../src/main/services/registre'
import type { Lancer } from '../src/main/fs/processus'
import { ecrireFichier, instantane } from './helpers/disque'
import { creerBancServices, type BancServices } from './helpers/services'

const SECRET = 'sk-SECRET-A-NE-JAMAIS-MONTRER'

const releve = (plus: Partial<Releve>): Releve => ({
  luLe: '2026-12-14T10:00:00.000Z',
  dossier: null,
  claudeCode: [],
  reglages: {},
  skills: [],
  consignes: [],
  plugins: { source: 'complete', entrees: [] },
  application: { presente: false },
  outils: [],
  poses: { partout: [], equipe: [] },
  illisibles: [],
  ...plus
})

const skill = (portee: 'partout' | 'equipe', nom: string, entete = ''): Releve['skills'][number] => ({
  portee,
  nomDossier: nom,
  texte: `---\nname: ${nom}\ndescription: "Description de ${nom}"\n${entete}---\nCorps`
})

describe('decrireServeur', () => {
  it('ne garde que le nom du programme, jamais ses arguments ni ses variables', () => {
    const d = decrireServeur({ command: 'C:\\outils\\npx.cmd', args: ['-y', 'paquet', '--api-key', SECRET], env: { SERVICE_TOKEN: SECRET } })
    expect(d).toEqual({ genre: 'programme', cible: 'npx', cleEnClair: true })
    expect(JSON.stringify(d)).not.toContain(SECRET)
  })

  it('quand toute la ligne de commande est dans un seul champ, ne garde que le programme', () => {
    const cas: [string, string][] = [
      [`outil https://service.example.com/${SECRET}`, 'outil'],
      [`node C:\\srv\\index.js ${SECRET}`, 'node'],
      [`"C:\\Program Files\\x\\outil.exe" --cle=a/${SECRET}`, 'outil'],
      [`C:\\Program Files\\nodejs\\node.exe /chemin/${SECRET}`, 'node'],
      ['C:\\Program Files\\nodejs\\node.exe', 'node']
    ]
    for (const [command, cible] of cas) {
      const d = decrireServeur({ command })
      expect(d.cible).toBe(cible)
      expect(JSON.stringify(d)).not.toContain(SECRET)
    }
  })

  it('ne garde que l’hôte d’une adresse, même si la clé est dedans', () => {
    const d = decrireServeur({ type: 'http', url: `https://service.example.com/mcp/${SECRET}?token=${SECRET}` })
    expect(d).toEqual({ genre: 'en-ligne', cible: 'service.example.com', cleEnClair: true })
  })

  it('ne signale pas une clé passée par une variable', () => {
    expect(decrireServeur({ command: 'node', env: { API_KEY: '${API_KEY}' }, args: ['--token=${T}'] }).cleEnClair).toBe(false)
    expect(decrireServeur({ url: 'https://a.example.com', headers: { Authorization: 'Bearer ${CLE}' } }).cleEnClair).toBe(false)
  })

  it('reconnaît « cmd /c npx » et survit à n’importe quoi', () => {
    expect(decrireServeur({ command: 'cmd', args: ['/c', 'npx', 'x'] }).cible).toBe('npx')
    for (const n of [null, 3, 'x', [], { command: 4, args: 'x', env: 'y' }]) expect(decrireServeur(n).cible).toBe('programme inconnu')
    expect(decrireServeur({ url: 'pas une adresse' }).cible).toBe('adresse illisible')
  })
})

describe('assembler', () => {
  it('met en sommeil selon le réglage le plus précis', () => {
    const v = assembler(
      releve({
        skills: [skill('partout', 'a'), skill('partout', 'b'), skill('partout', 'c', 'disable-model-invocation: true\n'), skill('partout', 'd')],
        reglages: { partout: { skillOverrides: { a: 'off', b: 'name-only', d: 'off' } }, ici: { skillOverrides: { d: 'on' } } }
      })
    )
    expect(v.skills.map((s) => [s.nom, s.sommeil])).toEqual([['a', 'eteint'], ['b', 'nom-seul'], ['c', 'sur-demande'], ['d', 'actif']])
  })

  it('signale le skill du dossier masqué par un skill personnel de même nom', () => {
    const v = assembler(releve({ dossier: '/p', skills: [skill('partout', 'revue'), skill('equipe', 'revue')] }))
    expect(v.skills.map((s) => [s.portee, s.masque])).toEqual([['partout', false], ['equipe', true]])
    expect(v.attention).toEqual([{ sujet: 'skill-masque', nom: 'revue' }])
  })

  it('dit l’état de chaque connexion dans le dossier', () => {
    const serveur = { command: 'node' }
    const claudeJson = {
      mcpServers: { partout: serveur, dort: serveur, double: serveur },
      projects: { 'C:/Projets/Site': { mcpServers: { double: serveur }, disabledMcpServers: ['dort'], enabledMcpjsonServers: ['ok'] } }
    }
    const v = assembler(releve({ dossier: 'c:\\projets\\site', claudeJson, mcpEquipe: { mcpServers: { ok: serveur, non: serveur, attend: serveur } }, reglages: { ici: { disabledMcpjsonServers: ['non'] } } }))
    expect(v.connexions.map((c) => [c.nom, c.portee, c.etat, c.remplacee])).toEqual([
      ['partout', 'partout', 'active', false],
      ['dort', 'partout', 'en-sommeil', false],
      ['double', 'partout', 'active', true],
      ['ok', 'equipe', 'active', false],
      ['non', 'equipe', 'refusee', false],
      ['attend', 'equipe', 'a-approuver', false],
      ['double', 'ici', 'active', false]
    ])
  })

  it('n’accepte les approbations écrites par le dépôt que si la personne a approuvé le dossier', () => {
    const base = { dossier: '/p', mcpEquipe: { mcpServers: { s: { command: 'x' } } }, reglages: { equipe: { enableAllProjectMcpServers: true } } }
    expect(assembler(releve({ ...base, claudeJson: { projects: {} } })).connexions[0]!.etat).toBe('a-approuver')
    expect(assembler(releve({ ...base, claudeJson: { projects: { '/p': { hasTrustDialogAccepted: true } } } })).connexions[0]!.etat).toBe('active')
  })

  it('sans dossier, ne montre que ce qui vaut partout', () => {
    const v = assembler(
      releve({
        claudeJson: { mcpServers: { a: {} } },
        mcpEquipe: { mcpServers: { b: {} } },
        plugins: {
          source: 'complete',
          entrees: [
            { id: 'x@m', scope: 'user', enabled: true, skills: 1, connexions: 0 },
            { id: 'y@m', scope: 'project', projectPath: '/autre', enabled: true, skills: 0, connexions: 0 },
            { id: 'z@synced', scope: 'synced', enabled: true, skills: 2, connexions: 1 }
          ]
        }
      })
    )
    expect(v.connexions.map((c) => c.nom)).toEqual(['a'])
    expect(v.extensions.map((e) => [e.nom, e.portee])).toEqual([['x', 'partout'], ['z', 'compte']])
  })

  it('ne garde qu’une ligne par plugin, la plus précise pour ce dossier', () => {
    const p = { id: 'x@m', enabled: true, skills: 0, connexions: 0 }
    const v = assembler(releve({ dossier: '/p', plugins: { source: 'complete', entrees: [{ ...p, scope: 'user' }, { ...p, scope: 'project', projectPath: '/p', enabled: false }] } }))
    expect(v.extensions).toMatchObject([{ portee: 'equipe', active: false }])
  })

  it('relève les consignes trop longues, l’absence de demande et les clés en clair', () => {
    const v = assembler(
      releve({
        consignes: [{ chemin: 'CLAUDE.md', portee: 'equipe', texte: 'ligne\n'.repeat(201) }, { chemin: 'court.md', portee: 'ici', texte: 'ligne\n'.repeat(200) }],
        reglages: { partout: { permissions: { defaultMode: 'bypassPermissions', deny: ['Read(./.env)'], allow: ['a', 'b'] }, hooks: { Stop: [{ hooks: [{}, {}] }] }, statusLine: {} } },
        claudeJson: { mcpServers: { c: { command: 'x', env: { KEY: 'v' } } } }
      })
    )
    expect(v.attention.map((a) => a.sujet)).toEqual(['sans-demande', 'cle-en-clair', 'consigne-longue'])
    expect(v.consignes.map((c) => c.lignes)).toEqual([201, 200])
    expect(v).toMatchObject({ autorisations: 2, barreEtat: true, protections: [{ portee: 'partout', regle: 'Read(./.env)' }], automatismes: [{ evenement: 'Stop', nombre: 2 }] })
  })
})

describe('inventaire.lire, sur un faux poste', () => {
  let banc: BancServices
  const appels: string[][] = []
  const claude: Lancer = async (_f, args) => {
    appels.push(args)
    if (args[0] === '--version') return { code: 0, stdout: '2.9.9 (Claude Code)' }
    return { code: 0, stdout: JSON.stringify([{ id: 'outil@marche', version: '1.0.0', scope: 'user', enabled: true, installPath: join(banc.home, 'plugin') }]) }
  }

  beforeEach(async () => {
    appels.length = 0
    banc = await creerBancServices({ lancer: claude })
    await ecrireFichier(banc.home, 'bin/claude.exe', '')
    await ecrireFichier(banc.home, 'bin/git.exe', '')
    await ecrireFichier(banc.home, '.claude/skills/perso/SKILL.md', '---\nname: perso\ndescription: Un skill à moi\n---\nx')
    await ecrireFichier(banc.home, '.claude/skills/synced/compte-123/venu/SKILL.md', '---\nname: venu\n---\nx')
    await ecrireFichier(banc.home, '.claude/CLAUDE.md', 'Mes consignes\n')
    await ecrireFichier(banc.home, '.claude/settings.json', '{ ceci n’est pas du JSON')
    await ecrireFichier(banc.home, '.claude.json', JSON.stringify({ mcpServers: { notes: { command: 'node', args: [SECRET], env: { TOKEN: SECRET } } } }))
    await ecrireFichier(banc.home, 'plugin/skills/aider/SKILL.md', 'x')
    await ecrireFichier(banc.home, 'plugin/.mcp.json', '{"mcpServers":{"a":{},"b":{}}}')
    await ecrireFichier(banc.home, 'AppData/Local/Claude-Data/claude_x/claude_desktop_config.json', JSON.stringify({ mcpServers: { bureau: { command: 'uvx' } } }))
    await ecrireFichier(banc.projet, '.claude/skills/equipe/SKILL.md', '---\nname: equipe\n---\nx')
    await ecrireFichier(banc.projet, '.mcp.json', '{"mcpServers":{"partage":{"url":"https://s.example.com/mcp"}}}')
    await ecrireFichier(banc.projet, 'CLAUDE.md', 'Projet\n')
  })
  afterEach(() => banc.nettoyer())

  it('rassemble tout ce qui est installé, sans rien écrire et sans rien démarrer', async () => {
    banc.ecrans.dossiers.push(banc.projet)
    const avant = [await instantane(banc.home), await instantane(banc.projet)]
    expect(await appeler(banc.s, 'inventaire.choisirDossier', undefined)).toBe(true)
    const v = await appeler(banc.s, 'inventaire.lire', { dossier: 'choisi' })

    expect(v.claudeCode).toEqual([{ origine: 'commande', version: '2.9.9' }])
    expect(v.skills.map((s) => [s.nom, s.portee])).toEqual([['equipe', 'equipe'], ['perso', 'partout'], ['venu', 'compte']])
    expect(v.extensions).toMatchObject([{ nom: 'outil', portee: 'partout', skills: 1, connexions: 2 }])
    expect(v.connexions.map((c) => [c.nom, c.portee, c.etat])).toEqual([['notes', 'partout', 'active'], ['partage', 'equipe', 'a-approuver']])
    expect(v.consignes.map((c) => c.chemin)).toEqual(['~/.claude/CLAUDE.md', 'CLAUDE.md'])
    expect(v.application).toEqual({ presente: true, connexions: [{ nom: 'bureau', genre: 'programme', cible: 'uvx', cleEnClair: false }] })
    expect(v.outils.filter((o) => o.present).map((o) => o.nom)).toEqual(['git'])
    expect(v.illisibles).toEqual(['~/.claude/settings.json'])

    // Ni clé ni identifiant de compte ne quittent le processus principal
    expect(JSON.stringify(v)).not.toContain(SECRET)
    expect(JSON.stringify(v)).not.toContain('compte-123')
    // Seules deux commandes en lecture ont été demandées à Claude Code
    expect(appels).toEqual([['--version'], ['plugin', 'list', '--json']])
    expect([await instantane(banc.home), await instantane(banc.projet)]).toEqual(avant)
  })

  it('sans dossier, ne lit rien du projet', async () => {
    const v = await appeler(banc.s, 'inventaire.lire', { dossier: 'aucun' })
    expect(v.dossier).toBeNull()
    expect(v.skills.map((s) => s.nom)).toEqual(['perso', 'venu'])
  })

  it('refuse le dossier personnel entier, comme pour une installation', async () => {
    banc.ecrans.dossiers.push(banc.home)
    await expect(appeler(banc.s, 'inventaire.choisirDossier', undefined)).rejects.toThrow(/dossier personnel/)
  })

  it('dit que la liste des extensions est partielle quand Claude Code ne répond pas', async () => {
    banc.s.lancer = async () => ({ code: 1, stdout: '' })
    await ecrireFichier(banc.home, '.claude/plugins/installed_plugins.json', JSON.stringify({ version: 2, plugins: { 'hors@ligne': [{ scope: 'user', version: '2' }] } }))
    const v = await appeler(banc.s, 'inventaire.lire', { dossier: 'aucun' })
    expect(v.extensionsPartielles).toBe(true)
    expect(v.extensions).toMatchObject([{ nom: 'hors', active: false }])
  })
})
