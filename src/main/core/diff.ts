// Différences ligne à ligne entre deux textes, pour montrer ce qu'une mise à jour change. Calcul pur, borné : au-delà
// d'une certaine taille on ne donne que les totaux (jamais de calcul qui bloque l'application).

export interface LigneDiff {
  type: '+' | '-' | ' '
  texte: string
}

export interface Difference {
  ajoutees: number
  retirees: number
  /** Les lignes changées avec un peu de contexte ; vide si le texte est trop gros pour être comparé ou s'il est identique. */
  lignes: LigneDiff[]
  /** Vrai quand l'affichage est coupé (trop de changements) ou n'a pas pu être calculé. */
  tronque: boolean
}

const CELLULES_MAX = 4_000_000

/** Plus longue sous-suite commune (programmation dynamique) sur les lignes qui diffèrent, après retrait des bouts communs. */
export function diffLignes(avant: string, apres: string, { contexte = 2, max = 300 }: { contexte?: number; max?: number } = {}): Difference {
  const a = avant.split(/\r?\n/)
  const b = apres.split(/\r?\n/)
  let debut = 0
  while (debut < a.length && debut < b.length && a[debut] === b[debut]) debut++
  let fin = 0
  while (fin < a.length - debut && fin < b.length - debut && a[a.length - 1 - fin] === b[b.length - 1 - fin]) fin++
  const milieuA = a.slice(debut, a.length - fin)
  const milieuB = b.slice(debut, b.length - fin)
  if (milieuA.length === 0 && milieuB.length === 0) return { ajoutees: 0, retirees: 0, lignes: [], tronque: false }
  if (milieuA.length * milieuB.length > CELLULES_MAX) return { ajoutees: milieuB.length, retirees: milieuA.length, lignes: [], tronque: true }

  // Table des longueurs de sous-suites communes, parcourue à l'envers pour produire les lignes dans l'ordre
  const n = milieuA.length
  const m = milieuB.length
  const largeur = m + 1
  const table = new Uint16Array((n + 1) * largeur)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * largeur + j] = milieuA[i] === milieuB[j] ? table[(i + 1) * largeur + j + 1]! + 1 : Math.max(table[(i + 1) * largeur + j]!, table[i * largeur + j + 1]!)
    }
  }
  const brut: LigneDiff[] = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && milieuA[i] === milieuB[j]) {
      brut.push({ type: ' ', texte: milieuA[i]! })
      i++
      j++
    } else if (j < m && (i === n || table[i * largeur + j + 1]! > table[(i + 1) * largeur + j]!)) {
      brut.push({ type: '+', texte: milieuB[j++]! })
    } else {
      brut.push({ type: '-', texte: milieuA[i++]! })
    }
  }

  const ajoutees = brut.filter((l) => l.type === '+').length
  const retirees = brut.filter((l) => l.type === '-').length
  // On garde les lignes changées et leur contexte, avec le début et la fin communs qui entourent le milieu
  const garder = new Array<boolean>(brut.length).fill(false)
  brut.forEach((l, k) => {
    if (l.type === ' ') return
    for (let c = Math.max(0, k - contexte); c <= Math.min(brut.length - 1, k + contexte); c++) garder[c] = true
  })
  const lignes: LigneDiff[] = []
  const avantMilieu = a.slice(Math.max(0, debut - contexte), debut).map((texte): LigneDiff => ({ type: ' ', texte }))
  const apresMilieu = a.slice(a.length - fin, a.length - fin + contexte).map((texte): LigneDiff => ({ type: ' ', texte }))
  lignes.push(...avantMilieu, ...brut.filter((_, k) => garder[k]), ...apresMilieu)
  return { ajoutees, retirees, lignes: lignes.slice(0, max), tronque: lignes.length > max }
}
