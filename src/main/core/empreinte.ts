// Empreinte SHA-256 en hexadécimal : la seule définition. Elle sert à reconnaître un fichier que l'application a écrit,
// un réglage qu'elle a posé ou un contenu importé, et doit donner le même résultat partout.
import { createHash } from 'node:crypto'

export const sha256 = (donnees: string | Buffer): string => createHash('sha256').update(donnees).digest('hex')
