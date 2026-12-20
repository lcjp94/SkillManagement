// Équipes : le catalogue est vérifiable (versions, licences, liens) et l'écran ne dit « présent » que d'après le disque.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { join } from 'node:path'
import type { Lancer } from '../src/main/fs/processus'
import { appeler } from '../src/main/services/registre'
import { DICTIONNAIRE_EN } from '../src/shared/dictionnaire-en'
import { CatalogueEquipesSchema, getEquipes } from '../src/shared/schemas/equipes'
import { EQUIPES } from '../src/shared/schemas/equipes-types'
import equipesBrutes from '../src/shared/data/equipes.json'
import { ecrireFichier, instantane } from './helpers/disque'
import { creerBancServices, type BancServices } from './helpers/services'

const catalogue = getEquipes()
const OFFENSIVES = ['attack', 'recon', 'reverse']

describe('le catalogue des équipes', () => {
  it('compte cinq équipes de six éléments, sans doublon', () => {
    expect(catalogue.equipes.map((e) => e.id)).toEqual([...EQUIPES])
    for (const e of EQUIPES) expect(catalogue.membres.filter((m) => m.equipe === e), e).toHaveLength(6)
    expect(new Set(catalogue.membres.map((m) => m.id)).size).toBe(30)
  })

  it('lie chaque élément à un commit précis, un dépôt GitHub en https, une licence et une date de vérification', () => {
    expect(catalogue.verifieLe).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    for (const m of catalogue.membres) {
      expect(m.commit, m.id).toMatch(/^[0-9a-f]{40}$/)
      expect(new URL(m.depot).protocol, m.id).toBe('https:')
      expect(new URL(m.depot).hostname, m.id).toBe('github.com')
      expect(m.licence.length, m.id).toBeGreaterThan(0)
    }
  })

  it('épingle la version exacte de tout ce qui s’installerait par npm ou uv (jamais « la dernière »)', () => {
    const paquets = catalogue.membres.filter((m) => m.voie === 'npm' || m.voie === 'uv')
    expect(paquets.length).toBeGreaterThan(5)
    for (const m of paquets) {
      expect(m.paquet, m.id).toBeTruthy()
      expect(m.version, m.id).toMatch(/^\d+\.\d+\.\d+$/)
    }
  })

  it('refuse un paquet sans version exacte, un commit qui est une branche et un dépôt qui n’est pas en https', () => {
    const avec = (changement: (m: Record<string, unknown>) => void) => {
      const copie = structuredClone(equipesBrutes) as { membres: Record<string, unknown>[] }
      changement(copie.membres.find((m) => m.voie === 'uv')!)
      return CatalogueEquipesSchema.safeParse(copie).success
    }
    expect(avec(() => undefined)).toBe(true)
    expect(avec((m) => delete m.version)).toBe(false)
    expect(avec((m) => (m.version = 'latest'))).toBe(false)
    expect(avec((m) => (m.commit = 'main'))).toBe(false)
    expect(avec((m) => (m.depot = 'http://github.com/x/y'))).toBe(false)
    expect(avec((m) => (m.depot = 'https://exemple.org/x/y'))).toBe(false)
    expect(avec((m) => (m.licence = ''))).toBe(false)
  })

  it('ne demande jamais une clé en clair : seulement le nom de la variable à définir', () => {
    for (const m of catalogue.membres) for (const c of m.cles) expect(c, m.id).toMatch(/^[A-Z][A-Z0-9_]*$/)
    expect(JSON.stringify(equipesBrutes)).not.toMatch(/AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{36}|sk-[A-Za-z0-9]{32,}/)
  })

  it('met un avertissement d’usage sur les équipes offensives, et seulement sur elles', () => {
    for (const e of catalogue.equipes) expect(e.avertissement !== null, e.id).toBe(OFFENSIVES.includes(e.id))
  })

  it('n’affirme pas qu’un élément est retenu quand le choix ou le doute n’est pas levé', () => {
    const attente = catalogue.membres.filter((m) => m.statut === 'a-decider').map((m) => m.id)
    expect(attente.sort()).toEqual(['agent-scan', 'kali-mcp', 'pentest-agent', 'shodan-mcp', 'wiremcp'])
    expect(catalogue.membres.filter((m) => m.statut === 'ecarte').map((m) => m.id).sort()).toEqual(['cve-mcp-server', 'mcp-for-security'])
  })

  it('a son anglais : mission, avertissement, remarque, prérequis et guide écrits en français', () => {
    const francais = /[àâçéèêëîïôûùü]|\b(payant|lancé|machine|dépôt|ou)\b/i
    const textes = [
      ...catalogue.equipes.flatMap((e) => [e.mission, e.avertissement ?? '']),
      ...catalogue.membres.flatMap((m) => [m.remarque, ...m.prerequis.filter((p) => francais.test(p)), ...(m.guide ? [...m.guide.etapes, ...m.guide.avertissements, ...m.guide.logiciels.map((l) => l.nom).filter((n) => francais.test(n))] : [])])
    ].filter(Boolean)
    expect(textes.filter((t) => DICTIONNAIRE_EN[t] === undefined)).toEqual([])
  })
})

