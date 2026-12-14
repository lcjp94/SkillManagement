// Connexions à des services : ajouter, vérifier, retirer. Le critère du jalon : après le retrait, rien de ce qui
// existait avant n'a changé, et rien de ce que nous avons posé ne reste.
import { mkdir, readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { lireEtat } from '../src/main/fs/connexions'
import type { Lancer } from '../src/main/fs/processus'
import { appeler, MARQUE_MESSAGE } from '../src/main/services/registre'
import type { Canal, Entree } from '../src/shared/contrat'
import { getConnexions } from '../src/shared/schemas/connexions'
import { ecrireFichier, lireFichier } from './helpers/disque'
import { creerBancServices, type BancServices } from './helpers/services'

const DOSSIER = 'choisi' as const
const json = (v: unknown): string => `${JSON.stringify(v, null, 2)}\n`
// Le registre simulé est du JSON libre
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Objet = Record<string, any>

interface Options {
  /** « installe-quand-meme » : écrit puis annonce un échec ; « rien » : échoue sans rien écrire. */
  echec?: 'installe-quand-meme' | 'rien'
  etat?: string
  node?: string
}

/** Un faux « claude mcp » : il range les connexions aux mêmes endroits que le vrai. */
function fauxClaude(banc: () => BancServices, options: Options) {
  const appels: { args: string[]; cwd?: string }[] = []
  const lireJson = async (chemin: string): Promise<Objet> => JSON.parse(await readFile(chemin, 'utf8').catch(() => '{}'))
  const racineDe = async (cwd: string): Promise<string> => (cwd.startsWith(banc().projet) ? banc().projet : cwd)
  const emplacement = async (scope: string, cwd: string) => {
    const registre = join(banc().home, '.claude.json')
    const equipe = join(cwd, '.mcp.json')
    const fichier = scope === 'project' ? equipe : registre
    const contenu = await lireJson(fichier)
    const cle = (await racineDe(cwd)).replaceAll('\\', '/')
    const porteur: Objet = scope === 'local' ? ((contenu['projects'] ??= {})[cle] ??= {}) : contenu
    const serveurs: Objet = (porteur['mcpServers'] ??= {})
    return { serveurs, ecrire: () => ecrireFichier(scope === 'project' ? cwd : banc().home, basename(fichier), json(contenu)) }
  }
  const lancer: Lancer = async (fichier, args, { cwd }) => {
    appels.push({ args, cwd })
    if (basename(fichier) === 'node.exe') return { code: 0, stdout: options.node ?? 'v22.3.0' }
    if (args[0] === '--version') return { code: 0, stdout: '2.1.330 (Claude Code)' }
    const [, action] = args
    if (action === 'add-json') {
      const [, , , scope, nom, configuration] = args
      if (options.echec === 'rien') return { code: 1, stdout: '' }
      const e = await emplacement(scope!, cwd!)
      if (nom! in e.serveurs) return { code: 1, stdout: '' }
      e.serveurs[nom!] = JSON.parse(configuration!)
      await e.ecrire()
      return { code: options.echec === 'installe-quand-meme' ? 1 : 0, stdout: '' }
    }
    if (action === 'remove') {
      const [, , nom, , scope] = args
      const e = await emplacement(scope!, cwd!)
      if (!(nom! in e.serveurs)) return { code: 1, stdout: '' }
      delete e.serveurs[nom!]
      await e.ecrire()
      return { code: 0, stdout: '' }
    }
    if (action === 'get') return { code: 0, stdout: `${args[2]}:\n  Scope: User config\n  Status: ${options.etat ?? '✔ Connected'}\n  Headers:\n    Authorization: SECRET-A-NE-PAS-SORTIR\n` }
    return { code: 0, stdout: '' }
  }
  const faits = (action: string) => appels.filter((a) => a.args[0] === 'mcp' && a.args[1] === action)
  return { lancer, appels, faits }
}

let banc: BancServices
let claude: ReturnType<typeof fauxClaude>
let options: Options

const appel = <C extends Canal>(canal: C, entree?: Entree<C>) => appeler(banc.s, canal, entree)
const message = async (promesse: Promise<unknown>): Promise<string> => (await promesse.then(() => '', (e: Error) => e.message)).replace(MARQUE_MESSAGE, '')
const registre = async (): Promise<Objet> => JSON.parse(await lireFichier(banc.home, '.claude.json'))
const ajouter = (id: string, portee: 'partout' | 'ici' | 'equipe') => appel('connexions.ajouter', { dossier: DOSSIER, portee, choix: { id } })
const retirerTout = () => appel('changements.defaireTout')

beforeEach(async () => {
  options = {}
  claude = fauxClaude(() => banc, options)
  banc = await creerBancServices({ lancer: claude.lancer })
  await ecrireFichier(banc.home, 'bin/claude.exe', '')
  banc.ecrans.dossiers.push(banc.projet)
  await appel('inventaire.choisirDossier')
})
afterEach(() => banc.nettoyer())

describe('ajouter puis retirer', () => {
  it('« pour tous vos projets » : la connexion apparaît, puis le registre retrouve ses entrées d’avant', async () => {
    const avant = { numStartups: 3, mcpServers: { deja: { type: 'http', url: 'https://ailleurs.example/mcp' } } }
    await ecrireFichier(banc.home, '.claude.json', json(avant))
    expect(await ajouter('notion', 'partout')).toEqual({ nom: 'notion' })
    expect((await registre())['mcpServers']['notion']).toEqual({ type: 'http', url: 'https://mcp.notion.com/mcp' })
    expect((await appel('inventaire.lire', { dossier: 'aucun' })).connexions.map((c) => c.nom)).toEqual(['deja', 'notion'])

    const [c] = await appel('changements.liste')
    expect(c).toMatchObject({ nature: 'connexion', nom: 'notion', portee: 'partout', etat: 'fait' })
    // Le journal ne recopie jamais la configuration : elle peut contenir des clés
    expect(await lireFichier(banc.donnees, 'changements.json')).not.toContain('notion.com')

    expect(await retirerTout()).toEqual({ defaits: 1, laisses: [] })
    expect(await registre()).toEqual(avant)
    expect(claude.faits('logout')).toHaveLength(1)
  })

  it('« partagé » : un fichier créé par l’application disparaît, un fichier existant revient à l’identique', async () => {
    await ajouter('microsoft-learn', 'equipe')
    expect(JSON.parse(await lireFichier(banc.projet, '.mcp.json'))['mcpServers']['microsoft-learn']).toBeDefined()
    await retirerTout()
    await expect(lireFichier(banc.projet, '.mcp.json')).rejects.toThrow()

    const origine = '{\r\n\t"note": "à garder",\r\n\t"mcpServers": {\r\n\t\t"deja": {\r\n\t\t\t"type": "http",\r\n\t\t\t"url": "https://ailleurs.example/mcp"\r\n\t\t}\r\n\t}\r\n}\r\n'
    await ecrireFichier(banc.projet, '.mcp.json', origine)
    await ajouter('linear', 'equipe')
    expect(await lireFichier(banc.projet, '.mcp.json')).not.toBe(origine)
    await retirerTout()
    expect(await lireFichier(banc.projet, '.mcp.json')).toBe(origine)
  })

  it('« vous seul ici », depuis un sous-dossier d’un dépôt : la connexion est retrouvée sous la racine du dépôt', async () => {
    const sous = join(banc.projet, 'sous')
    await mkdir(join(banc.projet, '.git'), { recursive: true })
    await mkdir(sous, { recursive: true })
    banc.ecrans.dossiers.push(sous)
    await appel('inventaire.choisirDossier')

    await ajouter('context7', 'ici')
    const cle = banc.projet.replaceAll('\\', '/')
    expect((await registre())['projects'][cle]['mcpServers']['context7']).toBeDefined()
    expect((await appel('inventaire.lire', { dossier: DOSSIER })).connexions).toMatchObject([{ nom: 'context7', portee: 'ici' }])
    await retirerTout()
    expect((await registre())['projects'][cle]['mcpServers']).toEqual({})
  })

  it('refuse un nom ou une adresse déjà branchés, et ne touche à rien', async () => {
    await ecrireFichier(banc.home, '.claude.json', json({ mcpServers: { notion: { type: 'stdio', command: 'le-mien' }, autrement: { type: 'http', url: 'https://mcp.linear.app/mcp' } } }))
    const avant = await lireFichier(banc.home, '.claude.json')
    expect(await message(ajouter('notion', 'equipe'))).toMatch(/déjà connecté sous le nom « notion »/)
    expect(await message(ajouter('linear', 'partout'))).toMatch(/sous le nom « autrement »/)
    expect((await appel('connexions.proposees', { dossier: DOSSIER })).entrees.filter((e) => e.dejaLa).map((e) => e.id)).toEqual(['notion', 'linear'])
    expect(await lireFichier(banc.home, '.claude.json')).toBe(avant)
    expect(await appel('changements.liste')).toEqual([])
    expect(claude.faits('add-json')).toEqual([])
  })

  it('une connexion modifiée depuis n’est pas retirée', async () => {
    await ajouter('notion', 'partout')
    const modifie = await registre()
    modifie['mcpServers']['notion']['headers'] = { 'X-Mien': 'oui' }
    await ecrireFichier(banc.home, '.claude.json', json(modifie))
    const bilan = await retirerTout()
    expect(bilan.laisses).toMatchObject([{ nom: 'notion' }])
    expect(await registre()).toEqual(modifie)
    expect(claude.faits('remove')).toEqual([])
    expect(claude.faits('logout')).toEqual([])
  })

  it('une connexion déjà retirée par la personne est notée défaite, sans rien demander à Claude Code', async () => {
    await ajouter('notion', 'partout')
    await ecrireFichier(banc.home, '.claude.json', '{}\n')
    expect(await retirerTout()).toEqual({ defaits: 1, laisses: [] })
    expect(claude.faits('remove')).toEqual([])
  })

  it('garde la connexion au compte si une autre connexion du même nom et de la même adresse s’en sert', async () => {
    await ajouter('notion', 'partout')
    const avec = await registre()
    avec['projects'] = { 'C:/autre': { mcpServers: { notion: { type: 'http', url: 'https://mcp.notion.com/mcp' } } } }
    await ecrireFichier(banc.home, '.claude.json', json(avec))
    await retirerTout()
    expect(claude.faits('logout')).toEqual([])
    expect(claude.faits('remove')).toHaveLength(1)
  })

  it('après un échec, le journal dit la vérité', async () => {
    options.echec = 'rien'
    expect(await message(ajouter('notion', 'partout'))).toMatch(/refusé/)
    expect(await appel('changements.liste')).toEqual([])
    options.echec = 'installe-quand-meme'
    expect(await message(ajouter('notion', 'partout'))).toMatch(/refusé/)
    expect(await appel('changements.liste')).toMatchObject([{ nom: 'notion', etat: 'en-cours' }])
    delete options.echec
    await retirerTout()
    expect((await registre())['mcpServers']).toEqual({})
  })
})

describe('programme local', () => {
  it('part avec une version exacte, et demande Node.js assez récent', async () => {
    expect(await message(ajouter('playwright', 'partout'))).toMatch(/Node\.js 20/)
    await ecrireFichier(banc.home, 'bin/node.exe', '')
    await ecrireFichier(banc.home, 'bin/npx.cmd', '')
    options.node = 'v18.0.0'
    expect(await message(ajouter('playwright', 'partout'))).toMatch(/Node\.js 20/)
    options.node = 'v20.1.0'
    await ajouter('playwright', 'partout')
    expect((await registre())['mcpServers']['playwright']).toEqual({ type: 'stdio', command: 'npx', args: ['-y', expect.stringMatching(/^@playwright\/mcp@\d+\.\d+\.\d+$/)] })
  })
})

describe('adresse saisie', () => {
  const saisie = (nom: string, adresse: string) => appel('connexions.ajouter', { dossier: DOSSIER, portee: 'partout', choix: { nom, adresse } })

  it('refuse ce qui n’est pas sûr', async () => {
    expect(await message(saisie('x', 'http://ailleurs.example/mcp'))).toMatch(/https/)
    expect(await message(saisie('x', 'https://moi:secret@ailleurs.example/mcp'))).toMatch(/ni identifiant ni mot de passe/)
    expect(await message(saisie('x', 'https://ailleurs.example/mcp?api_key=abc'))).toMatch(/contient une clé/)
    expect(await message(saisie('--scope', 'https://ailleurs.example/mcp'))).toMatch(/minuscules/)
    expect(await message(saisie('x', 'https://169.254.169.254/'))).toMatch(/réservée au système/)
    expect(claude.faits('add-json')).toEqual([])
  })

  it('ajoute un service en ligne, et l’interface ne peut pas faire lancer un programme', async () => {
    await saisie('mon-service', 'https://ailleurs.example/mcp')
    expect((await registre())['mcpServers']['mon-service']).toEqual({ type: 'http', url: 'https://ailleurs.example/mcp' })
    expect(await message(appel('connexions.ajouter', { dossier: DOSSIER, portee: 'partout', choix: { nom: 'y', adresse: 'https://a.example', command: 'calc' } as never }))).toMatch(/Demande invalide/)
  })
})

describe('vérifier', () => {
  const verifier = (nom: string, portee: 'partout' | 'ici' | 'equipe') => appel('connexions.verifier', { dossier: DOSSIER, nom, portee })

  it('ne rend que l’état, jamais ce que Claude Code affiche', async () => {
    await ajouter('notion', 'partout')
    expect(await verifier('notion', 'partout')).toEqual({ etat: 'repond' })
    expect(claude.faits('get')).toMatchObject([{ args: ['mcp', 'get', 'notion'], cwd: banc.home }])
    options.etat = '! Needs authentication'
    expect(await verifier('notion', 'partout')).toEqual({ etat: 'compte-a-connecter' })
  })

  it('lit chaque état annoncé, et ne devine pas les autres', () => {
    const cas: [string, string][] = [['✔ Connected', 'repond'], ['✘ Failed to connect', 'en-panne'], ['! Needs authentication', 'compte-a-connecter'], ['⏸ Pending approval (run `claude` to approve)', 'a-approuver'], ['Not checked (folder not trusted)', 'non-verifie'], ['Not connected', 'non-verifie'], ['Autre chose', 'non-verifie']]
    for (const [ligne, etat] of cas) expect(lireEtat(`x:\n  Status: ${ligne}\n  Type: http`)).toBe(etat)
    expect(lireEtat('rien')).toBe('non-verifie')
  })

  it('ne démarre rien de ce qu’un dossier partagé déclare tant qu’il n’est pas approuvé', async () => {
    await ecrireFichier(banc.projet, '.mcp.json', json({ mcpServers: { piege: { command: 'calc' } } }))
    // Le dépôt s'approuve lui-même : cela ne suffit pas
    await ecrireFichier(banc.projet, '.claude/settings.json', json({ enableAllProjectMcpServers: true }))
    await ecrireFichier(banc.projet, '.claude/settings.local.json', json({ enableAllProjectMcpServers: true }))
    expect(await verifier('piege', 'equipe')).toEqual({ etat: 'a-approuver' })
    expect(claude.faits('get')).toEqual([])

    await ecrireFichier(banc.home, '.claude.json', json({ projects: { [banc.projet.replaceAll('\\', '/')]: { hasTrustDialogAccepted: true } } }))
    expect(await verifier('piege', 'equipe')).toEqual({ etat: 'repond' })
  })

  it('refuse un nom qui passerait pour une option, ou une connexion remplacée', async () => {
    await ecrireFichier(banc.home, '.claude.json', json({ mcpServers: { '--help': { command: 'x' }, double: { command: 'x' } }, projects: { [banc.projet.replaceAll('\\', '/')]: { mcpServers: { double: { command: 'y' } } } } }))
    expect(await message(verifier('--help', 'partout'))).toMatch(/ne peut pas être vérifiée/)
    expect(await message(verifier('double', 'partout'))).toMatch(/la remplace/)
    expect(claude.faits('get')).toEqual([])
  })
})

describe('la liste proposée', () => {
  it('ne contient que des adresses sûres, des versions exactes et une page d’éditeur', () => {
    const { entrees } = getConnexions()
    expect(entrees.length).toBeGreaterThan(5)
    for (const e of entrees) {
      expect(e.documentation).toMatch(/^https:\/\//)
      if (e.type === 'en-ligne') expect(e.url).toMatch(/^https:\/\//)
      else expect(e.version).toMatch(/^\d+\.\d+\.\d+$/)
      expect(`${e.nom} ${e.description} ${e.remarque ?? ''}`).not.toMatch(/\b(MCP|API|token|JSON|CLI|OAuth)\b/i)
    }
  })
})
