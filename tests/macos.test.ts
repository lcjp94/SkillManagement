// Ce qui est propre à macOS : PATH, emplacements de l'application Claude, détection « ouverte », voie Homebrew.
// Tout se joue sur un faux dossier personnel et de faux lanceurs : ces tests s'exécutent aussi sous Windows.
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getOutils, voieSur } from '../src/shared/schemas/outils'
import { applicationOuverte } from '../src/main/fs/application-claude'
import { completerPathMac, dossierApplicationClaude, posteReel, trouverClaude } from '../src/main/fs/claude-code'
import { declare, desinstallerPar, installerPar, OutilError, voieDe, type Moyens } from '../src/main/fs/outils'
import { trouverExecutable, type Lancer } from '../src/main/fs/processus'

let accueil: string
beforeEach(async () => {
  accueil = await mkdtemp(join(tmpdir(), 'sm-mac-'))
})
afterEach(() => rm(accueil, { recursive: true, force: true }))

const posteMac = (path = join(accueil, 'bin')) => posteReel(accueil, { PATH: path }, 'darwin')
const programme = async (chemin: string): Promise<void> => {
  await mkdir(join(chemin, '..'), { recursive: true })
  await writeFile(chemin, '#!/bin/sh\n')
  await chmod(chemin, 0o755)
}

describe('le poste sous macOS', () => {
  it('complète le PATH réduit d’une application lancée depuis le Finder', () => {
    const path = completerPathMac('/usr/bin:/bin', '/Users/x').split(':')
    expect(path).toEqual(['/usr/bin', '/bin', '/opt/homebrew/bin', '/usr/local/bin', '/Users/x/.local/bin'])
    expect(completerPathMac('/opt/homebrew/bin:/usr/bin', '/Users/x').split(':').filter((d) => d === '/opt/homebrew/bin')).toHaveLength(1)
  })

  it('n’a ni registre ni vrais processus quand l’environnement est simulé', () => {
    const poste = posteMac()
    expect(poste.plateforme).toBe('darwin')
    expect(poste.registre).toBeUndefined()
    expect(poste.processusReels).toBe(false)
    expect(poste.path).toBe(join(accueil, 'bin'))
  })

  it('cherche un programme sans extension et ignore les « .exe »', async () => {
    await programme(join(accueil, 'bin', 'jq'))
    await writeFile(join(accueil, 'bin', 'rg.exe'), '')
    expect(await trouverExecutable('jq', join(accueil, 'bin'), 'darwin')).toBe(join(accueil, 'bin', 'jq'))
    expect(await trouverExecutable('rg', join(accueil, 'bin'), 'darwin', ['.exe'])).toBeNull()
  })

  // Windows n'a pas de bit d'exécution : « X_OK » y vaut « le fichier existe »
  it.skipIf(process.platform === 'win32')('un fichier non exécutable n’est pas un programme', async () => {
    await mkdir(join(accueil, 'bin'))
    await writeFile(join(accueil, 'bin', 'gh'), 'texte')
    expect(await trouverExecutable('gh', join(accueil, 'bin'), 'darwin')).toBeNull()
  })
})

