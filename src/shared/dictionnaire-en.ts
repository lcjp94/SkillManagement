// Le dictionnaire français → anglais, chargé une fois : le processus principal et l'interface s'en servent chacun.
import { creerTraducteur, type Dictionnaire } from './i18n'
import en from './data/en.json'

export const DICTIONNAIRE_EN: Dictionnaire = en
export const traducteurEn = creerTraducteur(DICTIONNAIRE_EN)
