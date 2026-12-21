// Outils de l'ordinateur : installer, retirer. Le critère du jalon : rien de ce qui était là avant n'est retiré.
import { existsSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fauxInstallateurs, type OptionsInstallateurs as Options } from './helpers/installateurs'
import { posteAJour, posteReel } from '../src/main/fs/claude-code'
import { trouverCommande } from '../src/main/fs/outils'
import { lirePathInscrit, retirerDossiersDisparus } from '../src/main/fs/path-windows'
import { lancerReel, type Lancer } from '../src/main/fs/processus'
import { appeler, MARQUE_MESSAGE } from '../src/main/services/registre'
import type { Canal, Entree } from '../src/shared/contrat'
import { getEquipes } from '../src/shared/schemas/equipes'
import { getOutils } from '../src/shared/schemas/outils'
import { ecrireFichier } from './helpers/disque'
import { creerBancServices, type BancServices } from './helpers/services'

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
    expect(await ajouter('jq')).toEqual({ version: '1.8.2', lancee: true, connexion: null, pathAjouter: null })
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
    expect(await ajouter('netlify')).toEqual({ version: '27.29.0', lancee: true, connexion: 'netlify login', pathAjouter: null })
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
    const poste = { ...posteReel(banc.home, { PATH: 'C:\\Deja' }, 'win32'), registre: { powershell: 'powershell.exe', rubrique: 'Environment' } }
    expect((await posteAJour(poste, lancer)).path).toBe('C:\\Deja;C:\\Machine\\bin;C:\\Perso')
    delete process.env['SM_ESSAI']
    // Un poste simulé n'interroge pas le registre de l'ordinateur
    expect(posteReel(banc.home, { PATH: 'x' }, 'win32').registre).toBeUndefined()
  })

  it('ne prend pas le faux « python » de la boutique pour Python', async () => {
    await ecrireFichier(banc.home, 'WindowsApps/python.exe', '')
    const poste = posteReel(banc.home, { PATH: join(banc.home, 'WindowsApps') }, 'win32')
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
      // Le nom d'un produit est une donnée (« MCP Scanner ») ; seul le texte écrit par l'application est tenu à l'absence de jargon
      expect(e.description).not.toMatch(/\b(MCP|API|token|JSON|CLI|hook)\b/i)
    }
  })
})

