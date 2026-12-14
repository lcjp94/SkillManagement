// Modifier UNE entrée d'un fichier de réglages de Claude Code sans toucher au reste. Aucun accès disque ici.
// Seules deux listes sont modifiées : « skillOverrides » (skills en sommeil) et « enabledPlugins » (extensions).
export type CleReglage = 'skillOverrides' | 'enabledPlugins'
/** null : l'entrée est absente. */
export type ValeurReglage = string | boolean | null

export class ReglagesIllisiblesError extends Error {
  constructor(message = 'Un fichier de réglages de Claude Code n’est pas lisible : l’application ne le modifie pas pour ne pas l’abîmer. Ouvrez Claude Code, qui signale l’erreur, puis réessayez.') {
    super(message)
    this.name = 'ReglagesIllisiblesError'
  }
}

export type Objet = Record<string, unknown>

/** Marque d'encodage que certains éditeurs Windows mettent en tête de fichier. */
const MARQUE_ENCODAGE = String.fromCharCode(0xfeff)

const estObjet = (v: unknown): v is Objet => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Contenu d'un fichier de réglages ; un fichier absent ou vide vaut un objet vide. */
export function analyser(texte: string | null): Objet {
  const brut = texte ?? ''
  const nu = brut.startsWith(MARQUE_ENCODAGE) ? brut.slice(1) : brut
  if (nu.trim() === '') return {}
  let lu: unknown
  try {
    lu = JSON.parse(nu)
  } catch {
    throw new ReglagesIllisiblesError()
  }
  if (!estObjet(lu)) throw new ReglagesIllisiblesError()
  return lu
}

/** La mise en forme d'un fichier : rien de son contenu, sinon l'ordre de ses rubriques principales. */
export interface Forme {
  retrait: string
  crlf: boolean
  bom: boolean
  finale: boolean
  rubriques: string[]
}

export function formeDe(texte: string | null): Forme {
  if (texte === null) return { retrait: '  ', crlf: false, bom: false, finale: true, rubriques: [] }
  const nu = texte.trim()
  return {
    retrait: /\n([ \t]+)\S/.exec(texte)?.[1] ?? (nu.includes('\n') || nu === '{}' ? '  ' : ''),
    crlf: texte.includes('\r\n'),
    bom: texte.startsWith(MARQUE_ENCODAGE),
    finale: texte.endsWith('\n'),
    rubriques: Object.keys(analyser(texte))
  }
}

/**
 * Réécrit dans la forme donnée : pour un fichier tel que Claude Code l'écrit, défaire un changement rend exactement
 * les mêmes octets. Les rubriques connues reprennent leur place, les nouvelles viennent après.
 */
export function mettreEnForme(objet: Objet, forme: Forme): string {
  const noms = [...forme.rubriques.filter((n) => Object.hasOwn(objet, n)), ...Object.keys(objet).filter((n) => !forme.rubriques.includes(n))]
  const texte = JSON.stringify(Object.fromEntries(noms.map((n) => [n, objet[n]])), null, forme.retrait) + (forme.finale ? '\n' : '')
  return (forme.bom ? MARQUE_ENCODAGE : '') + (forme.crlf ? texte.replaceAll('\n', '\r\n') : texte)
}

/** La valeur d'une entrée ; refuse une forme que l'application ne connaît pas plutôt que de l'écraser. */
export function lireValeur(objet: Objet, cle: CleReglage, nom: string): ValeurReglage {
  const liste = Object.hasOwn(objet, cle) ? objet[cle] : undefined
  if (liste === undefined) return null
  if (!estObjet(liste)) throw new ReglagesIllisiblesError()
  if (!Object.hasOwn(liste, nom)) return null
  const v = liste[nom]
  if (typeof v !== 'string' && typeof v !== 'boolean') throw new ReglagesIllisiblesError()
  return v
}

/**
 * Pose ou retire une entrée. `retirerListeVide` : la liste n'existait pas avant notre changement, elle disparaît
 * avec sa dernière entrée.
 */
export function poser(objet: Objet, cle: CleReglage, nom: string, valeur: ValeurReglage, { retirerListeVide = false } = {}): Objet {
  // Un nom comme « __proto__ » deviendrait le prototype de l'objet au lieu d'une entrée
  if (nom === '__proto__') throw new ReglagesIllisiblesError('Ce nom ne peut pas être enregistré dans les réglages.')
  lireValeur(objet, cle, nom)
  const liste: Objet = { ...(objet[cle] as Objet | undefined) }
  if (valeur === null) delete liste[nom]
  else liste[nom] = valeur
  const suivant = { ...objet }
  if (Object.keys(liste).length > 0 || (Object.hasOwn(objet, cle) && !retirerListeVide)) suivant[cle] = liste
  else delete suivant[cle]
  return suivant
}