describe('l’application Claude sous macOS', () => {
  const dossierApp = (): string => join(accueil, 'Library', 'Application Support', 'Claude')
  const lancerNeant: Lancer = async () => ({ code: 1, stdout: '' })

  it('absente : aucun dossier, aucun Claude Code', async () => {
    expect(await dossierApplicationClaude(posteMac())).toBeNull()
    expect(await trouverClaude(posteMac(), lancerNeant)).toEqual([])
  })

  it('trouve le dossier de données et le Claude Code embarqué dans son paquet', async () => {
    await mkdir(dossierApp(), { recursive: true })
    await writeFile(join(dossierApp(), 'claude_desktop_config.json'), '{}')
    const binaire = join(dossierApp(), 'claude-code', '2.1.345', 'abc123', 'claude.app', 'Contents', 'MacOS', 'claude')
    await programme(binaire)
    expect(await dossierApplicationClaude(posteMac())).toBe(dossierApp())
    expect(await trouverClaude(posteMac(), lancerNeant)).toEqual([{ origine: 'application', chemin: binaire, version: '2.1.345' }])
  })

  it('la commande « claude » du PATH passe avant l’embarqué', async () => {
    await mkdir(dossierApp(), { recursive: true })
    await writeFile(join(dossierApp(), 'claude_desktop_config.json'), '{}')
    await programme(join(dossierApp(), 'claude-code', '2.1.345', 'abc', 'claude.app', 'Contents', 'MacOS', 'claude'))
    await programme(join(accueil, 'bin', 'claude'))
    const lancer: Lancer = async () => ({ code: 0, stdout: '2.1.293 (Claude Code)' })
    const trouves = await trouverClaude(posteMac(), lancer)
    expect(trouves.map((t) => [t.origine, t.version])).toEqual([['commande', '2.1.293'], ['application', '2.1.345']])
  })

  describe('« ouverte »', () => {
    const reelFn = () => ({ ...posteReel(accueil, { PATH: '' }, 'darwin'), processusReels: true })
    const liste = (lignes: string[]): Lancer => async () => ({ code: 0, stdout: lignes.join('\n') + '\n' })

    it('reconnaît le programme de l’application, pas Claude Code ni les programmes d’assistance', async () => {
      expect(await applicationOuverte(reelFn(), liste(['/Applications/Claude.app/Contents/MacOS/Claude']))).toBe(true)
      expect(await applicationOuverte(reelFn(), liste(['/Users/x/Library/Application Support/Claude/claude-code/2.1.345/a/claude.app/Contents/MacOS/claude']))).toBe(false)
      expect(await applicationOuverte(reelFn(), liste(['/Applications/Claude.app/Contents/Frameworks/Claude Helper.app/Contents/MacOS/Claude Helper']))).toBe(false)
    })

    it('ne sait pas si « ps » échoue, et ne regarde pas les vrais processus d’un poste simulé', async () => {
      expect(await applicationOuverte(reelFn(), async () => ({ code: 1, stdout: '' }))).toBeNull()
      expect(await applicationOuverte(reelFn(), async () => Promise.reject(new Error('absent')))).toBeNull()
      let appels = 0
      const compte: Lancer = async () => (appels++, { code: 0, stdout: '/Applications/Claude.app/Contents/MacOS/Claude' })
      expect(await applicationOuverte(posteMac(), compte)).toBeNull()
      expect(appels).toBe(0)
    })
  })
})

describe('la voie Homebrew', () => {
  const brew = { type: 'brew', paquet: 'jq' } as const
  const moyens = async (reponse: (args: string[]) => { code: number; stdout: string } | Promise<never>, appels: string[] = []): Promise<Moyens> => {
    await programme(join(accueil, 'bin', 'brew'))
    const lancer: Lancer = async (_f, args) => {
      appels.push(args.join(' '))
      return reponse(args)
    }
    return { poste: posteMac(), lancer }
  }

  it('lit la version installée, ou l’absence', async () => {
    expect(await declare(await moyens(() => ({ code: 0, stdout: 'jq 1.8.2\n' })), brew)).toBe('1.8.2')
    expect(await declare(await moyens(() => ({ code: 1, stdout: '' })), brew)).toBeNull()
  })

  it('au moindre doute, ne conclut pas à l’absence', async () => {
    await expect(declare(await moyens(() => ({ code: 127, stdout: '' })), brew)).rejects.toBeInstanceOf(OutilError)
    await expect(declare(await moyens(() => ({ code: 1, stdout: 'Erreur' })), brew)).rejects.toBeInstanceOf(OutilError)
  })

  it('installe et retire par la formule exacte, sans autre argument', async () => {
    const appels: string[] = []
    const m = await moyens(() => ({ code: 0, stdout: '' }), appels)
    await installerPar(m, brew)
    await desinstallerPar(m, brew)
    expect(appels).toEqual(['install jq', 'uninstall jq'])
  })

  it('dit quoi faire quand Homebrew est absent, et ne lance rien', async () => {
    const appels: string[] = []
    const m: Moyens = { poste: posteMac(join(accueil, 'vide')), lancer: async (_f, a) => (appels.push(a.join(' ')), { code: 0, stdout: '' }) }
    await expect(installerPar(m, brew)).rejects.toThrow(/Homebrew/)
    expect(appels).toEqual([])
  })

  it('une entrée du journal « brew: » est relue', () => {
    expect(voieDe('brew:python@3.14')).toEqual({ type: 'brew', paquet: 'python@3.14' })
  })
})

describe('le catalogue d’outils selon le système', () => {
  const fiches = getOutils().entrees

  it('chaque outil de Windows a une formule Homebrew', () => {
    for (const f of fiches.filter((x) => x.type === 'winget')) expect(f.type === 'winget' && f.brew, f.id).toBeTruthy()
  })

  it('choisit l’installateur du système ; npm reste npm', () => {
    const jq = fiches.find((f) => f.id === 'jq')!
    expect(voieSur(jq, 'darwin')).toEqual({ type: 'brew', paquet: 'jq' })
    expect(voieSur(jq, 'win32')).toEqual({ type: 'winget', paquet: 'jqlang.jq' })
    const netlify = fiches.find((f) => f.id === 'netlify')!
    expect(voieSur(netlify, 'darwin')?.type).toBe('npm')
    expect(voieSur(netlify, 'win32')?.type).toBe('npm')
  })
})
