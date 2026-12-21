// Faux « winget », « npm », « uv » et lecture du PATH : ils posent et retirent de vrais fichiers dans le faux dossier personnel.
import { rm, unlink } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { Lancer } from '../../src/main/fs/processus'
import { ecrireFichier } from './disque'
import type { BancServices } from './services'

const WINGET_ABSENT = 0x8a150014
/** Programme fourni par chaque paquet Python (le nom du paquet n'est pas toujours celui du programme). */
const PROGRAMMES_UV: Record<string, string> = { skillspector: 'skillspector', garak: 'garak', 'cisco-ai-mcp-scanner': 'mcp-scanner', semgrep: 'semgrep' }
const COMMANDES: Record<string, string> = { 'astral-sh.uv': 'uv', 'jqlang.jq': 'jq', 'JohnMacFarlane.Pandoc': 'pandoc', 'OpenJS.NodeJS.LTS': 'node', 'GitHub.cli': 'gh' }

export interface OptionsInstallateurs {
  /** Code de sortie de « winget list » quand il ne sait pas répondre. */
  panne?: boolean
  /** « rien » : échoue sans rien installer ; « installe-quand-meme » : installe puis annonce un échec. */
  echec?: 'rien' | 'installe-quand-meme'
  node?: string
  /** Vrai : l'installateur ajoute au PATH le dossier du programme, et l'y laisse au retrait (constaté). */
  ajouteAuPath?: boolean
  pathIllisible?: boolean
}

export function fauxInstallateurs(banc: () => BancServices, options: OptionsInstallateurs) {
  const winget = new Map<string, string>()
  const npm = new Map<string, string>()
  /** Paquets Python posés par uv : nom → version. */
  const uv = new Map<string, string>()
  /** Variables d'environnement « inscrites » dans les réglages de Windows : seule leur présence se lit. */
  const variables = new Set<string>()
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
      if (o.env?.['SM_VARIABLE_NOM']) return { code: 0, stdout: variables.has(o.env['SM_VARIABLE_NOM']) ? '1' : '0' }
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
        if (id === 'astral-sh.uv') await poser('uvx.exe')
        if (options.ajouteAuPath) {
          await ecrireFichier(banc().home, `paquets/${id}/programme`, '')
          inscrit.personnel.push(dossierDe(id))
        }
        return { code: options.echec === 'installe-quand-meme' ? 1 : 0, stdout: '' }
      }
      winget.delete(id)
      await unlink(bin(`${COMMANDES[id]}.exe`))
      if (id === 'astral-sh.uv') await unlink(bin('uvx.exe'))
      await rm(dossierDe(id), { recursive: true, force: true })
      return { code: 0, stdout: '' }
    }
    if (programme === 'uv.exe') {
      // uv est lancé avec « --no-progress » d'abord, puis « tool … »
      const [, , action, ...reste] = args
      appels.push(`uv tool ${[action, ...reste].join(' ')}`)
      if (action === 'dir') return { code: 0, stdout: `${bin('uvtools')}\n` }
      if (action === 'list') {
        if (options.panne) return { code: 2, stdout: '' }
        return { code: 0, stdout: [...uv].map(([nom, v]) => `${nom} v${v}\n- ${PROGRAMMES_UV[nom]}.exe\n`).join('') }
      }
      if (action === 'install') {
        if (options.echec === 'rien') return { code: 1, stdout: '' }
        const [nom, version] = reste.at(-1)!.split('==') as [string, string]
        uv.set(nom, version)
        await poser(`uvtools/${PROGRAMMES_UV[nom]}.exe`)
        return { code: 0, stdout: '' }
      }
      const nom = reste.at(-1)!
      uv.delete(nom)
      await unlink(bin('uvtools', `${PROGRAMMES_UV[nom]}.exe`))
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
        await poser(`global/${nom}/package.json`, JSON.stringify({ bin: { netlify: 'bin/run.js', promptfoo: 'dist/entrypoint.js' } }))
        await poser(`global/${nom}/dist/entrypoint.js`)
        await poser(`${nom === 'promptfoo' ? 'promptfoo' : 'netlify'}.cmd`)
      } else {
        npm.delete(args[3]!)
        await unlink(bin(`${args[3] === 'promptfoo' ? 'promptfoo' : 'netlify'}.cmd`))
      }
      return { code: 0, stdout: '' }
    }
    if (programme === 'node.exe') return { code: 0, stdout: args[0] === '--version' ? (options.node ?? 'v22.15.0') : '1.0.0' }
    return { code: 0, stdout: '1.0.0' }
  }
  const faits = (debut: string): string[] => appels.filter((a) => a.startsWith(debut))
  return { lancer, winget, npm, uv, variables, appels, faits, poser, poserNode, inscrit, dossierDe }
}
