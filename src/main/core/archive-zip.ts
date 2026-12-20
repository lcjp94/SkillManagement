// Un fichier ZIP, écrit et lu à la main : aucune bibliothèque de l'application n'en traite, et le besoin est étroit
// (écrire quelques fichiers de texte ; lire l'archive d'un commit GitHub, en refusant tout ce qui sort de l'ordinaire).
// Le format suit la spécification PKWARE : en-têtes locaux, répertoire central, fin de répertoire. Aucun accès disque ici.
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib'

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

const SIG_FIN = 0x06054b50
const SIG_CENTRAL = 0x02014b50
const SIG_LOCAL = 0x04034b50

/**
 * Les fichiers d'une archive ZIP de GitHub (un seul dossier racine). Ce qui est inhabituel est refusé, jamais deviné :
 * archive chiffrée, ZIP64, méthode inconnue, chemin absolu ou remontant, taille annoncée fausse, somme de contrôle fausse.
 */
export function lireZip(archive: Buffer, limites: LimitesZip): FichierZip[] {
  // La fin du répertoire est dans les derniers 64 Ko (GitHub y met le commit en commentaire)
  let fin = -1
  for (let i = archive.length - 22; i >= Math.max(0, archive.length - 22 - 0xffff); i--) {
    if (archive.readUInt32LE(i) === SIG_FIN) {
      fin = i
      break
    }
  }
  if (fin < 0) throw new ZipError('Archive illisible : fin de répertoire introuvable.')
  const nombre = archive.readUInt16LE(fin + 10)
  const decalageCentre = archive.readUInt32LE(fin + 16)
  if (nombre === 0xffff || decalageCentre === 0xffffffff) throw new ZipError('Archive trop grande : le format ZIP64 n’est pas pris en charge.')
  if (nombre > limites.entrees) throw new ZipError('Archive refusée : trop de fichiers.')

  const brutes: { nom: string; methode: number; compresse: number; taille: number; crc: number; local: number; lien: boolean; dossier: boolean }[] = []
  let p = decalageCentre
  let total = 0
  for (let i = 0; i < nombre; i++) {
    if (p + 46 > archive.length || archive.readUInt32LE(p) !== SIG_CENTRAL) throw new ZipError('Archive illisible : répertoire central abîmé.')
    const creePar = archive.readUInt16LE(p + 4) >> 8
    const drapeaux = archive.readUInt16LE(p + 8)
    const longueurNom = archive.readUInt16LE(p + 28)
    const suite = longueurNom + archive.readUInt16LE(p + 30) + archive.readUInt16LE(p + 32)
    if (p + 46 + suite > archive.length) throw new ZipError('Archive illisible : répertoire central abîmé.')
    if (drapeaux & 1) throw new ZipError('Archive chiffrée : refusée.')
    const nom = archive.toString('utf8', p + 46, p + 46 + longueurNom)
    const taille = archive.readUInt32LE(p + 24)
    total += taille
    if (total > limites.totalOctets) throw new ZipError('Archive refusée : son contenu serait trop volumineux.')
    const attributs = archive.readUInt32LE(p + 38)
    brutes.push({
      nom,
      methode: archive.readUInt16LE(p + 10),
      crc: archive.readUInt32LE(p + 16),
      compresse: archive.readUInt32LE(p + 20),
      taille,
      local: archive.readUInt32LE(p + 42),
      lien: creePar === 3 && ((attributs >>> 16) & 0xf000) === 0xa000,
      dossier: nom.endsWith('/')
    })
    p += 46 + suite
  }

  for (const f of brutes) {
    const segments = f.nom.replace(/\/$/, '').split('/')
    if (f.nom.includes('\\') || f.nom.includes('\0') || f.nom.startsWith('/') || /^[A-Za-z]:/.test(f.nom) || segments.some((x) => x === '' || x === '.' || x === '..')) {
      throw new ZipError('Archive refusée : un chemin sort de son dossier.')
    }
  }
  const racines = new Set(brutes.map((f) => f.nom.split('/')[0]))
  if (racines.size !== 1) throw new ZipError('Archive inattendue : elle devrait avoir un seul dossier racine.')

  const sortie: FichierZip[] = []
  for (const f of brutes) {
    if (f.dossier) continue
    const nom = f.nom.slice(f.nom.indexOf('/') + 1)
    if (nom === '') continue
    if (f.taille > limites.fichierOctets) {
      sortie.push({ nom, octets: null, taille: f.taille, lien: f.lien })
      continue
    }
    if (f.local + 30 > archive.length || archive.readUInt32LE(f.local) !== SIG_LOCAL) throw new ZipError('Archive illisible : en-tête de fichier abîmé.')
    const debut = f.local + 30 + archive.readUInt16LE(f.local + 26) + archive.readUInt16LE(f.local + 28)
    if (debut + f.compresse > archive.length) throw new ZipError('Archive illisible : fichier tronqué.')
    const donnees = archive.subarray(debut, debut + f.compresse)
    let octets: Buffer
    if (f.methode === 0) octets = Buffer.from(donnees)
    else if (f.methode === 8) {
      try {
        octets = inflateRawSync(donnees, { maxOutputLength: f.taille + 1 })
      } catch {
        throw new ZipError('Archive illisible : un fichier ne se décompresse pas à la taille annoncée.')
      }
    } else throw new ZipError('Archive refusée : méthode de compression inconnue.')
    if (octets.length !== f.taille || crc32(octets) !== f.crc) throw new ZipError('Archive illisible : un fichier ne correspond pas à sa somme de contrôle.')
    sortie.push({ nom, octets, taille: f.taille, lien: f.lien })
  }
  return sortie
}
