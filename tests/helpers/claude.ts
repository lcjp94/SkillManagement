// Faux « claude mcp » : il range les connexions aux mêmes endroits que le vrai.
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { Lancer } from '../../src/main/fs/processus'
import { ecrireFichier } from './disque'
import type { BancServices } from './services'

// Le registre simulé est du JSON libre
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Objet = Record<string, any>

const json = (v: unknown): string => `${JSON.stringify(v, null, 2)}\n`

export interface OptionsClaude {
  /** « installe-quand-meme » : écrit puis annonce un échec ; « rien » : échoue sans rien écrire. */
  echec?: 'installe-quand-meme' | 'rien'
  etat?: string
  node?: string
}

export function fauxClaude(banc: () => BancServices, options: OptionsClaude) {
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
