// Un fichier ZIP : écrit à la main (quelques fichiers de texte, aucune bibliothèque de l'application n'écrit de ZIP), lu avec yauzl.
// L'écriture suit la spécification PKWARE : en-têtes locaux, répertoire central, fin de répertoire. Aucun accès disque ici.
import { crc32, deflateRawSync } from 'node:zlib'
import yauzl from 'yauzl'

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

// --- Lecture --------------------------------------------------------------------------------------------------

export class ZipError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ZipError'
  }
}

export interface FichierZip {
  /** Chemin relatif à la racine de l'archive (le dossier unique du dessus est retiré), avec des « / ». */
  nom: string
  /** Null : le fichier dépasse la taille permise, il n'a pas été lu. */
  octets: Buffer | null
  taille: number
  /** Un lien symbolique : son contenu est la cible, jamais un fichier à suivre. */
  lien: boolean
}

export interface LimitesZip {
  entrees: number
  /** Somme des tailles annoncées : au-delà, l'archive est refusée avant d'être décompressée. */
  totalOctets: number
  /** Un fichier plus grand n'est pas décompressé. */
  fichierOctets: number
}

/**
 * Les fichiers d'une archive ZIP de GitHub (un seul dossier racine). La lecture du format est confiée à yauzl ; ce qui reste ici
 * est la politique de l'application, qui refuse ce qui est inhabituel au lieu de le deviner : archive chiffrée, méthode inconnue,
 * chemin absolu ou remontant, taille annoncée fausse, somme de contrôle fausse.
 */
export async function lireZip(archive: Buffer, limites: LimitesZip): Promise<FichierZip[]> {
  let zip: yauzl.ZipFile
  try {
    // Les noms sont décodés ici (fileNameRaw) : yauzl remplacerait les antislashs, et un antislash doit être refusé
    zip = await yauzl.fromBufferPromise(archive, { lazyEntries: true, decodeStrings: false })
  } catch {
    throw new ZipError('Archive illisible : ce n’est pas une archive ZIP valide.')
  }
  try {
    if (zip.entryCount > limites.entrees) throw new ZipError('Archive refusée : trop de fichiers.')
    const entrees = await listerEntrees(zip, limites)

    const noms = entrees.map((e) => e.fileNameRaw.toString('utf8'))
    for (const nom of noms) {
      const segments = nom.replace(/\/$/, '').split('/')
      if (nom.includes('\\') || nom.includes('\0') || nom.startsWith('/') || /^[A-Za-z]:/.test(nom) || segments.some((x) => x === '' || x === '.' || x === '..')) {
        throw new ZipError('Archive refusée : un chemin sort de son dossier.')
      }
    }
    if (new Set(noms.map((n) => n.split('/')[0])).size !== 1) throw new ZipError('Archive inattendue : elle devrait avoir un seul dossier racine.')

    const sortie: FichierZip[] = []
    for (const [i, e] of entrees.entries()) {
      const complet = noms[i]!
      const nom = complet.slice(complet.indexOf('/') + 1)
      if (complet.endsWith('/') || nom === '') continue
      const lien = e.versionMadeBy >> 8 === 3 && ((e.externalFileAttributes >>> 16) & 0xf000) === 0xa000
      if (e.uncompressedSize > limites.fichierOctets) {
        sortie.push({ nom, octets: null, taille: e.uncompressedSize, lien })
        continue
      }
      if (e.compressionMethod !== 0 && e.compressionMethod !== 8) throw new ZipError('Archive refusée : méthode de compression inconnue.')
      let octets: Buffer
      try {
        // yauzl vérifie que le flux a exactement la taille annoncée ; il ne vérifie pas la somme de contrôle (ci-dessous)
        const morceaux: Buffer[] = []
        for await (const m of await zip.openReadStreamPromise(e)) morceaux.push(m as Buffer)
        octets = Buffer.concat(morceaux)
      } catch {
        throw new ZipError('Archive illisible : un fichier ne se décompresse pas à la taille annoncée.')
      }
      if (crc32(octets) !== e.crc32) throw new ZipError('Archive illisible : un fichier ne correspond pas à sa somme de contrôle.')
      sortie.push({ nom, octets, taille: e.uncompressedSize, lien })
    }
    return sortie
  } finally {
    zip.close()
  }
}

/** Le répertoire central, entrée par entrée, avec les refus qui ne demandent pas de décompresser (chiffrement, volume annoncé). */
function listerEntrees(zip: yauzl.ZipFile, limites: LimitesZip): Promise<yauzl.Entry[]> {
  return new Promise((ok, ko) => {
    const liste: yauzl.Entry[] = []
    let total = 0
    zip.on('error', () => ko(new ZipError('Archive illisible : répertoire central abîmé.')))
    zip.on('end', () => ok(liste))
    zip.on('entry', (e: yauzl.Entry) => {
      total += e.uncompressedSize
      if (e.isEncrypted()) return ko(new ZipError('Archive chiffrée : refusée.'))
      if (total > limites.totalOctets) return ko(new ZipError('Archive refusée : son contenu serait trop volumineux.'))
      liste.push(e)
      zip.readEntry()
    })
    zip.readEntry()
  })
}
