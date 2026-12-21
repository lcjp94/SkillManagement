// Où se trouvent Claude Code et l'application Claude sur ce poste. Constats : docs/R0-VERIFICATIONS.md.
import { readdir } from 'node:fs/promises'
import { dirname, join, posix } from 'node:path'
import { existe } from './lecture'
import { developper, lirePathInscrit, type Registre } from './path-windows'
import { trouverExecutable, type Lancer } from './processus'

export interface Poste {
  accueil: string
  /** Réglages, skills et plugins de Claude Code (~/.claude, ou CLAUDE_CONFIG_DIR). */
  dossierClaude: string
  /** ~/.claude.json : connexions « partout » et « ce dossier, vous seul ». */
  fichierClaude: string
  appData: string
  localAppData: string
  path: string
  /** Le système simulé ou réel : les recherches de programmes et les installateurs en dépendent. */
  plateforme: NodeJS.Platform
  /** Vrai pour le poste réel : un poste simulé (essais) ne doit pas interroger les vrais processus de l'ordinateur. */
  processusReels: boolean
  /** De quoi relire et corriger le PATH de Windows ; absent pour un poste simulé. */
  registre?: Registre
  /** Les dossiers « Program Files » de Windows et la racine du disque système : où les logiciels tiers s'installent d'habitude. */
  emplacements?: { programmes: string[]; disque: string | null }
}

/** Lancée depuis le Finder, une application reçoit un PATH réduit à /usr/bin:/bin… : Homebrew et ~/.local/bin en sont absents. */
export function completerPathMac(path: string, accueil: string): string {
  const dossiers = path.split(':').filter(Boolean)
  for (const d of ['/opt/homebrew/bin', '/usr/local/bin', posix.join(accueil, '.local', 'bin')]) if (!dossiers.includes(d)) dossiers.push(d)
  return dossiers.join(':')
}

export function posteReel(accueil: string, env: NodeJS.ProcessEnv = process.env, plateforme: NodeJS.Platform = process.platform): Poste {
  const config = env['CLAUDE_CONFIG_DIR']
  return {
    accueil,
    dossierClaude: config || join(accueil, '.claude'),
    fichierClaude: config ? join(config, '.claude.json') : join(accueil, '.claude.json'),
    appData: env['APPDATA'] || join(accueil, 'AppData', 'Roaming'),
    localAppData: env['LOCALAPPDATA'] || join(accueil, 'AppData', 'Local'),
    path: plateforme === 'darwin' && env === process.env ? completerPathMac(env['PATH'] || '', accueil) : env['PATH'] || env['Path'] || '',
    plateforme,
    processusReels: env === process.env,
    // Variables propres à Windows : vides sur macOS, où elles n'existent pas
    emplacements: {
      programmes: [...new Set([env['ProgramFiles'], env['ProgramW6432'], env['ProgramFiles(x86)']].filter((v): v is string => Boolean(v)))],
      disque: env['SystemDrive'] ? `${env['SystemDrive']}\\` : null
    },
    registre: plateforme === 'win32' && env === process.env && env['SystemRoot'] ? { powershell: join(env['SystemRoot'], 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), rubrique: 'Environment' } : undefined
  }
}

/**
 * Le poste avec le PATH tel que Windows le connaît maintenant : celui reçu au démarrage ignore ce qui a été installé
 * depuis, et un outil présent passerait pour absent.
 */
export async function posteAJour(poste: Poste, lancer: Lancer): Promise<Poste> {
  if (!poste.registre) return poste
  const inscrit = await lirePathInscrit(poste.registre, lancer)
  const dossiers = poste.path.split(';')
  for (const d of [...(inscrit?.machine ?? []), ...(inscrit?.personnel ?? [])]) dossiers.push(...developper(d).split(';'))
  return { ...poste, path: [...new Set(dossiers.filter(Boolean))].join(';') }
}

