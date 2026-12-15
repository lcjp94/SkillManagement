// Les textes de l'interface. Le texte français écrit dans le code est la clé ; l'anglais vient du dictionnaire.
// La langue est connue dès le chargement (relevée par le preload) : elle ne change qu'en rechargeant la page.
import { remplir, type Langue } from '@shared/i18n'
import { traducteurEn } from '@shared/dictionnaire-en'

export const langue: Langue = window.skillmanagement?.langue ?? 'fr'

/** Format des dates et des nombres de la langue choisie. */
export const LOCALE = langue === 'en' ? 'en-GB' : 'fr-FR'

/** `t('Étape {0} sur {1}', 2, 5)` : le texte français, ses valeurs dans l'ordre ; rendu dans la langue choisie. */
export function t(fr: string, ...valeurs: unknown[]): string {
  return langue === 'fr' ? remplir(fr, valeurs) : traducteurEn.modele(fr, valeurs)
}

/** Un texte venu du processus principal est déjà dans la bonne langue : cette fonction ne sert qu'à le dire. */
export const tel = (texte: string): string => texte
