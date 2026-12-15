// Ce que Windows interdit dans un nom de fichier ou de dossier. Une seule définition, pour les noms de projet (schéma
// partagé) comme pour les chemins du plan d'écriture (main) : les deux doivent refuser exactement la même chose.

/** Noms réservés (« CON », « NUL », « COM1 »…), avec ou sans extension. */
export const RESERVES_WINDOWS = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i

/** Caractères interdits dans un nom, contrôles compris. */
export const CARACTERES_INTERDITS = /[<>:"/\\|?*\u0000-\u001f]/