describe('equipes.liste, sur un faux poste', () => {
  let banc: BancServices
  const appels: string[][] = []
  const claude: Lancer = async (_f, args) => {
    appels.push(args)
    if (args[0] === '--version') return { code: 0, stdout: '2.9.9 (Claude Code)' }
    return { code: 0, stdout: JSON.stringify([{ id: 'pentest-ai-agents@pentest-ai-agents', version: '3.4.0', scope: 'user', enabled: true, installPath: join(banc.home, 'plugin') }]) }
  }
  beforeEach(async () => {
    appels.length = 0
    banc = await creerBancServices({ lancer: claude })
    await ecrireFichier(banc.home, 'bin/claude.exe', '')
    await ecrireFichier(banc.home, 'bin/promptfoo.exe', '')
    await ecrireFichier(banc.home, 'plugin/skills/a/SKILL.md', 'x')
  })
  afterEach(() => banc.nettoyer())

  const membres = async () => (await appeler(banc.s, 'equipes.liste', undefined)).equipes.flatMap((e) => e.membres)

  it('dit « présent » d’après le disque (extension, programme), « absent » sinon, et « non relevé » quand il ne sait pas', async () => {
    const m = Object.fromEntries((await membres()).map((x) => [x.id, x.etat]))
    expect(m['pentest-ai-agents']).toBe('present')
    expect(m['cybersecurity-skills']).toBe('absent')
    expect(m['promptfoo']).toBe('present')
    expect(m['garak']).toBe('absent')
    // Aucun moyen sûr de le savoir : jamais « présent » ni « absent »
    for (const id of ['hexstrike-ai', 'claude-red', 'virustotal-mcp', 'awesome-mcp-security', 'burp-ai-agent']) expect(m[id], id).toBe('non-releve')
  })

  it('ne touche à rien : aucun fichier modifié, seules deux commandes de lecture demandées à Claude Code', async () => {
    const avant = await instantane(banc.home)
    const liste = await appeler(banc.s, 'equipes.liste', undefined)
    expect(liste.equipes).toHaveLength(5)
    expect(await instantane(banc.home)).toEqual(avant)
    expect(appels).toEqual([['--version'], ['plugin', 'list', '--json']])
  })

  it('transmet tout le catalogue à l’écran, avec les clés à définir mais jamais leur valeur', async () => {
    const tous = await membres()
    expect(tous).toHaveLength(30)
    expect(tous.find((x) => x.id === 'virustotal-mcp')).toMatchObject({ cles: ['VIRUSTOTAL_API_KEY'], version: '1.0.42', paquet: '@burtthecoder/mcp-virustotal', statut: 'retenu' })
  })
})
