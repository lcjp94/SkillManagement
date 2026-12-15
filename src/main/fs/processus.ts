// Lancement d'un programme de l'ordinateur : jamais de shell, délai et sortie bornés, aucune clé transmise.
import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { access } from 'node:fs/promises'
import { delimiter, join } from 'node:path'

export type Lancer = (fichier: string, args: string[], options: { timeoutMs: number; cwd?: string; env?: NodeJS.ProcessEnv; tailleMax?: number }) => Promise<{ code: number; stdout: string }>

/** Environnement transmis à un programme : rien qui ressemble à une clé, et aucune variable de service. */
export function environnementPropre(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const propre: NodeJS.ProcessEnv = {}
  for (const [nom, valeur] of Object.entries(env)) {
    if (/KEY|TOKEN|SECRET|PASS(WORD|WD)?|MOT_?DE_?PASSE|CREDENTIAL|_CLE$/i.test(nom) || /^SKILLSPECTOR_/i.test(nom) || /^(OPENAI|ANTHROPIC|AZURE|AWS|GOOGLE|NVIDIA)_/i.test(nom)) continue
    propre[nom] = valeur
  }
  return propre
}

export const lancerReel: Lancer = (fichier, args, { timeoutMs, cwd, env, tailleMax = 2_000_000 }) =>
  new Promise((resolve, reject) => {
    execFile(
      fichier,
      args,
      { timeout: timeoutMs, maxBuffer: tailleMax, windowsHide: true, shell: false, cwd, env: environnementPropre(env) },
      (erreur, stdout) => {
        if (!erreur) return resolve({ code: 0, stdout })
        const code = (erreur as NodeJS.ErrnoException & { code?: number | string }).code
        // Code de sortie non nul : ce n'est pas un échec de lancement, l'appelant décide
        if (typeof code === 'number') return resolve({ code, stdout })
        reject(erreur)
      }
    )
  })

/**
 * Cherche un programme dans le PATH, sans passer par un shell. `nom` est donné sans extension ; sous Windows,
 * les extensions essayées sont celles fournies (seuls les .exe sont lancés directement).
 */
export async function trouverExecutable(
  nom: string,
  pathEnv: string | undefined,
  plateforme: NodeJS.Platform = process.platform,
  extensions: string[] = ['.exe']
): Promise<string | null> {
  const noms = plateforme === 'win32' ? extensions.map((e) => `${nom}${e}`) : [nom]
  // Le séparateur suit la plateforme demandée, pas celle qui exécute le code : un PATH de Windows se coupe sur « ; »
  const separateur = plateforme === 'win32' ? ';' : delimiter
  for (const dossier of (pathEnv ?? '').split(separateur).filter(Boolean)) {
    for (const fichier of noms) {
      const chemin = join(dossier, fichier)
      try {
        await access(chemin, plateforme === 'win32' ? constants.F_OK : constants.X_OK)
        return chemin
      } catch {
        // pas ici
      }
    }
  }
  return null
}
