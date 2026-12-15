// L'application Claude (discussion) : ce qu'on peut lui ajouter sans passer par Claude Code. Deux choses seulement :
// un serveur qui s'exécute sur l'ordinateur, inscrit dans claude_desktop_config.json, et un skill, que la personne
// envoie elle-même sous forme de fichier ZIP. Aucun accès disque ici.
import type { FicheConnexion } from '@shared/schemas/connexions'
import { creerZip } from './archive-zip'
import { preparer, skillMarkdown, type SkillAEcrire } from './layouts'
import { ReglagesIllisiblesError, type Objet } from './reglages-claude'

/** Limites annoncées par l'aide de l'application Claude pour un skill envoyé en ZIP (consultée le 15 décembre 2026). */
export const LIMITE_NOM = 64
export const LIMITE_DESCRIPTION = 200

const estObjet = (v: unknown): v is Objet => typeof v === 'object' && v !== null && !Array.isArray(v)

/** L'entrée d'un serveur ; undefined s'il n'y est pas. Une forme inconnue est refusée plutôt qu'écrasée. */
export function lireServeur(objet: Objet, nom: string): unknown {
  const liste = Object.hasOwn(objet, 'mcpServers') ? objet['mcpServers'] : undefined
  if (liste === undefined) return undefined
  if (!estObjet(liste)) throw new ReglagesIllisiblesError()
  return Object.hasOwn(liste, nom) ? liste[nom] : undefined
}

/** Pose (ou, avec `undefined`, retire) un serveur. `retirerListeVide` : la liste n'existait pas avant, elle part avec le dernier. */
export function poserServeur(objet: Objet, nom: string, valeur: object | undefined, { retirerListeVide = false } = {}): Objet {
  // Un nom comme « __proto__ » deviendrait le prototype de l'objet au lieu d'une entrée
  if (nom === '__proto__') throw new ReglagesIllisiblesError('Ce nom ne peut pas être enregistré dans la configuration.')
  lireServeur(objet, nom)
  const liste: Objet = { ...(objet['mcpServers'] as Objet | undefined) }
  if (valeur === undefined) delete liste[nom]
  else liste[nom] = valeur
  const suivant = { ...objet }
  if (Object.keys(liste).length > 0 || (Object.hasOwn(objet, 'mcpServers') && !retirerListeVide)) suivant['mcpServers'] = liste
  else delete suivant['mcpServers']
  return suivant
}

/** Ce que l'application Claude lance : la forme de sa documentation, avec la version exacte du paquet vérifié. */
export const serveurDeBureau = (fiche: Extract<FicheConnexion, { type: 'programme' }>): { command: string; args: string[] } => ({
  command: 'npx',
  args: ['-y', `${fiche.paquet}@${fiche.version}`]
})

export type Archive = { slug: string; fichier: string; zip: Buffer }

/**
 * Un ZIP par skill : le dossier du skill à la racine, son SKILL.md dedans, comme le demande l'aide de l'application
 * Claude. Les skills qui ne peuvent pas être envoyés tels quels sont refusés avec la raison.
 */
export function archivesDesSkills(skills: SkillAEcrire[]): { archives: Archive[]; refus: { slug: string; raison: string }[] } {
  const { prets, refus } = preparer(skills)
  const archives: Archive[] = []
  for (const s of prets) {
    const description = s.description.replace(/\s+/g, ' ').trim()
    if (s.slug.length > LIMITE_NOM) refus.push({ slug: s.slug, raison: `Le nom dépasse ${LIMITE_NOM} caractères, limite de l’application Claude.` })
    else if (description.length > LIMITE_DESCRIPTION) refus.push({ slug: s.slug, raison: `La description dépasse ${LIMITE_DESCRIPTION} caractères, limite de l’application Claude : raccourcissez-la.` })
    else archives.push({ slug: s.slug, fichier: `${s.slug}.zip`, zip: creerZip([{ nom: `${s.slug}/` }, { nom: `${s.slug}/SKILL.md`, contenu: skillMarkdown(s) }]) })
  }
  return { archives, refus }
}
