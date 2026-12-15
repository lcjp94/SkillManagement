// Empreinte SHA-256 en hexadécimal : la seule définition. Elle sert à reconnaître un fichier que l'application a écrit,
// un réglage qu'elle a posé ou un contenu importé, et doit donner le même résultat partout.
import { createHash } from 'node:crypto'

export const sha256 = (donnees: string | Buffer): string => createHash('sha256').update(donnees).digest('hex')

/**
 * Empreinte « Git » d'un fichier (celle que GitHub donne à chaque fichier de son arbre) : SHA-1 de « blob <taille>\0 » suivi
 * du contenu. Elle permet de savoir qu'un fichier du dépôt n'a pas changé sans le télécharger.
 */
export const shaGit = (texte: string): string => {
  const octets = Buffer.from(texte, 'utf8')
  return createHash('sha1').update(`blob ${octets.length}\0`).update(octets).digest('hex')
}
