// Les connexions à des services, par la commande officielle « claude mcp ». On ne garde jamais leur configuration :
// elle peut contenir des clés. Seules sortent d'ici une empreinte et l'état annoncé par Claude Code.
import { join } from 'node:path'
import type { EtatVerification } from '@shared/contrat'
import { entreeProjet } from '../core/inventaire'
import { analyser } from '../core/reglages-claude'
import { executerClaude, type Poste } from './claude-code'
import type { ScopeClaude } from './extensions'
import { sha256 } from '../core/empreinte'
import { lireTexte } from './lecture'
import type { Lancer } from './processus'

export class ConnexionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConnexionError'
  }
}

/** ~/.claude.json grossit avec l'historique des projets. */
const TAILLE_MAX_CLAUDE_JSON = 50_000_000

export type Serveurs = Record<string, unknown>

export interface Declarees {
  partout: Serveurs
  /** « .mcp.json » du dossier. */
  equipe: Serveurs
  /** « vous seul », par dossier de projet tel que Claude Code le note. */
  parProjet: Record<string, Serveurs>
}

const objet = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

export async function lireDeclarees(poste: Poste, dossier: string | null): Promise<Declarees> {
  const claudeJson = analyser(await lireTexte(poste.fichierClaude, TAILLE_MAX_CLAUDE_JSON))
  const equipe = dossier === null ? {} : analyser(await lireTexte(join(dossier, '.mcp.json')))
  return {
    partout: objet(claudeJson['mcpServers']),
    equipe: objet(equipe['mcpServers']),
    parProjet: Object.fromEntries(Object.entries(objet(claudeJson['projects'])).map(([cle, p]) => [cle, objet(objet(p)['mcpServers'])]))
  }
}

/** Les connexions « vous seul » d'un dossier de projet. */
export const duProjet = (d: Declarees, racine: string): Serveurs => entreeProjet({ projects: d.parProjet }, racine) as Serveurs

const trier = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(trier) : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, trier(x)])) : v

/** Empreinte d'une configuration : dit si elle a changé, sans la recopier. */
export const empreinte = (configuration: unknown): string => sha256(JSON.stringify(trier(configuration)))

export const adresseDe = (configuration: unknown): string | null => {
  const url = objet(configuration)['url']
  return typeof url === 'string' ? url : null
}

async function mcp(claude: string, lancer: Lancer, args: string[], cwd: string, timeoutMs: number): Promise<{ code: number; stdout: string }> {
  const r = await executerClaude(claude, lancer, ['mcp', ...args], { cwd, timeoutMs })
  if (r === null) throw new ConnexionError('Claude Code n’a pas répondu à temps. Vérifiez votre connexion à internet, puis réessayez.')
  return r
}

export async function ajouterParClaude(claude: string, lancer: Lancer, nom: string, configuration: object, scope: ScopeClaude, cwd: string): Promise<void> {
  // La configuration proposée ne contient aucune clé : elle peut passer en argument
  const r = await mcp(claude, lancer, ['add-json', '--scope', scope, nom, JSON.stringify(configuration)], cwd, 60_000)
  if (r.code !== 0) throw new ConnexionError('Claude Code a refusé d’ajouter cette connexion.')
}

export async function retirerParClaude(claude: string, lancer: Lancer, nom: string, scope: ScopeClaude, cwd: string): Promise<void> {
  const r = await mcp(claude, lancer, ['remove', nom, '--scope', scope], cwd, 60_000)
  if (r.code !== 0) throw new ConnexionError('Claude Code a refusé de retirer cette connexion.')
}

/** Oublie la connexion au compte. Sans objet pour un service sans compte : l'échec n'arrête rien. */
export async function deconnecterParClaude(claude: string, lancer: Lancer, nom: string, cwd: string): Promise<void> {
  await mcp(claude, lancer, ['logout', nom], cwd, 30_000)
}

/** La ligne « Status » de « claude mcp get ». Le reste de la sortie (adresse, réglages) n'est ni gardé ni transmis. */
export function lireEtat(sortie: string): EtatVerification {
  const etat = /^\s*Status:\s*(.+)$/m.exec(sortie)?.[1] ?? ''
  if (/pending approval/i.test(etat)) return 'a-approuver'
  if (/needs authentication/i.test(etat)) return 'compte-a-connecter'
  if (/failed/i.test(etat)) return 'en-panne'
  if (/connected/i.test(etat) && !/not /i.test(etat)) return 'repond'
  return 'non-verifie'
}

/** Démarre la connexion demandée, et elle seule, pour voir si elle répond. */
export async function verifierParClaude(claude: string, lancer: Lancer, nom: string, cwd: string): Promise<EtatVerification> {
  const r = await mcp(claude, lancer, ['get', nom], cwd, 90_000)
  return r.code === 0 ? lireEtat(r.stdout) : 'non-verifie'
}
