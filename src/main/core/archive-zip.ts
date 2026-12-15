// Un fichier ZIP, écrit à la main : aucune bibliothèque de l'application n'en produit, et le besoin est étroit (quelques
// fichiers de texte). Le format suit la spécification PKWARE : en-têtes locaux, répertoire central, fin de répertoire.
// Aucun accès disque ici.
import { crc32, deflateRawSync } from 'node:zlib'

export interface EntreeZip {
  /** Chemin dans l'archive, avec des « / » ; un nom qui finit par « / » est un dossier. */
  nom: string
  contenu?: string
}

// Date fixe (1er janvier 1980, l'origine du format) : la même entrée donne toujours les mêmes octets, donc la même
// empreinte, et l'on sait reconnaître un fichier déjà préparé.
const DATE_DOS = (1 << 5) | 1
const HEURE_DOS = 0
const UTF8 = 0x0800

const u16 = (n: number): Buffer => {
  const b = Buffer.alloc(2)
  b.writeUInt16LE(n)
  return b
}
const u32 = (n: number): Buffer => {
  const b = Buffer.alloc(4)
  b.writeUInt32LE(n >>> 0)
  return b
}

export function creerZip(entrees: EntreeZip[]): Buffer {
  const locaux: Buffer[] = []
  const centraux: Buffer[] = []
  let decalage = 0
  for (const e of entrees) {
    if (e.nom.includes('\\') || e.nom.startsWith('/') || e.nom.split('/').includes('..')) throw new Error('Nom de fichier invalide pour une archive.')
    const dossier = e.nom.endsWith('/')
    const nom = Buffer.from(e.nom, 'utf8')
    const brut = Buffer.from(dossier ? '' : (e.contenu ?? ''), 'utf8')
    const donnees = dossier ? brut : deflateRawSync(brut, { level: 9 })
    const methode = dossier ? 0 : 8
    const crc = dossier ? 0 : crc32(brut)
    const commun = [u16(20), u16(UTF8), u16(methode), u16(HEURE_DOS), u16(DATE_DOS), u32(crc), u32(donnees.length), u32(brut.length), u16(nom.length), u16(0)]
    locaux.push(Buffer.concat([u32(0x04034b50), ...commun, nom, donnees]))
    // Le même début d'en-tête, puis : version de création, commentaire, disque, attributs, position de l'en-tête local
    centraux.push(Buffer.concat([u32(0x02014b50), u16(20), ...commun, u16(0), u16(0), u16(0), u32(dossier ? 0x10 : 0), u32(decalage), nom]))
    decalage += locaux.at(-1)!.length
  }
  const centre = Buffer.concat(centraux)
  const fin = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(entrees.length), u16(entrees.length), u32(centre.length), u32(decalage), u16(0)])
  return Buffer.concat([...locaux, centre, fin])
}
