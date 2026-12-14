// Outils de l'ordinateur : installer, retirer. Le critère du jalon : rien de ce qui était là avant n'est retiré.
import { existsSync } from 'node:fs'
import { rm, unlink } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { posteAJour, posteReel } from '../src/main/fs/claude-code'
import { trouverCommande } from '../src/main/fs/outils'
import { lirePathInscrit, retirerDossiersDisparus } from '../src/main/fs/path-windows'
import { lancerReel, type Lancer } from '../src/main/fs/processus'
import { appeler, MARQUE_MESSAGE } from '../src/main/services/registre'
import type { Canal, Entree } from '../src/shared/contrat'
import { getOutils } from '../src/shared/schemas/outils'
import { ecrireFichier } from './helpers/disque'
import { creerBancServices, type BancServices } from './helpers/services'

const WINGET_ABSENT = 0x8a150014
const COMMANDES: Record<string, string> = { 'jqlang.jq': 'jq', 'OpenJS.NodeJS.LTS': 'node', 'GitHub.cli': 'gh' }

interface Options {
  /** Code de sortie de « winget list » quand il ne sait pas répondre. */
  panne?: boolean
  /** « rien » : échoue sans rien installer ; « installe-quand-meme » : installe puis annonce un échec. */
  echec?: 'rien' | 'installe-quand-meme'
  node?: string
  /** Vrai : l'installateur ajoute au PATH le dossier du programme, et l'y laisse au retrait (constaté). */
  ajouteAuPath?: boolean
  pathIllisible?: boolean
}

/** Un faux « winget » et un faux « npm » : ils posent et retirent de vrais fichiers dans le faux dossier personnel. */
function fauxInstallateurs(banc: () => BancServices, options: Options) {
  const winget = new Map<string, string>()
  const npm = new Map<string, string>()
  const appels: string[] = []
  const inscrit = { personnel: ['C:\\Deja'] }
  const dossierDe = (id: string): string => join(banc().home, 'paquets', id)
  const bin = (...p: string[]): string => join(banc().home, 'bin', ...p)
  const poser = (chemin: string, contenu = ''): Promise<void> => ecrireFichier(banc().home, `bin/${chemin}`, contenu)
  const poserNode = async (): Promise<void> => {
    await poser('node.exe')
    await poser('node_modules/npm/bin/npm-cli.js')
  }
  const lancer: Lancer = async (fichier, args, o) => {
    const programme = basename(fichier)
    if (programme === 'powershell.exe') {
      if (options.pathIllisible) return { code: 1, stdout: '' }
      const retirer = o.env!['SM_PATH_RETIRER']
      if (args.at(-1)!.includes('SetValue')) inscrit.personnel = inscrit.personnel.filter((d) => !(JSON.parse(retirer!) as string[]).includes(d))
      return { code: 0, stdout: JSON.stringify({ machine: '', personnel: inscrit.personnel.join(';') }) }
    }
    if (programme === 'winget.exe') {
      const [action, , id] = args as [string, string, string]
      appels.push(`winget ${action} ${id}`)
      if (action === 'list') {
        if (options.panne) return { code: 1, stdout: '' }
        const v = winget.get(id)
        return v ? { code: 0, stdout: `Nom  ID  Version\n----\nUn outil ${id} ${v} 9.9\n` } : { code: WINGET_ABSENT, stdout: '' }
      }
      if (action === 'install') {
        if (options.echec === 'rien') return { code: 1, stdout: '' }
        winget.set(id, '1.8.2')
        if (id === 'OpenJS.NodeJS.LTS') await poserNode()
        else await poser(`${COMMANDES[id]}.exe`)
        if (options.ajouteAuPath) {
          await ecrireFichier(banc().home, `paquets/${id}/programme`, '')
          inscrit.personnel.push(dossierDe(id))
        }
        return { code: options.echec === 'installe-quand-meme' ? 1 : 0, stdout: '' }
      }
      winget.delete(id)
      await unlink(bin(`${COMMANDES[id]}.exe`))
      await rm(dossierDe(id), { recursive: true, force: true })
      return { code: 0, stdout: '' }
    }
    if (programme === 'node.exe' && args[0]!.endsWith('npm-cli.js')) {
      const [, action] = args as [string, string]
      appels.push(`npm ${args.slice(1).join(' ')}`)
      if (action === 'root') return { code: 0, stdout: `${bin('global')}\n` }
      if (action === 'ls') {
        const nom = args.at(-1)!
        const v = npm.get(nom)
        return { code: v ? 0 : 1, stdout: JSON.stringify(v ? { dependencies: { [nom]: { version: v } } } : {}) }
      }
      if (action === 'install') {
        const [nom, version] = args[3]!.split('@') as [string, string]
        npm.set(nom, version)
        await poser(`global/${nom}/package.json`, JSON.stringify({ bin: { netlify: 'bin/run.js' } }))
        await poser('netlify.cmd')
      } else {
        npm.delete(args[3]!)
        await unlink(bin('netlify.cmd'))
      }
      return { code: 0, stdout: '' }
    }
    if (programme === 'node.exe') return { code: 0, stdout: args[0] === '--version' ? (options.node ?? 'v22.15.0') : '1.0.0' }
    return { code: 0, stdout: '1.0.0' }
  }
  const faits = (debut: string): string[] => appels.filter((a) => a.startsWith(debut))
  return { lancer, winget, npm, appels, faits, poser, poserNode, inscrit, dossierDe }
}

