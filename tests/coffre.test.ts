// Le coffre des clés d'API : chiffré par le système, et jamais écrasé quand son fichier n'est pas lisible.
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CoffreCles, type Chiffrement } from '../src/main/ai/coffre'

// Un « chiffrement » de test : inverse l'ordre des octets, assez pour qu'une clé ne soit pas lisible telle quelle
const chiffrement: Chiffrement = {
  disponible: async () => true,
  chiffrer: async (t) => Buffer.from([...Buffer.from(t, 'utf8')].reverse()),
  dechiffrer: async (o) => Buffer.from([...o].reverse()).toString('utf8')
}

let dossier: string
let fichier: string
let coffre: CoffreCles

beforeEach(async () => {
  dossier = await mkdtemp(join(tmpdir(), 'sm-coffre-'))
  fichier = join(dossier, 'secrets.bin')
  coffre = new CoffreCles(fichier, chiffrement)
})
afterEach(() => rm(dossier, { recursive: true, force: true }))

describe('coffre des clés', () => {
  it('enregistre, relit et supprime une clé, sans jamais l’écrire en clair', async () => {
    await coffre.enregistrer('mistral', 'cle-de-test-123')
    expect(await coffre.lireCle('mistral')).toBe('cle-de-test-123')
    expect(await readFile(fichier, 'utf8')).not.toContain('cle-de-test-123')
    await coffre.supprimer('mistral')
    expect(await coffre.a('mistral')).toBe(false)
  })

  it('un fichier d’une version plus récente est mis de côté avant d’en écrire un nouveau : aucune clé perdue', async () => {
    const futur = JSON.stringify({ version: 2, cles: { openai: 'AAAA', groq: 'BBBB' } })
    await writeFile(fichier, futur)
    expect(await coffre.a('openai')).toBe(false) // illisible pour cette version : traité comme absent

    await coffre.enregistrer('mistral', 'cle-de-test-123')
    const gardes = (await readdir(dossier)).filter((n) => n.startsWith('secrets.bin.illisible-'))
    expect(gardes).toHaveLength(1)
    expect(await readFile(join(dossier, gardes[0]!), 'utf8')).toBe(futur)
    expect(await coffre.lireCle('mistral')).toBe('cle-de-test-123')
  })

  it('un fichier abîmé n’est jamais écrasé par une simple lecture ni par une suppression', async () => {
    await writeFile(fichier, '{pas du json')
    expect(await coffre.a('openai')).toBe(false)
    await coffre.supprimer('openai')
    expect(await readFile(fichier, 'utf8')).toBe('{pas du json')
  })

  it('refuse une clé vide, une clé avec des caractères de contrôle et un identifiant invalide', async () => {
    await expect(coffre.enregistrer('mistral', '   ')).rejects.toThrow(/pas valide/)
    await expect(coffre.enregistrer('mistral', 'a\nb')).rejects.toThrow(/pas valide/)
    await expect(coffre.enregistrer('../x', 'abc')).rejects.toThrow(/Identifiant/)
  })
})
