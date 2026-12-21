// Une version d'un skill importé : ce qui change à chaque mise à jour, et de quoi revenir à la précédente.
import type { Skill, VersionPrecedente } from '@shared/schemas/catalog'

const CHAMPS_VERSION = ['name', 'description', 'content', 'tokenEstimate', 'sourceHash', 'sourceBlob', 'sourceCommit', 'sourceLicence', 'sourceVersion', 'misAJourLe', 'scan'] as const

/** La version courante d'un skill, telle qu'on la garde avant de la remplacer (les champs absents restent absents). */
export function versionDe(skill: Skill): VersionPrecedente {
  const version: Record<string, unknown> = {}
  for (const champ of CHAMPS_VERSION) if (skill[champ] !== undefined) version[champ] = skill[champ]
  return version as unknown as VersionPrecedente
}

/** Remet une version gardée : tout ce qui dépend de la version courante est remplacé, rien n'en est conservé par mégarde. */
export function restaurer(skill: Skill, version: VersionPrecedente, maintenant: string): Skill {
  const exclus = new Set<string>([...CHAMPS_VERSION, 'precedente'])
  const identite = Object.fromEntries(Object.entries(skill).filter(([champ]) => !exclus.has(champ)))
  return { ...identite, ...version, misAJourLe: maintenant } as unknown as Skill
}