const sousDossiers = async (dossier: string): Promise<string[]> => {
  try {
    return (await readdir(dossier, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name)
  } catch {
    return []
  }
}

/**
 * Dossier de données de l'application Claude, ou null. Installée en paquet Windows, elle les range sous
 * « Claude-Data » et non sous %APPDATA%, contrairement à sa documentation : les deux sont essayés, dans cet ordre.
 */
export async function dossierApplicationClaude(poste: Poste): Promise<string | null> {
  // macOS : un seul emplacement, constaté sur un poste réel
  if (poste.plateforme === 'darwin') {
    const dossier = join(poste.accueil, 'Library', 'Application Support', 'Claude')
    return (await existe(join(dossier, 'claude_desktop_config.json'))) || (await existe(join(dossier, 'claude-code'))) ? dossier : null
  }
  const deplaces = join(poste.localAppData, 'Claude-Data')
  const candidats = [...(await sousDossiers(deplaces)).map((n) => join(deplaces, n)), join(poste.appData, 'Claude')]
  for (const dossier of candidats) {
    if ((await existe(join(dossier, 'claude_desktop_config.json'))) || (await existe(join(dossier, 'claude-code')))) return dossier
  }
  return null
}

export interface ClaudeCodeTrouve {
  /** « commande » : installé pour le terminal ; « application » : embarqué dans l'application Claude. */
  origine: 'commande' | 'application'
  chemin: string
  version: string | null
}

const VERSION = /(\d+\.\d+\.\d+)/
const parVersion = (a: string, b: string): number => a.localeCompare(b, 'en', { numeric: true })

async function embarque(dossierApp: string, plateforme: NodeJS.Platform): Promise<ClaudeCodeTrouve | null> {
  const base = join(dossierApp, 'claude-code')
  for (const version of (await sousDossiers(base)).filter((n) => VERSION.test(n)).sort(parVersion).reverse()) {
    for (const dossier of [join(base, version), ...(await sousDossiers(join(base, version))).map((n) => join(base, version, n))]) {
      // macOS : un paquet « claude.app » dont le programme est dans Contents/MacOS
      const chemin = plateforme === 'darwin' ? join(dossier, 'claude.app', 'Contents', 'MacOS', 'claude') : join(dossier, 'claude.exe')
      if (await existe(chemin)) return { origine: 'application', chemin, version: VERSION.exec(version)![1]! }
    }
  }
  return null
}

/** Les Claude Code présents : la commande d'abord. Les deux peuvent coexister avec des versions différentes. */
export async function trouverClaude(poste: Poste, lancer: Lancer): Promise<ClaudeCodeTrouve[]> {
  const trouves: ClaudeCodeTrouve[] = []
  const commande = await trouverExecutable('claude', poste.path, poste.plateforme, ['.exe'])
  if (commande) {
    let version: string | null = null
    try {
      const r = await lancer(commande, ['--version'], { timeoutMs: 15_000, env: envClaude() })
      version = VERSION.exec(r.stdout)?.[1] ?? null
    } catch {
      version = null
    }
    trouves.push({ origine: 'commande', chemin: commande, version })
  }
  const app = await dossierApplicationClaude(poste)
  const integre = app ? await embarque(app, poste.plateforme) : null
  if (integre) trouves.push(integre)
  return trouves
}

/** Lire ne doit ni mettre Claude Code à jour ni envoyer de mesures. */
export const envClaude = (): NodeJS.ProcessEnv => ({ ...process.env, DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' })

/** Lance une commande de Claude Code ; null s'il n'a pas répondu (délai dépassé, lancement impossible). */
export const executerClaude = (claude: string, lancer: Lancer, args: string[], options: { cwd: string; timeoutMs: number; tailleMax?: number }) =>
  lancer(claude, args, { ...options, env: envClaude() }).catch(() => null)

/**
 * Le dossier sous lequel Claude Code note ce qui vaut « pour vous seul ici » : la racine du dépôt Git qui contient
 * le dossier, sinon le dossier lui-même (constaté avec Claude Code).
 */
export async function racineProjet(dossier: string): Promise<string> {
  for (let courant = dossier; ; courant = dirname(courant)) {
    if (await existe(join(courant, '.git'))) return courant
    if (dirname(courant) === courant) return dossier
  }
}