let banc: BancServices
let faux: ReturnType<typeof fauxInstallateurs>
let options: Options

const appel = <C extends Canal>(canal: C, entree?: Entree<C>) => appeler(banc.s, canal, entree)
const message = async (promesse: Promise<unknown>): Promise<string> => (await promesse.then(() => '', (e: Error) => e.message)).replace(MARQUE_MESSAGE, '')
const ajouter = (id: string) => appel('outils.ajouter', { id, accord: true })
const journal = () => banc.s.changements.get().changements
const present = (nom: string): boolean => existsSync(join(banc.home, 'bin', nom))

beforeEach(async () => {
  options = {}
  faux = fauxInstallateurs(() => banc, options)
  banc = await creerBancServices({ lancer: faux.lancer })
  await faux.poser('winget.exe')
  banc.s.poste.registre = { powershell: 'powershell.exe', rubrique: 'Environment' }
})
afterEach(() => banc.nettoyer())

describe('installer puis retirer', () => {
  it('un outil absent s’installe, est noté avec sa version, puis se retire', async () => {
    expect(await ajouter('jq')).toEqual({ version: '1.8.2', lancee: true, connexion: null })
    expect(journal()).toMatchObject([{ nature: 'outil', nom: 'jq', apres: '1.8.2', etat: 'fait', outil: { paquet: 'winget:jqlang.jq' } }])
    expect((await appel('inventaire.lire', { dossier: 'aucun' })).outils.find((o) => o.nom === 'jq')?.present).toBe(true)

    expect(await appel('changements.defaireTout')).toEqual({ defaits: 1, laisses: [] })
    expect(present('jq.exe')).toBe(false)
    expect(faux.winget.size).toBe(0)
  })

  it('indique comment relier son compte, et refuse sans accord ou hors de la liste', async () => {
    expect((await ajouter('gh')).connexion).toBe('gh auth login')
    expect(await message(appel('outils.ajouter', { id: 'jq' } as never))).toMatch(/Demande invalide/)
    expect(await message(ajouter('un-autre'))).toMatch(/pas proposé/)
    expect(faux.faits('winget install')).toEqual(['winget install GitHub.cli'])
  })
})

describe('ce qui était déjà là', () => {
  it('une commande présente, même inconnue de winget, n’est ni installée ni retirable', async () => {
    await faux.poser('jq.exe')
    expect(await message(ajouter('jq'))).toMatch(/déjà là/)
    expect((await appel('outils.proposes')).entrees.find((o) => o.id === 'jq')?.dejaLa).toBe(true)
    expect(faux.faits('winget install')).toEqual([])
    expect(journal()).toEqual([])
  })

  it('un logiciel que seul winget connaît est aussi reconnu', async () => {
    faux.winget.set('jqlang.jq', '1.6')
    expect(await message(ajouter('jq'))).toMatch(/déjà là/)
    expect(faux.faits('winget install')).toEqual([])
    expect(journal()).toEqual([])
  })

  it('si la présence ne peut pas être vérifiée, rien n’est installé ni retiré', async () => {
    options.panne = true
    expect(await message(ajouter('jq'))).toMatch(/pas pu être vérifiée/)
    expect(faux.faits('winget install')).toEqual([])
    delete options.panne
    await ajouter('jq')
    options.panne = true
    expect((await appel('changements.defaireTout')).laisses).toMatchObject([{ nom: 'jq', raison: expect.stringMatching(/pas pu être vérifiée/) }])
    expect(faux.faits('winget uninstall')).toEqual([])
    expect(journal()).toMatchObject([{ etat: 'fait' }])
  })
})

