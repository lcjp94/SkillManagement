// Installer et retirer des outils de l'ordinateur, avec « winget » (source de Microsoft), « brew » (Homebrew, sous macOS), « npm » ou « uv » (programmes Python).
// Au moindre doute sur la présence d'un outil, rien n'est installé ni retiré.
import { stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { existe, lireTexte } from './lecture'
import type { Poste } from './claude-code'
import { trouverExecutable, type Lancer } from './processus'

export class OutilError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OutilError'
  }
}

export interface Moyens {
  poste: Poste
  lancer: Lancer
}

/** `python` : version de Python demandée à uv (il la télécharge s'il ne l'a pas) ; elle n'est pas gardée au journal. */
export type Voie = { type: 'winget'; paquet: string } | { type: 'brew'; paquet: string } | { type: 'npm'; paquet: string } | { type: 'uv'; paquet: string; python?: string }

/** Ce que le journal garde pour retrouver l'outil, même si la liste proposée change ensuite. */
export const reference = (v: Voie): string => `${v.type}:${v.paquet}`
export function voieDe(ref: string | undefined): Voie {
  const [type, paquet] = (ref ?? '').split(':')
  if ((type !== 'winget' && type !== 'brew' && type !== 'npm' && type !== 'uv') || !paquet) throw new OutilError('Cette entrée du journal est illisible : l’outil n’est pas retiré.')
  return { type, paquet }
}

/** « winget list » répond par ce code quand le logiciel n'est pas installé (constaté). */
const WINGET_ABSENT = 0x8a150014
const DELAI_LECTURE = 120_000
const DELAI_INSTALLATION = 15 * 60_000
const COMMUNS = ['--exact', '--source', 'winget', '--disable-interactivity']

const executer = (m: Moyens, fichier: string, args: string[], timeoutMs: number) => m.lancer(fichier, args, { cwd: m.poste.accueil, timeoutMs })

/** Le programme derrière une commande, ou null. */
export async function trouverCommande(poste: Poste, lancer: Lancer | null, commande: string): Promise<string | null> {
  const chemin = await trouverExecutable(commande, poste.path, poste.plateforme, ['.exe', '.cmd'])
  // Windows pose un faux « python.exe » qui ouvre la boutique : seul un lancement réussi prouve qu'il est là
  if (chemin === null || commande !== 'python' || !/[\\/]WindowsApps[\\/]/i.test(chemin)) return chemin
  const r = lancer === null ? null : await lancer(chemin, ['--version'], { timeoutMs: 15_000 }).catch(() => null)
  return r?.code === 0 ? chemin : null
}

async function winget(m: Moyens): Promise<string> {
  const chemin = await trouverExecutable('winget', m.poste.path, m.poste.plateforme, ['.exe'])
  if (chemin === null) throw new OutilError('L’installateur de Windows (winget) n’a pas été trouvé. Installez « Programme d’installation d’application » depuis le Microsoft Store, puis réessayez.')
  return chemin
}

async function brew(m: Moyens): Promise<string> {
  const chemin = await trouverExecutable('brew', m.poste.path, m.poste.plateforme)
  if (chemin === null) throw new OutilError('Homebrew n’a pas été trouvé. Installez-le depuis brew.sh, puis réessayez.')
  return chemin
}

export interface Node {
  node: string
  version: string
  /** Null si npm n'accompagne pas ce Node.js. */
  npm: string | null
}

/** Node.js et son npm, s'ils sont là. npm est lancé par Node : son lanceur « .cmd » demanderait un interpréteur. */
export async function trouverNode(m: Moyens): Promise<Node | null> {
  const node = await trouverExecutable('node', m.poste.path, m.poste.plateforme, ['.exe'])
  if (node === null) return null
  const npm = join(dirname(node), 'node_modules', 'npm', 'bin', 'npm-cli.js')
  const version = /^v(\d+\.\d+\.\d+)/.exec((await m.lancer(node, ['--version'], { timeoutMs: 15_000 }).catch(() => null))?.stdout ?? '')?.[1]
  return version ? { node, version, npm: (await existe(npm)) ? npm : null } : null
}

/** uv, le gestionnaire de programmes Python ; null s'il n'est pas sur l'ordinateur. */
export const trouverUv = (poste: Poste): Promise<string | null> => trouverExecutable('uv', poste.path, poste.plateforme, ['.exe'])

