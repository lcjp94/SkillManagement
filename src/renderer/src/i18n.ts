// Les textes de l'interface. Le texte français écrit dans le code est la clé ; l'anglais vient du dictionnaire.
// La langue est connue dès le chargement (relevée par le preload) : elle ne change qu'en rechargeant la page.
import { createElement, Fragment, type ReactNode } from 'react'
import { remplir, type Langue } from '@shared/i18n'
import { traducteurEn } from '@shared/dictionnaire-en'

export const langue: Langue = window.skillmanagement?.langue ?? 'fr'

/** Format des dates et des nombres de la langue choisie. */
export const LOCALE = langue === 'en' ? 'en-GB' : 'fr-FR'

/**
 * Ce qu'un emplacement « {0} » peut recevoir : du texte, un nombre, ou « rien » (`condition && texte` ne s'écrit pas).
 * Un élément visuel n'en fait pas partie (il s'afficherait « [object Object] ») : voir `tx`.
 */
type Valeur = string | number | boolean | null | undefined

/** `t('Étape {0} sur {1}', 2, 5)` : le texte français, ses valeurs dans l'ordre ; rendu dans la langue choisie. */
export function t(fr: string, ...valeurs: Valeur[]): string {
  return langue === 'fr' ? remplir(fr, valeurs) : traducteurEn.modele(fr, valeurs)
}

/** Comme `t`, mais les valeurs peuvent être des éléments visuels (un nom de donnée mis en forme, un lien…). */
export function tx(fr: string, ...valeurs: ReactNode[]): ReactNode {
  const modele = langue === 'fr' ? fr : traducteurEn.modele(fr, [])
  const morceaux = modele.split(/(\{\d+\})/).map((morceau, i) => {
    const emplacement = /^\{(\d+)\}$/.exec(morceau)
    if (!emplacement) return morceau
    const rang = Number(emplacement[1])
    return rang < valeurs.length ? createElement(Fragment, { key: i }, valeurs[rang]) : morceau
  })
  return createElement(Fragment, null, ...morceaux)
}

/** Un texte venu du processus principal est déjà dans la bonne langue : cette fonction ne sert qu'à le dire. */
export const tel = (texte: string): string => texte