describe('ce qui a changé depuis', () => {
  it('un outil mis à jour n’est pas retiré', async () => {
    await ajouter('jq')
    faux.winget.set('jqlang.jq', '1.9')
    expect((await appel('changements.defaireTout')).laisses).toMatchObject([{ nom: 'jq' }])
    expect(faux.faits('winget uninstall')).toEqual([])
    expect(present('jq.exe')).toBe(true)
  })

  it('un outil réinstallé à la même version par quelqu’un d’autre n’est pas retiré', async () => {
    await ajouter('jq')
    expect(journal()[0]!.outil!.temoin).toBeDefined()
    await banc.s.changements.update((j) => void (j.changements[0]!.outil!.temoin = '1'))
    expect((await appel('changements.defaireTout')).laisses).toHaveLength(1)
    expect(faux.faits('winget uninstall')).toEqual([])
  })

  it('après une installation interrompue, un outil présent n’est jamais retiré', async () => {
    await ajouter('jq')
    await banc.s.changements.update((j) => void (j.changements[0]!.etat = 'en-cours'))
    expect((await appel('changements.defaireTout')).laisses).toHaveLength(1)
    expect(faux.faits('winget uninstall')).toEqual([])
  })

  it('un outil déjà retiré par la personne est noté défait, sans rien désinstaller', async () => {
    await ajouter('jq')
    faux.winget.clear()
    expect(await appel('changements.defaireTout')).toEqual({ defaits: 1, laisses: [] })
    expect(faux.faits('winget uninstall')).toEqual([])
  })
})

describe('après un échec, le journal dit la vérité', () => {
  it('rien d’installé : rien de noté ; installé malgré l’erreur : noté, et retirable', async () => {
    options.echec = 'rien'
    expect(await message(ajouter('jq'))).toMatch(/n’a pas abouti/)
    expect(journal()).toEqual([])
    options.echec = 'installe-quand-meme'
    expect(await message(ajouter('jq'))).toMatch(/n’a pas abouti/)
    expect(journal()).toMatchObject([{ nom: 'jq', etat: 'fait' }])
    delete options.echec
    await appel('changements.defaireTout')
    expect(present('jq.exe')).toBe(false)
  })
})

describe('la trace laissée dans le PATH', () => {
  it('est enlevée au retrait, sans toucher aux autres entrées', async () => {
    options.ajouteAuPath = true
    await ajouter('jq')
    expect(journal()[0]!.outil!.path).toEqual([faux.dossierDe('jqlang.jq')])
    faux.inscrit.personnel.push('C:\\Ajoute\\Ensuite')
    await appel('changements.defaireTout')
    expect(faux.inscrit.personnel).toEqual(['C:\\Deja', 'C:\\Ajoute\\Ensuite'])
  })

  it('est aussi enlevée quand la personne a déjà retiré l’outil', async () => {
    options.ajouteAuPath = true
    await ajouter('jq')
    faux.winget.clear()
    await rm(faux.dossierDe('jqlang.jq'), { recursive: true })
    await appel('changements.defaireTout')
    expect(faux.inscrit.personnel).toEqual(['C:\\Deja'])
  })

  it('une entrée dont le dossier existe encore reste', async () => {
    options.ajouteAuPath = true
    await ajouter('jq')
    faux.winget.clear()
    await appel('changements.defaireTout')
    expect(faux.inscrit.personnel).toContain(faux.dossierDe('jqlang.jq'))
  })

  it('une entrée d’avant l’installation, ou un PATH illisible à ce moment, ne sont jamais corrigés', async () => {
    faux.inscrit.personnel.push(faux.dossierDe('jqlang.jq'))
    options.ajouteAuPath = true
    await ajouter('jq')
    expect(journal()[0]!.outil!.path).toBeUndefined()
    await appel('changements.defaireTout')
    expect(faux.inscrit.personnel).toContain(faux.dossierDe('jqlang.jq'))

    options.pathIllisible = true
    await ajouter('gh')
    delete options.pathIllisible
    expect(journal().at(-1)!.outil!.path).toBeUndefined()
  })
})

