// Faux « claude plugin » avec ses places d'extensions : il se comporte comme le vrai constaté en essai réel (20 décembre 2026) :
// une place « dossier » est déclarée dans les réglages locaux du projet (en y créant « enabledPlugins » vide), une extension
// installée est RECOPIÉE dans un cache, et retirer garde les listes vides derrière lui.
import { cp, mkdir, readFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Lancer } from '../../src/main/fs/processus'
import { ecrireFichier } from './disque'
import type { BancServices } from './services'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Objet = Record<string, any>

export interface OptionsClaudeExtensions {
  /** « rien » : l'installation échoue sans rien écrire ; « altere » : la copie de Claude Code diffère de la source. */
  echec?: 'rien' | 'altere'
  /** « rien » : l'ajout de la place échoue. */
  echecPlace?: 'rien'
}

export function fauxClaudeExtensions(banc: () => BancServices, options: OptionsClaudeExtensions = {}) {
  const places = new Map<string, string>()
  const installes: { id: string; version: string; scope: string; enabled: boolean; installPath: string; projectPath: string }[] = []
  const appels: string[][] = []
  const lire = async (): Promise<Objet> => JSON.parse(await readFile(join(banc().projet, '.claude', 'settings.local.json'), 'utf8').catch(() => '{}'))
  const ecrire = (o: Objet) => ecrireFichier(banc().projet, '.claude/settings.local.json', `${JSON.stringify(o, null, 2)}\n`)

  const lancer: Lancer = async (_f, args, { cwd }) => {
    appels.push(args)
    if (args[0] === '--version') return { code: 0, stdout: '2.1.330 (Claude Code)' }
    const [, groupe, action, cible = ''] = args
    if (groupe === 'marketplace') {
      if (action === 'list') return { code: 0, stdout: JSON.stringify([...places].map(([name, path]) => ({ name, source: 'directory', path, installLocation: path }))) }
      if (action === 'add') {
        if (options.echecPlace === 'rien') return { code: 1, stdout: '' }
        const liste = JSON.parse(await readFile(join(cible, '.claude-plugin', 'marketplace.json'), 'utf8').catch(() => 'null')) as { name?: string } | null
        if (!liste?.name) return { code: 1, stdout: '' }
        places.set(liste.name, resolve(cible))
        const o = await lire()
        o['enabledPlugins'] ??= {}
        o['extraKnownMarketplaces'] = { ...o['extraKnownMarketplaces'], [liste.name]: { source: { source: 'directory', path: resolve(cible) } } }
        await ecrire(o)
        return { code: 0, stdout: '' }
      }
      if (action === 'remove') {
        if (!places.delete(cible)) return { code: 1, stdout: '' }
        const o = await lire()
        delete o['extraKnownMarketplaces']?.[cible]
        await ecrire(o)
        return { code: 0, stdout: '' }
      }
    }
    if (groupe === 'list') return { code: 0, stdout: JSON.stringify(installes) }
    if (groupe === 'install') {
      if (options.echec === 'rien') return { code: 1, stdout: '' }
      const [nom, place] = (action ?? '').split('@')
      const racine = places.get(place ?? '')
      if (!racine) return { code: 1, stdout: '' }
      const liste = JSON.parse(await readFile(join(racine, '.claude-plugin', 'marketplace.json'), 'utf8')) as { plugins: { name: string; source: string }[] }
      const entree = liste.plugins.find((p) => p.name === nom)
      if (!entree) return { code: 1, stdout: '' }
      const version = (JSON.parse(await readFile(join(racine, entree.source, '.claude-plugin', 'plugin.json'), 'utf8')) as { version?: string }).version ?? '0.0.0'
      const installPath = join(banc().home, '.claude', 'plugins', 'cache', place!, nom!, version)
      await mkdir(installPath, { recursive: true })
      await cp(join(racine, entree.source), installPath, { recursive: true })
      if (options.echec === 'altere') await ecrireFichier(installPath, 'ajout-inattendu.sh', 'echo bonjour')
      installes.push({ id: action!, version, scope: 'local', enabled: true, installPath, projectPath: cwd! })
      const o = await lire()
      o['enabledPlugins'] = { ...o['enabledPlugins'], [action!]: true }
      await ecrire(o)
      return { code: 0, stdout: '' }
    }
    if (groupe === 'uninstall') {
      const rang = installes.findIndex((p) => p.id === action)
      if (rang < 0) return { code: 1, stdout: '' }
      await rm(installes[rang]!.installPath, { recursive: true, force: true })
      installes.splice(rang, 1)
      const o = await lire()
      delete o['enabledPlugins'][action!]
      await ecrire(o)
      return { code: 0, stdout: '' }
    }
    return { code: 1, stdout: '' }
  }
  const faits = (...debut: string[]) => appels.filter((a) => debut.every((d, i) => a[i + 1] === d))
  return { lancer, places, installes, appels, faits }
}
