// Les extensions (plugins) par la commande officielle « claude plugin ». Jamais « -y » à l'installation : une
// extension qui demande à exécuter une commande pour s'installer est donc refusée au lieu d'être acceptée d'office.
import { z } from 'zod'
import { envClaude } from './claude-code'
import type { Lancer } from './processus'

export type ScopeClaude = 'user' | 'project' | 'local'

export class ExtensionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ExtensionError'
  }
}

/** « nom@place-de-marché » : ne commence jamais par un tiret, sinon il serait lu comme une option. */
export const IDENTIFIANT_EXTENSION = /^[A-Za-z0-9][\w.-]{0,100}@[A-Za-z0-9][\w.-]{0,100}$/

export const InstalleeSchema = z.object({
  id: z.string(),
  version: z.string().optional(),
  scope: z.string(),
  enabled: z.boolean(),
  installPath: z.string().optional(),
  projectPath: z.string().optional()
})
export type Installee = z.infer<typeof InstalleeSchema>

const DisponibleSchema = z.object({
  pluginId: z.string(),
  name: z.string(),
  description: z.string().optional(),
  marketplaceName: z.string(),
  version: z.string().optional(),
  installCount: z.number().optional(),
  // Une chaîne : un dossier de la place de marché elle-même ; sinon, un autre dépôt
  source: z.union([z.string(), z.object({ source: z.string(), url: z.string().optional(), repo: z.string().optional(), sha: z.string().optional() })])
})
export type Disponible = z.infer<typeof DisponibleSchema>

/** La liste complète dépasse 3 Mo. */
const TAILLE_MAX_CATALOGUE = 30_000_000

async function commande(claude: string, lancer: Lancer, args: string[], cwd: string, timeoutMs: number, tailleMax?: number): Promise<string> {
  let r
  try {
    r = await lancer(claude, ['plugin', ...args], { timeoutMs, cwd, env: envClaude(), tailleMax })
  } catch {
    throw new ExtensionError('Claude Code n’a pas répondu à temps. Vérifiez votre connexion à internet, puis réessayez.')
  }
  if (r.code !== 0) throw new ExtensionError('Claude Code a refusé cette action. Lancez Claude Code et ouvrez « /plugin » pour lire la raison.')
  return r.stdout
}

function lireListe<T>(schema: z.ZodType<T>, sortie: string): T {
  try {
    return schema.parse(JSON.parse(sortie))
  } catch {
    throw new ExtensionError('La réponse de Claude Code n’est pas celle attendue : votre version est peut-être trop ancienne. Mettez Claude Code à jour.')
  }
}

export async function listerInstallees(claude: string, lancer: Lancer, cwd: string): Promise<Installee[]> {
  return lireListe(z.array(InstalleeSchema), await commande(claude, lancer, ['list', '--json'], cwd, 30_000))
}

/** Ce que les places de marché de l'ordinateur proposent et qui n'est pas déjà installé pour tous les projets. */
export async function listerDisponibles(claude: string, lancer: Lancer, cwd: string): Promise<Disponible[]> {
  const sortie = await commande(claude, lancer, ['list', '--available', '--json'], cwd, 120_000, TAILLE_MAX_CATALOGUE)
  const { available } = lireListe(z.object({ available: z.array(z.unknown()) }), sortie)
  // Une fiche d'une forme inconnue est laissée de côté sans faire tomber la liste
  return available.flatMap((a) => {
    const lu = DisponibleSchema.safeParse(a)
    return lu.success ? [lu.data] : []
  })
}

const verifier = (id: string): void => {
  if (!IDENTIFIANT_EXTENSION.test(id)) throw new ExtensionError('Ce nom d’extension n’est pas valide.')
}

export async function installerParClaude(claude: string, lancer: Lancer, id: string, scope: ScopeClaude, cwd: string): Promise<void> {
  verifier(id)
  await commande(claude, lancer, ['install', id, '--scope', scope], cwd, 300_000)
}

/** Les données propres à l'extension sont gardées : elles peuvent exister depuis avant notre installation. */
export async function retirerParClaude(claude: string, lancer: Lancer, id: string, scope: ScopeClaude, cwd: string): Promise<void> {
  verifier(id)
  await commande(claude, lancer, ['uninstall', id, '--scope', scope, '--keep-data'], cwd, 120_000)
}