describe.runIf(process.platform === 'win32')('les scripts du PATH, sur une clé de registre jetable', () => {
  const rubrique = `Software\\SkillManagement-essai-${process.pid}`
  const powershell = join(process.env['SystemRoot'] ?? '', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const ps = async (script: string): Promise<string> =>
    (await lancerReel(powershell, ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);${script}`], { timeoutMs: 30_000 })).stdout.trim()
  const ouvrir = `$k=[Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('${rubrique}')`

  afterEach(() => ps(`[Microsoft.Win32.Registry]::CurrentUser.DeleteSubKey('${rubrique}',$false)`))

  it('lisent les accents, ne retirent que l’entrée demandée et gardent le reste à l’identique', async () => {
    await ps(`${ouvrir};$k.SetValue('Path','C:\\Windows;%TEMP%\\gardé;C:\\Dossier é absent;;C:\\Autre absent;','ExpandString')`)
    const registre = { powershell, rubrique }
    expect((await lirePathInscrit(registre, lancerReel))?.personnel).toEqual(['C:\\Windows', '%TEMP%\\gardé', 'C:\\Dossier é absent', 'C:\\Autre absent'])
    const candidats = ['C:\\Windows', 'C:\\Dossier é absent', 'C:\\Jamais inscrit', '%SM_INCONNUE%\\x']
    expect(await retirerDossiersDisparus(registre, lancerReel, candidats)).toEqual(['C:\\Dossier é absent'])
    expect(await ps(`${ouvrir};"$($k.GetValueKind('Path'))|$($k.GetValue('Path','','DoNotExpandEnvironmentNames'))"`)).toBe('ExpandString|C:\\Windows;%TEMP%\\gardé;;C:\\Autre absent;')
  }, 60_000)
})

describe('outils installés avec Node.js', () => {
  it('demandent un Node.js assez récent, avec une version exacte', async () => {
    await faux.poserNode()
    options.node = 'v22.1.0'
    expect((await appel('outils.proposes')).entrees.find((o) => o.id === 'netlify')?.manque).toBe('Node.js 22.13 ou plus récent')
    expect(await message(ajouter('netlify'))).toMatch(/22\.13/)
    options.node = 'v22.13.0'
    expect(await ajouter('netlify')).toEqual({ version: '27.29.0', lancee: true, connexion: 'netlify login' })
    expect(faux.faits('npm install')).toEqual(['npm install --global netlify-cli@27.29.0 --no-fund --no-audit'])
    await appel('changements.defaireTout')
    expect(faux.npm.size).toBe(0)
  })

  it('un paquet déjà là n’est pas touché', async () => {
    await faux.poserNode()
    faux.npm.set('netlify-cli', '1.0.0')
    expect(await message(ajouter('netlify'))).toMatch(/déjà là/)
    expect(faux.faits('npm install')).toEqual([])
  })

  it('Node.js posé par l’application ne se retire qu’après les outils qui en dépendent', async () => {
    await ajouter('node')
    await ajouter('netlify')
    const [node] = journal()
    expect(await message(appel('changements.defaire', { id: node!.id }))).toMatch(/Retirez d’abord les outils/)
    expect(faux.faits('winget uninstall')).toEqual([])
    expect(await appel('changements.defaireTout')).toEqual({ defaits: 2, laisses: [] })
    expect(faux.winget.size + faux.npm.size).toBe(0)
  })
})

describe('détection', () => {
  it('relit le PATH de Windows : un outil installé depuis le démarrage est vu', async () => {
    const lancer: Lancer = async () => ({ code: 0, stdout: JSON.stringify({ machine: '%SM_ESSAI%\\bin;C:\\Deja', personnel: 'C:\\Perso' }) })
    process.env['SM_ESSAI'] = 'C:\\Machine'
    const poste = { ...posteReel(banc.home, { PATH: 'C:\\Deja' }), registre: { powershell: 'powershell.exe', rubrique: 'Environment' } }
    expect((await posteAJour(poste, lancer)).path).toBe('C:\\Deja;C:\\Machine\\bin;C:\\Perso')
    delete process.env['SM_ESSAI']
    // Un poste simulé n'interroge pas le registre de l'ordinateur
    expect(posteReel(banc.home, { PATH: 'x' }).registre).toBeUndefined()
  })

  it('ne prend pas le faux « python » de la boutique pour Python', async () => {
    await ecrireFichier(banc.home, 'WindowsApps/python.exe', '')
    const poste = posteReel(banc.home, { PATH: join(banc.home, 'WindowsApps') })
    expect(await trouverCommande(poste, async () => ({ code: 9009, stdout: '' }), 'python')).toBeNull()
    expect(await trouverCommande(poste, async () => ({ code: 0, stdout: 'Python 3.14' }), 'python')).not.toBeNull()
  })
})

describe('la liste proposée', () => {
  it('ne contient que des pages sûres, des versions exactes pour Node.js, et aucun jargon', () => {
    const { entrees } = getOutils()
    expect(entrees.length).toBeGreaterThan(5)
    for (const e of entrees) {
      expect(e.documentation).toMatch(/^https:\/\//)
      expect(e.licenceUrl).toMatch(/^https:\/\//)
      expect(`${e.nom} ${e.description}`).not.toMatch(/\b(MCP|API|token|JSON|CLI|hook)\b/i)
    }
  })
})
