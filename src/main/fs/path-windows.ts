// Le PATH inscrit dans le registre de Windows. Lu et corrigé par PowerShell, qui rend les accents intacts et laisse
// les %VARIABLES% telles quelles. Les scripts sont fixes : les valeurs leur arrivent par l'environnement.
import { isAbsolute } from 'node:path'
import { existe } from './lecture'
import type { Lancer } from './processus'

export interface Registre {
  powershell: string
  /** La clé de l'utilisateur courant qui porte son PATH ; une clé jetable pour les essais. */
  rubrique: string
}

export interface PathInscrit {
  machine: string[]
  personnel: string[]
}

const DEBUT = "$ErrorActionPreference='Stop'"
const BRUT = "[string]$k.GetValue('Path','','DoNotExpandEnvironmentNames')"

const LIRE = `${DEBUT}
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
function Lire($ruche,$cle){$k=$ruche.OpenSubKey($cle);if($k){${BRUT}}else{''}}
ConvertTo-Json -Compress @{machine=(Lire ([Microsoft.Win32.Registry]::LocalMachine) 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment');personnel=(Lire ([Microsoft.Win32.Registry]::CurrentUser) $env:SM_PATH_RUBRIQUE)}`

// Seules les entrées demandées partent : le reste, son ordre et le type de la valeur sont repris tels quels
const RETIRER = `${DEBUT}
$retirer=ConvertFrom-Json $env:SM_PATH_RETIRER
$k=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($env:SM_PATH_RUBRIQUE,$true)
$garde=@((${BRUT}).Split([char]';')|Where-Object{$retirer -cnotcontains $_})
$k.SetValue('Path',($garde -join ';'),$k.GetValueKind('Path'))`

// Seule la présence sort : 1 ou 0 (une variable vide compte pour absente). La valeur n'est jamais transmise
const VARIABLE_PRESENTE = `${DEBUT}
$k=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($env:SM_PATH_RUBRIQUE)
if($k -and $k.GetValue($env:SM_VARIABLE_NOM)){'1'}else{'0'}`

const executer = (r: Registre, lancer: Lancer, script: string, env: NodeJS.ProcessEnv = {}) =>
  lancer(r.powershell, ['-NoProfile', '-NonInteractive', '-Command', script], { timeoutMs: 20_000, env: { ...process.env, SM_PATH_RUBRIQUE: r.rubrique, ...env } })

/** Les dossiers inscrits, variables non développées ; null si la lecture échoue. */
export async function lirePathInscrit(r: Registre, lancer: Lancer): Promise<PathInscrit | null> {
  try {
    const { code, stdout } = await executer(r, lancer, LIRE)
    if (code !== 0) return null
    const lu = JSON.parse(stdout) as { machine: string; personnel: string }
    return { machine: lu.machine.split(';').filter(Boolean), personnel: lu.personnel.split(';').filter(Boolean) }
  } catch {
    return null
  }
}

export const developper = (dossier: string): string => dossier.replace(/%([^%]+)%/g, (tout, nom: string) => process.env[nom] ?? tout)

/** Vrai seulement si l'absence est certaine : variable inconnue, chemin relatif ou accès refusé valent « présent ». */
async function disparu(dossier: string): Promise<boolean> {
  const chemin = developper(dossier)
  if (chemin.includes('%') || !isAbsolute(chemin)) return false
  return !(await existe(chemin).catch(() => true))
}

/** Parmi `candidats`, retire du PATH de la personne ceux dont le dossier n'existe plus. Rend ceux qui sont partis. */
export async function retirerDossiersDisparus(r: Registre, lancer: Lancer, candidats: string[]): Promise<string[]> {
  const inscrits = (await lirePathInscrit(r, lancer))?.personnel ?? []
  const morts: string[] = []
  for (const d of candidats) if (inscrits.includes(d) && (await disparu(d))) morts.push(d)
  if (morts.length === 0) return []
  const resultat = await executer(r, lancer, RETIRER, { SM_PATH_RETIRER: JSON.stringify(morts) }).catch(() => null)
  return resultat?.code === 0 ? morts : []
}

/** La variable est-elle définie pour la personne (réglages de Windows) ? Seule sa présence est connue, jamais sa valeur. Null : lecture impossible. */
export async function variableInscrite(r: Registre, lancer: Lancer, nom: string): Promise<boolean | null> {
  if (!/^[A-Z][A-Z0-9_]{1,63}$/.test(nom)) return null
  try {
    const { code, stdout } = await executer(r, lancer, VARIABLE_PRESENTE, { SM_VARIABLE_NOM: nom })
    return code === 0 ? stdout.trim() === '1' : null
  } catch {
    return null
  }
}
