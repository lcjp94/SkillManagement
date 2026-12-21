// Langues de l'interface. Le français est la langue d'origine : le texte français sert de clé, et le dictionnaire
// (src/shared/data/en.json) donne l'anglais. Un texte absent du dictionnaire reste en français : jamais de clé nue
// ni de blanc à l'écran. Les valeurs variables s'écrivent « {0} », « {1} »… dans le texte, dans l'ordre des arguments.
export const LANGUES = ['fr', 'en'] as const
export type Langue = (typeof LANGUES)[number]
export const CHOIX_LANGUE = ['auto', 'fr', 'en'] as const
export type ChoixLangue = (typeof CHOIX_LANGUE)[number]

/** « Automatique » suit la langue du système : le français pour un système en français, l'anglais pour tout le reste. */
export function langueEffective(choix: ChoixLangue | undefined, localeSysteme: string): Langue {
  if (choix === 'fr' || choix === 'en') return choix
  return /^fr(\b|-|_)/i.test(localeSysteme) ? 'fr' : 'en'
}

/** Le texte d'une valeur : « faux », « nul » et « absent » ne s'écrivent pas (`condition && « texte »` donne un texte vide, jamais « false »). */
const enTexte = (valeur: unknown): string => (valeur === false || valeur === null || valeur === undefined ? '' : String(valeur))

/** Remplace « {0} », « {1} »… par les valeurs données. Un emplacement sans valeur est laissé tel quel. */
export function remplir(modele: string, valeurs: readonly unknown[]): string {
  return valeurs.length === 0 ? modele : modele.replace(/\{(\d+)\}/g, (brut, i: string) => (Number(i) < valeurs.length ? enTexte(valeurs[Number(i)]) : brut))
}

export type Dictionnaire = Readonly<Record<string, string>>

/**
 * Champs d'une réponse qui contiennent un texte pour la personne. Les autres (identifiants, catégories, chemins,
 * noms saisis) ne sont jamais traduits : l'interface les renvoie tels quels au processus principal.
 */
export const CHAMPS_TEXTE: ReadonlySet<string> = new Set([
  'name', 'nom', 'description', 'libelle', 'libelleInstaller', 'libelleCible', 'raison', 'raisons', 'message', 'remarque', 'pourquoi',
  'texte', 'avertissement', 'avertissements', 'erreur', 'erreurs', 'note', 'aFaire', 'manque', 'requiert', 'besoinsLibelles',
  'retires', 'restaures', 'titre', 'detail', 'mission', 'prerequis', 'etapes'
])

interface Modele {
  prefixe: string
  suffixe: string
  re: RegExp
  /** Numéro d'emplacement du texte français, dans l'ordre où ils apparaissent. */
  ordre: number[]
  anglais: string
}

const echapper = (texte: string): string => texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Au-delà, un texte est un contenu (un skill, un fichier) et non un message : il n'est jamais cherché dans le dictionnaire. */
const LONGUEUR_MAX = 4000

export interface Traducteur {
  /** Texte écrit dans le code avec ses « {0} » : cherché tel quel, puis rempli. Sert à l'interface. */
  modele(fr: string, valeurs?: readonly unknown[]): string
  /** Texte déjà rempli (un message du processus principal) : cherché tel quel, puis reconnu par ses modèles. */
  texte(fr: string): string
  /** Les textes d'une réponse, à n'importe quelle profondeur, dans les seuls champs de CHAMPS_TEXTE. Ne change ni les clés ni la forme. */
  profond<T>(valeur: T): T
}

export function creerTraducteur(dictionnaire: Dictionnaire): Traducteur {
  // Les clés à emplacements deviennent des expressions reconnaissant le texte déjà rempli ; les plus longues d'abord,
  // car elles sont les plus précises. Le préfixe et le suffixe fixes écartent vite presque tous les textes.
  const modeles: Modele[] = Object.entries(dictionnaire)
    .filter(([fr]) => /\{\d+\}/.test(fr))
    .sort((a, b) => b[0].length - a[0].length)
    .map(([fr, anglais]) => {
      const morceaux = fr.split(/\{\d+\}/)
      return {
        prefixe: morceaux[0]!,
        suffixe: morceaux.at(-1)!,
        re: new RegExp(`^${morceaux.map(echapper).join('([\\s\\S]+?)')}$`),
        ordre: [...fr.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1])),
        anglais
      }
    })

  const texte = (fr: string): string => {
    if (fr.length === 0 || fr.length > LONGUEUR_MAX) return fr
    const direct = dictionnaire[fr]
    if (direct !== undefined) return direct
    for (const m of modeles) {
      if (!fr.startsWith(m.prefixe) || !fr.endsWith(m.suffixe)) continue
      const trouve = m.re.exec(fr)
      if (!trouve) continue
      // Les valeurs reconnues sont elles-mêmes traduites si le dictionnaire les connaît (un nom de skill, un libellé)
      const valeurs: string[] = []
      m.ordre.forEach((numero, position) => (valeurs[numero] = dictionnaire[trouve[position + 1]!] ?? trouve[position + 1]!))
      return remplir(m.anglais, valeurs)
    }
    return fr
  }

  // `champ` est le nom de la propriété qui porte la valeur ; un tableau garde celui de sa propriété
  const parcourir = (valeur: unknown, champ: string): unknown => {
    if (typeof valeur === 'string') return CHAMPS_TEXTE.has(champ) ? texte(valeur) : valeur
    if (Array.isArray(valeur)) return valeur.map((v) => parcourir(v, champ))
    if (valeur !== null && typeof valeur === 'object') return Object.fromEntries(Object.entries(valeur).map(([k, v]) => [k, parcourir(v, k)]))
    return valeur
  }
  const profond = <T>(valeur: T): T => parcourir(valeur, '') as T

  return {
    modele: (fr, valeurs = []) => remplir(dictionnaire[fr] ?? fr, valeurs),
    texte,
    profond
  }
}