async function uv(m: Moyens): Promise<(args: string[], timeoutMs: number) => Promise<{ code: number; stdout: string }>> {
  const chemin = await trouverUv(m.poste)
  if (chemin === null) throw new OutilError('uv n’a pas été trouvé : ajoutez-le d’abord depuis « Outils de l’ordinateur ».')
  return (args, timeoutMs) => executer(m, chemin, ['--no-progress', ...args], timeoutMs)
}

/** uv écrit « Garak » et « garak » pareil, comme « mcp_scanner » et « mcp-scanner ». */
const nomUv = (nom: string): string => nom.toLowerCase().replace(/[-_.]+/g, '-')

/** Le dossier où uv range les programmes qu'il pose ; il n'est pas forcément dans le PATH. */
export async function dossierProgrammesUv(m: Moyens): Promise<string> {
  return (await (await uv(m))(['tool', 'dir', '--bin'], DELAI_LECTURE)).stdout.trim()
}

const memeDossier = (a: string, b: string): boolean => a.replace(/[\\/]+$/, '').toLowerCase() === b.replace(/[\\/]+$/, '').toLowerCase()

/** Le dossier des programmes de uv est-il dans le PATH ? Sinon Windows ne trouvera pas le programme posé. */
export async function uvDansLePath(m: Moyens): Promise<boolean> {
  const dossier = await dossierProgrammesUv(m)
  return m.poste.path.split(m.poste.plateforme === 'win32' ? ';' : ':').some((d) => d !== '' && memeDossier(d, dossier))
}

export const assezRecent = (version: string, minimum: string): boolean => version.localeCompare(minimum, 'en', { numeric: true }) >= 0

async function npm(m: Moyens): Promise<(args: string[], timeoutMs: number) => Promise<{ code: number; stdout: string }>> {
  const n = await trouverNode(m)
  const script = n?.npm
  if (!n || !script) throw new OutilError('Node.js n’a pas été trouvé : ajoutez-le d’abord depuis « Outils de l’ordinateur ».')
  return (args, timeoutMs) => executer(m, n.node, [script, ...args], timeoutMs)
}

/** La version que l'installateur déclare, ou null s'il ne connaît pas l'outil. Une réponse douteuse est une erreur. */
export async function declare(m: Moyens, v: Voie): Promise<string | null> {
  const doute = new OutilError('La présence de l’outil n’a pas pu être vérifiée : rien n’a été modifié. Réessayez dans un instant.')
  if (v.type === 'winget') {
    const r = await executer(m, await winget(m), ['list', '--id', v.paquet, ...COMMUNS], DELAI_LECTURE).catch(() => null)
    if (r !== null && r.code >>> 0 === WINGET_ABSENT) return null
    if (r === null || r.code !== 0) throw doute
    const versions = [...r.stdout.matchAll(new RegExp(`(?:^|\\s)${v.paquet.replace(/[.+]/g, '\\$&')}\\s+(?:[<>]\\s*)?(\\S+)`, 'gim'))].map((x) => x[1]!)
    // Plusieurs versions, ou une ligne illisible : l'outil est là, mais aucune version n'est « la nôtre »
    return versions.length === 1 ? versions[0]! : versions.join(' ')
  }
  if (v.type === 'brew') {
    const r = await executer(m, await brew(m), ['list', '--versions', v.paquet], DELAI_LECTURE).catch(() => null)
    // Absent : « brew list » sort en erreur sans rien dire
    if (r !== null && r.code === 1 && r.stdout.trim() === '') return null
    if (r === null || r.code !== 0) throw doute
    const versions = r.stdout.trim().split(/\s+/).slice(1)
    return versions.join(' ')
  }
  if (v.type === 'uv') {
    const r = await (await uv(m))(['tool', 'list'], DELAI_LECTURE).catch(() => null)
    if (r === null || r.code !== 0) throw doute
    // « paquet v1.2.3 » puis une ligne « - programme.exe » par programme fourni ; aucun outil : rien sur la sortie standard
    const ligne = r.stdout.split(/\r?\n/).map((l) => /^([A-Za-z0-9][\w.-]*) v?(\S+)\s*$/.exec(l)).find((x) => x !== null && nomUv(x[1]!) === nomUv(v.paquet))
    return ligne ? ligne[2]! : null
  }
  const lancerNpm = await npm(m)
  const r = await lancerNpm(['ls', '--global', '--depth=0', '--json', v.paquet], DELAI_LECTURE).catch(() => null)
  try {
    const liste = JSON.parse(r!.stdout) as { dependencies?: Record<string, { version?: string }> }
    const entree = liste.dependencies?.[v.paquet]
    return entree ? (entree.version ?? '') : null
  } catch {
    throw doute
  }
}

