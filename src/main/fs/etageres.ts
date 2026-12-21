// L'étagère d'une place d'extensions : le dossier, rangé dans les données de l'application, où les extensions analysées
// sont recopiées telles quelles avant d'être données à Claude Code. Claude Code ne lit donc que ce qui a été analysé.
// Rien ici ne touche à la configuration de Claude Code ; le retrait supprime seulement ce dossier, jamais un lien suivi.
import { mkdir, lstat, readdir, readFile, rename, rm, rmdir, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import type { FichierGarde } from '../core/extension'
import { sha256 } from '../core/empreinte'
import { ecrireAtomique } from './atomic'
import { NOM_PLACE } from './extensions'
import { estDans } from './perimetre'

export class EtagereError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EtagereError'
  }
}

export const dossierEtageres = (dossierDonnees: string): string => join(dossierDonnees, 'etageres')

export function dossierEtagere(dossierDonnees: string, place: string): string {
  if (!NOM_PLACE.test(place)) throw new EtagereError('Ce nom de place d’extensions n’est pas valide.')
  return join(dossierEtageres(dossierDonnees), place)
}

const NOM_EXTENSION = /^[A-Za-z0-9][\w.-]{0,80}$/
const MANIFESTE = '.claude-plugin/plugin.json'

export interface ExtensionARanger {
  nom: string
  description: string
  version: string | null
  gardes: FichierGarde[]
}

/** La liste que Claude Code lit : une entrée par dossier de l'étagère qui a un manifeste. Le nôtre, jamais celui du dépôt. */
async function ecrireListe(etagere: string, place: string): Promise<void> {
  const dossiers = await readdir(join(etagere, 'plugins')).catch(() => [])
  const plugins: object[] = []
  for (const nom of dossiers.sort()) {
    if (!NOM_EXTENSION.test(nom)) continue
    const manifeste = await readFile(join(etagere, 'plugins', nom, ...MANIFESTE.split('/')), 'utf8').catch(() => null)
    if (manifeste === null) continue
    let description = ''
    try {
      const d = (JSON.parse(manifeste) as { description?: unknown }).description
      description = typeof d === 'string' ? d.slice(0, 400) : ''
    } catch {
      continue
    }
    plugins.push({ name: nom, source: `./plugins/${nom}`, ...(description === '' ? {} : { description }) })
  }
  const liste = { name: place, owner: { name: 'SkillManagement' }, metadata: { description: 'Extensions analysées puis recopiées par SkillManagement.' }, plugins }
  await mkdir(join(etagere, '.claude-plugin'), { recursive: true })
  await ecrireAtomique(join(etagere, '.claude-plugin', 'marketplace.json'), `${JSON.stringify(liste, null, 2)}\n`)
}

/**
 * Recopie l'extension (seulement ses fichiers gardés) sur l'étagère, puis met la liste à jour. Le dossier est préparé
 * à côté puis renommé : une coupure ne laisse jamais une extension à moitié recopiée.
 */
export async function ranger(dossierDonnees: string, place: string, e: ExtensionARanger, id: string): Promise<string> {
  if (!NOM_EXTENSION.test(e.nom)) throw new EtagereError('Ce nom d’extension n’est pas valide.')
  const etagere = dossierEtagere(dossierDonnees, place)
  const final = join(etagere, 'plugins', e.nom)
  const temp = join(etagere, 'plugins', `.${e.nom}.${id}.tmp`)
  await mkdir(join(etagere, 'plugins'), { recursive: true })
  await rm(temp, { recursive: true, force: true })
  try {
    for (const f of e.gardes) {
      const chemin = join(temp, ...f.nom.split('/'))
      if (!estDans(temp, chemin)) throw new EtagereError('Un fichier de l’extension sortirait de son dossier : rien n’a été recopié.')
      await mkdir(join(chemin, '..'), { recursive: true })
      await writeFile(chemin, f.octets)
    }
    await rm(final, { recursive: true, force: true })
    await rename(temp, final)
  } catch (erreur) {
    await rm(temp, { recursive: true, force: true }).catch(() => undefined)
    throw erreur
  }
  await ecrireListe(etagere, place)
  return etagere
}

/** Supprime l'étagère d'une place, et seulement elle : jamais un lien suivi, jamais hors du dossier des étagères. */
export async function retirerEtagere(dossierDonnees: string, place: string): Promise<void> {
  const etagere = dossierEtagere(dossierDonnees, place)
  const info = await lstat(etagere).catch(() => null)
  if (info === null) return
  if (info.isSymbolicLink() || !info.isDirectory() || !estDans(dossierEtageres(dossierDonnees), etagere)) throw new EtagereError('L’étagère n’est pas un dossier ordinaire : elle est laissée telle quelle.')
  await rm(etagere, { recursive: true, force: true })
  // Le dossier des étagères, créé avec la première, disparaît avec la dernière
  if ((await readdir(dossierEtageres(dossierDonnees)).catch(() => null))?.length === 0) await rmdir(dossierEtageres(dossierDonnees))
}

/** Empreinte de chaque fichier d'un dossier (chemin relatif en « / »). Les liens ne sont pas suivis : ils comptent comme des écarts. */
export async function empreintes(dossier: string): Promise<Map<string, string>> {
  const sortie = new Map<string, string>()
  const parcourir = async (d: string): Promise<void> => {
    for (const nom of await readdir(d)) {
      const chemin = join(d, nom)
      const info = await lstat(chemin)
      if (info.isDirectory() && !info.isSymbolicLink()) await parcourir(chemin)
      else sortie.set(relative(dossier, chemin).split(sep).join('/'), info.isFile() ? sha256(await readFile(chemin)) : 'lien')
    }
  }
  await parcourir(dossier)
  return sortie
}

/** Ce que Claude Code a recopié est-il identique à ce qui a été analysé ? Rend les écarts (vide : identique). */
export async function comparer(installe: string, gardes: FichierGarde[]): Promise<string[]> {
  const la = await empreintes(installe)
  const attendu = new Map(gardes.map((g) => [g.nom, sha256(g.octets)]))
  const ecarts: string[] = []
  for (const [nom, h] of attendu) if (la.get(nom) !== h) ecarts.push(nom)
  for (const nom of la.keys()) if (!attendu.has(nom)) ecarts.push(nom)
  return ecarts
}