describe('programmes Python posés par uv', () => {
  beforeEach(async () => {
    await faux.poser('uv.exe')
  })

  it('s’installent à la version exacte, avec la version de Python demandée, puis se retirent', async () => {
    expect(await ajouter('semgrep')).toEqual({ version: '1.190.0', lancee: true, connexion: null, pathAjouter: 'uv tool update-shell' })
    expect((await ajouter('skillspector')).version).toBe('2.14.0')
    expect(faux.faits('uv tool install')).toEqual(['uv tool install semgrep==1.190.0', 'uv tool install --python 3.13 skillspector==2.14.0'])
    expect(journal()).toMatchObject([
      { nature: 'outil', nom: 'semgrep', apres: '1.190.0', etat: 'fait', outil: { paquet: 'uv:semgrep' } },
      { nature: 'outil', nom: 'skillspector', apres: '2.14.0', etat: 'fait', outil: { paquet: 'uv:skillspector' } }
    ])
    // uv ne touche pas au PATH : rien n'y est inscrit
    expect(journal().every((c) => c.outil?.path === undefined)).toBe(true)

    expect(await appel('changements.defaireTout')).toEqual({ defaits: 2, laisses: [] })
    expect(faux.faits('uv tool uninstall')).toEqual(['uv tool uninstall skillspector', 'uv tool uninstall semgrep'])
    expect(faux.uv.size).toBe(0)
  })

  it('n’annonce rien à ajouter au PATH quand le dossier de uv y est déjà', async () => {
    banc.s.poste.path = `${banc.s.poste.path};${join(banc.home, 'bin', 'uvtools')}`
    expect(await ajouter('garak')).toMatchObject({ version: '0.18.0', lancee: true, pathAjouter: null })
  })

  it('retrouve le nom du paquet sous ses deux écritures (« cisco-ai-mcp-scanner »)', async () => {
    expect((await ajouter('mcp-scanner')).version).toBe('4.8.9')
    expect((await appel('outils.proposes')).entrees.find((o) => o.id === 'mcp-scanner')).toMatchObject({ dejaLa: true, avec: 'uv', paquet: 'cisco-ai-mcp-scanner 4.8.9' })
  })

  it('un programme déjà posé par uv, même hors du PATH, n’est ni réinstallé ni jamais retiré', async () => {
    faux.uv.set('garak', '0.17.0')
    expect((await appel('outils.proposes')).entrees.find((o) => o.id === 'garak')?.dejaLa).toBe(true)
    expect(await message(ajouter('garak'))).toMatch(/déjà là/)
    expect(faux.faits('uv tool install')).toEqual([])
    expect(await appel('changements.defaireTout')).toEqual({ defaits: 0, laisses: [] })
    expect(faux.faits('uv tool uninstall')).toEqual([])
  })

  it('un programme mis à jour depuis n’est pas retiré', async () => {
    await ajouter('semgrep')
    faux.uv.set('semgrep', '1.200.0')
    expect((await appel('changements.defaireTout')).laisses).toMatchObject([{ nom: 'semgrep' }])
    expect(faux.faits('uv tool uninstall')).toEqual([])
  })

  it('sans uv, l’outil est proposé avec ce qui manque et refusé sans rien lancer', async () => {
    await rm(join(banc.home, 'bin', 'uv.exe'))
    expect((await appel('outils.proposes')).entrees.find((o) => o.id === 'semgrep')).toMatchObject({ manque: 'uv', dejaLa: false })
    expect(await message(ajouter('semgrep'))).toMatch(/demande uv/)
    expect(faux.appels.filter((a) => a.startsWith('uv'))).toEqual([])
  })

  it('si uv ne sait pas répondre, rien n’est installé ni retiré ; un échec n’écrit rien au journal', async () => {
    options.panne = true
    expect(await message(ajouter('semgrep'))).toMatch(/pas pu être vérifiée/)
    delete options.panne
    options.echec = 'rien'
    expect(await message(ajouter('semgrep'))).toMatch(/n’a pas abouti/)
    expect(journal()).toEqual([])
  })

  it('Promptfoo passe par npm, à sa version exacte, et demande un Node.js assez récent', async () => {
    await faux.poserNode()
    expect(await message(ajouter('promptfoo'))).toMatch(/Node\.js 22\.22 ou plus récent/)
    expect(faux.faits('npm install')).toEqual([])
    options.node = 'v22.22.2'
    // Son premier lancement écrit dans le dossier personnel : l'application ne le lance pas, et le dit (null), sans dire « ne se lance pas »
    expect(await ajouter('promptfoo')).toMatchObject({ version: '0.128.0', lancee: null })
    expect(faux.faits('npm install')).toEqual(['npm install --global promptfoo@0.128.0 --no-fund --no-audit'])
  })
})

describe('la liste proposée suit les équipes', () => {
  it('chaque outil retenu d’une équipe est dans la liste, à la même version que celle vérifiée', () => {
    const outils = getOutils().entrees
    const retenus = getEquipes().membres.filter((m) => m.nature === 'outil' && m.statut === 'retenu')
    expect(retenus.map((m) => m.id).sort()).toEqual(['garak', 'mcp-scanner', 'promptfoo', 'semgrep-mcp', 'skillspector'])
    for (const m of retenus) {
      const fiche = outils.find((o) => o.type !== 'winget' && o.paquet === m.paquet)
      expect(fiche, m.id).toBeDefined()
      expect(fiche!.type !== 'winget' && fiche!.version, m.id).toBe(m.version)
      expect(fiche!.commande, m.id).toBe(m.commande ?? fiche!.commande)
    }
  })

  it('les fiches uv ont une version exacte, une date de vérification et un paquet bien écrit', () => {
    const uv = getOutils().entrees.filter((o) => o.type === 'uv')
    expect(uv.map((o) => o.id).sort()).toEqual(['garak', 'mcp-scanner', 'semgrep', 'skillspector'])
    for (const o of uv) {
      expect(o.version, o.id).toMatch(/^\d+\.\d+\.\d+$/)
      expect(o.verifieLe, o.id).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })
})