/** Sans mode muet : l'installateur montre son avancement, et la demande d'autorisation du système reste à la personne. */
export async function installerPar(m: Moyens, v: Voie, version?: string): Promise<void> {
  const r =
    v.type === 'brew'
      ? await executer(m, await brew(m), ['install', v.paquet], DELAI_INSTALLATION).catch(() => null)
      : v.type === 'winget'
      ? await executer(m, await winget(m), ['install', '--id', v.paquet, ...COMMUNS, '--accept-package-agreements'], DELAI_INSTALLATION).catch(() => null)
      : v.type === 'uv'
        ? await (await uv(m))(['tool', 'install', ...(v.python ? ['--python', v.python] : []), `${v.paquet}==${version}`], DELAI_INSTALLATION).catch(() => null)
        : await (await npm(m))(['install', '--global', `${v.paquet}@${version}`, '--no-fund', '--no-audit'], DELAI_INSTALLATION).catch(() => null)
  if (r === null) throw new OutilError('L’installation n’a pas répondu à temps. Relisez l’état des lieux dans quelques minutes.')
  if (r.code !== 0) throw new OutilError('L’installation n’a pas abouti. Si le système a demandé une autorisation, acceptez-la ; vérifiez aussi votre accès à internet.')
}

export async function desinstallerPar(m: Moyens, v: Voie): Promise<void> {
  const r =
    v.type === 'brew'
      ? await executer(m, await brew(m), ['uninstall', v.paquet], DELAI_INSTALLATION).catch(() => null)
      : v.type === 'winget'
      ? await executer(m, await winget(m), ['uninstall', '--id', v.paquet, ...COMMUNS], DELAI_INSTALLATION).catch(() => null)
      : v.type === 'uv'
        ? await (await uv(m))(['tool', 'uninstall', v.paquet], DELAI_INSTALLATION).catch(() => null)
        : await (await npm(m))(['uninstall', '--global', v.paquet], DELAI_INSTALLATION).catch(() => null)
  if (r === null || r.code !== 0) throw new OutilError('Le retrait n’a pas abouti : fermez les programmes qui utilisent cet outil, puis réessayez.')
}

/**
 * Date de naissance du programme installé : s'il est retiré puis remis par quelqu'un d'autre, elle change et
 * l'outil n'est plus le nôtre. Indéfinie quand Windows ne la donne pas (raccourcis d'application).
 */
export async function temoin(poste: Poste, commande: string): Promise<string | undefined> {
  const chemin = await trouverCommande(poste, null, commande)
  if (chemin === null) return undefined
  return stat(chemin).then((s) => String(Math.round(s.birthtimeMs)), () => undefined)
}

/**
 * L'outil se lance-t-il ? Un programme « .cmd » posé par npm est démarré par Node, à partir de sa fiche.
 * `essai` : « aucun » ne lance rien (le premier lancement de certains programmes écrit chez la personne) et rend null :
 * l'outil est là, mais on ne sait pas dire qu'il se lance.
 */
export async function seLance(m: Moyens, v: Voie, commande: string, essai: 'version' | 'aide' | 'aucun' = 'version'): Promise<boolean | null> {
  try {
    let fichier: string | null
    let args = [essai === 'aide' ? '--help' : '--version']
    if (v.type === 'winget' || v.type === 'brew') {
      fichier = await trouverCommande(m.poste, m.lancer, commande)
      if (essai === 'aucun') return fichier === null ? false : null
    } else if (v.type === 'uv') {
      // uv ne modifie pas le PATH : le programme est cherché là où uv le pose (« .exe » sous Windows seulement)
      fichier = join(await dossierProgrammesUv(m), m.poste.plateforme === 'win32' ? `${commande}.exe` : commande)
      if (!(await existe(fichier))) return false
      return essai === 'aucun' ? null : (await executer(m, fichier, args, 120_000)).code === 0
    } else {
      const racine = (await (await npm(m))(['root', '--global'], DELAI_LECTURE)).stdout.trim()
      const fiche = JSON.parse((await lireTexte(join(racine, v.paquet, 'package.json'))) ?? 'null') as { bin?: string | Record<string, string> } | null
      const programme = typeof fiche?.bin === 'string' ? fiche.bin : fiche?.bin?.[commande]
      if (!programme) return false
      fichier = (await trouverNode(m))!.node
      if (essai === 'aucun') return fichier !== null && (await existe(join(racine, v.paquet, programme))) ? null : false
      args = [join(racine, v.paquet, programme), ...args]
    }
    return fichier !== null && (await executer(m, fichier, args, 60_000)).code === 0
  } catch {
    return false
  }
}
