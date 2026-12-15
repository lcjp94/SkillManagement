import skillsBrut from './skills.json'
import profilesBrut from './profiles.json'
import scanRulesBrut from './scan-rules.json'
import contenusEnBrut from './skills-en.json'
import { traducteurEn } from '../dictionnaire-en'
import {
  BuiltinSkillSchema,
  ProfilesSchema,
  type Profiles,
  type ScanRules,
  ScanRulesSchema,
  type Skill
} from '../schemas/catalog'
import { z } from 'zod'

export interface Catalogue {
  skills: Skill[]
  profiles: Profiles
  scanRules: ScanRules
}

// Les données embarquées passent par zod comme toute entrée : une erreur de saisie
// dans un JSON doit faire échouer le démarrage, pas se découvrir à l'usage.
export function chargerCatalogue(brut: { skills: unknown; profiles: unknown; scanRules: unknown }): Catalogue {
  const skills = z.array(BuiltinSkillSchema).parse(brut.skills)
  const slugs = new Set<string>()
  for (const skill of skills) {
    if (slugs.has(skill.slug)) throw new Error(`Skill intégré en double : ${skill.slug}`)
    slugs.add(skill.slug)
  }
  return {
    skills: skills.map((skill) => ({ ...skill, source: 'integre' as const })),
    profiles: ProfilesSchema.parse(brut.profiles),
    scanRules: ScanRulesSchema.parse(brut.scanRules)
  }
}

// Contenu des skills intégrés en anglais (slug → corps). Le nom, la description et les étiquettes viennent du dictionnaire
// de l'interface ; seul le corps, qui n'est pas du texte d'interface, a son propre fichier.
export const CONTENUS_EN: Record<string, string> = z.record(z.string(), z.string()).parse(contenusEnBrut)

const versAnglais = new WeakMap<readonly Skill[], Skill[]>()

/**
 * Les skills intégrés dans leur version anglaise : ce que la personne lit, analyse et installe quand l'interface est en
 * anglais. Le slug, les catégories et l'estimation de taille ne changent pas (le conseil reste identique d'une langue à
 * l'autre). Un skill sans traduction reste en français plutôt que de manquer.
 */
export function skillsEnAnglais(skills: readonly Skill[]): Skill[] {
  let traduits = versAnglais.get(skills)
  if (!traduits) {
    traduits = skills.map((k) => ({
      ...k,
      name: traducteurEn.texte(k.name),
      description: traducteurEn.texte(k.description),
      content: CONTENUS_EN[k.slug] ?? k.content
    }))
    versAnglais.set(skills, traduits)
  }
  return traduits
}

let memo: Catalogue | undefined

export function getCatalogue(): Catalogue {
  memo ??= chargerCatalogue({ skills: skillsBrut, profiles: profilesBrut, scanRules: scanRulesBrut })
  return memo
}
