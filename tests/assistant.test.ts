// Assistant guidé : ce qu'il propose et écarte, la mise en place, puis « Tout retirer » sans toucher au reste.
import { existsSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { choisirEquipement, premiereDemande, type DemandeEquipement } from '../src/main/core/assistant'
import type { Lancer } from '../src/main/fs/processus'
import { appeler, MARQUE_MESSAGE } from '../src/main/services/registre'
import type { Canal, Entree } from '../src/shared/contrat'
import { getCatalogue } from '../src/shared/data'
import { getAssistant } from '../src/shared/schemas/assistant'
import { getConnexions } from '../src/shared/schemas/connexions'
import { getOutils } from '../src/shared/schemas/outils'
import { fauxClaude } from './helpers/claude'
import { ecrireFichier, lireFichier } from './helpers/disque'
import { fauxInstallateurs } from './helpers/installateurs'
import { creerBancServices, type BancServices } from './helpers/services'

const catalogues = { assistant: getAssistant(), outils: getOutils(), connexions: getConnexions() }
const choisir = (d: Partial<DemandeEquipement>) =>
  choisirEquipement({ besoins: [], services: [], niveau: 'debutant', depot: false, claudeCode: true, outilsPresents: new Set(), connexionsPresentes: new Set(), ...d }, catalogues)
const ids = (liste: { genre: string; id: string }[]): string[] => liste.map((e) => `${e.genre}:${e.id}`)

describe('la proposition', () => {
  it('« juriste + référencement + réseaux sociaux » : rien à installer en plus des skills, sauf ce qu’on dit utiliser', () => {
    expect(choisir({ besoins: ['seo', 'reseaux-sociaux'] })).toEqual({ elements: [], ecartes: [] })
    expect(ids(choisir({ besoins: ['seo', 'reseaux-sociaux'], services: ['notion'] }).elements)).toEqual(['connexion:notion'])
  })

  it('préfère l’outil à la connexion, et pose Node.js d’abord quand il manque', () => {
    const r = choisir({ services: ['vercel'] })
    expect(ids(r.elements)).toEqual(['outil:node', 'outil:vercel'])
    expect(r.elements[0]!.prerequis).toBe(true)
    expect(r.ecartes).toMatchObject([{ genre: 'connexion', id: 'vercel', raison: expect.stringMatching(/suffit/) }])
    expect(ids(choisir({ services: ['vercel'], outilsPresents: new Set(['node']) }).elements)).toEqual(['outil:vercel'])
  })

  it('écarte, avec la raison, ce qui est déjà là, ce qui dépasse le niveau et ce qui ne peut pas être ajouté', () => {
    expect(choisir({ besoins: ['qualite-code'], outilsPresents: new Set(['git']) }).ecartes).toMatchObject([{ id: 'git', raison: expect.stringMatching(/Déjà/) }])
    const beaucoup = choisir({ services: ['notion', 'linear', 'atlassian'] })
    expect(ids(beaucoup.elements)).toEqual(['connexion:notion', 'connexion:linear'])
    expect(beaucoup.ecartes).toMatchObject([{ id: 'atlassian', raison: expect.stringMatching(/niveau/) }])
    expect(choisir({ services: ['notion'], claudeCode: false }).ecartes).toMatchObject([{ id: 'notion', raison: expect.stringMatching(/Claude Code/) }])
  })

  it('propose Git pour un dossier qui a un historique, une seule fois', () => {
    expect(ids(choisir({ depot: true }).elements)).toEqual(['outil:git'])
    expect(ids(choisir({ besoins: ['qualite-code', 'securite-code'], depot: true }).elements)).toEqual(['outil:git', 'connexion:context7'])
  })

  it('les liens entre besoins, services et listes vérifiées sont tous valides', () => {
    const besoins = new Set(getCatalogue().profiles.besoins.map((b) => b.id))
    const outils = new Set(getOutils().entrees.map((o) => o.id))
    const connexions = new Set(getConnexions().entrees.map((c) => c.id))
    const { services, besoins: liens } = getAssistant()
    for (const l of liens) expect(besoins.has(l.besoin), l.besoin).toBe(true)
    for (const x of [...liens, ...services]) {
      if (x.outil) expect(outils.has(x.outil), x.outil).toBe(true)
      if (x.connexion) expect(connexions.has(x.connexion), x.connexion).toBe(true)
    }
    for (const l of liens) expect(l.pourquoi).not.toMatch(/\b(MCP|API|token|JSON|CLI|hook)\b/i)
  })

  it('la première demande reprend l’objectif et demande un accord avant d’agir', () => {
    const texte = premiereDemande({ besoins: ['Référencement (SEO)'], description: 'Publier chaque semaine', metier: 'Juridique / droit', niveau: 'debutant', reussite: 'Deux articles par mois.' })
    expect(texte).toContain('Mon objectif : Référencement (SEO).\nPublier chaque semaine.\nMon métier : Juridique / droit.')
    expect(texte).toContain('Ce sera réussi quand : Deux articles par mois.\n')
    expect(texte).toMatch(/proposez-moi un plan court et attendez mon accord/)
    expect(texte).toMatch(/avant toute action payante/)
  })
})

// --- De la proposition au retrait, par les canaux de l'application ----------------------------------------------

let banc: BancServices
let installateurs: ReturnType<typeof fauxInstallateurs>
let claude: ReturnType<typeof fauxClaude>

const appel = <C extends Canal>(canal: C, entree?: Entree<C>) => appeler(banc.s, canal, entree)
const message = async (promesse: Promise<unknown>): Promise<string> => (await promesse.then(() => '', (e: Error) => e.message)).replace(MARQUE_MESSAGE, '')
const present = (nom: string): boolean => existsSync(join(banc.home, 'bin', nom))
const skillSurLeDisque = (slug: string): boolean => existsSync(join(banc.projet, '.claude', 'skills', slug, 'SKILL.md'))
const connexionsDe = async (): Promise<string[]> => (await appel('inventaire.lire', { dossier: 'aucun' })).connexions.map((c) => c.nom)

const brouillon = { besoins: ['juridique'], assistants: ['claude-code' as const], metier: 'juriste', aisance: 'debutant' as const, services: ['notion'] }

async function creerProjet(nom: string, slugs: string[], miseEnPlace = { services: ['notion'], outils: ['pandoc'], connexions: ['notion'] }) {
  const { id } = await appel('projets.creer', { nom, brouillon, slugs, dossiers: { 'claude-code': banc.projet }, miseEnPlace })
  return id
}

async function mettreEnPlace(projetId: string) {
  await appel('deploiement.appliquer', { projetId, assistant: 'claude-code' })
  const etat = await appel('assistant.etat', { projetId })
  for (const e of etat.elements.filter((x) => !x.present)) {
    if (e.genre === 'outil') await appel('outils.ajouter', { id: e.id, accord: true, projetId })
    else await appel('connexions.ajouter', { dossier: 'aucun', portee: 'partout', projetId, choix: { id: e.id } })
  }
}

describe('de la proposition au retrait', () => {
  let skills: string[]

  beforeEach(async () => {
    installateurs = fauxInstallateurs(() => banc, {})
    claude = fauxClaude(() => banc, {})
    const lancer: Lancer = (f, a, o) => (basename(f) === 'claude.exe' ? claude : installateurs).lancer(f, a, o)
    banc = await creerBancServices({ lancer })
    await installateurs.poser('winget.exe')
    await installateurs.poser('claude.exe')
    skills = (await appel('projets.proposition', brouillon)).conseil.items.map((i) => i.skill.slug).slice(0, 2)
  })
  afterEach(() => banc.nettoyer())

  it('propose, installe, dit l’état relu sur place, puis retire tout ce qu’elle a posé et rien d’autre', async () => {
    const proposition = await appel('projets.proposition', brouillon)
    expect(proposition.equipement!.elements.map((e) => e.id)).toEqual(['notion', 'pandoc'])

    await ecrireFichier(banc.home, '.claude.json', '{\n  "mcpServers": {\n    "deja": { "type": "http", "url": "https://ailleurs.example/mcp" }\n  }\n}\n')
    await ecrireFichier(banc.projet, '.claude/skills/a-moi/SKILL.md', 'le mien')
    const projetId = await creerProjet('Cabinet', skills)
    expect((await appel('assistant.etat', { projetId })).elements.map((e) => [e.id, e.present])).toEqual([['pandoc', false], ['notion', false]])

    await mettreEnPlace(projetId)
    const etat = await appel('assistant.etat', { projetId })
    expect(etat.elements.map((e) => [e.id, e.present, e.parNous])).toEqual([['pandoc', true, true], ['notion', true, true]])
    expect(skills.every(skillSurLeDisque)).toBe(true)

    const bilan = await appel('assistant.retirer', { projetId })
    expect(bilan.conserves).toEqual([])
    expect(bilan.retires).toHaveLength(skills.length + 2)
    expect(bilan.aFaire).toEqual([expect.stringMatching(/^Notion/)])
    expect(skills.some(skillSurLeDisque)).toBe(false)
    expect(present('pandoc.exe')).toBe(false)
    expect(await connexionsDe()).toEqual(['deja'])
    expect(await lireFichier(banc.projet, '.claude/skills/a-moi/SKILL.md')).toBe('le mien')
  })

  it('garde ce qu’un autre projet utilise, et le retire avec ce dernier', async () => {
    const premier = await creerProjet('Premier', skills)
    await mettreEnPlace(premier)
    const second = await creerProjet('Second', skills.slice(0, 1))

    const bilan = await appel('assistant.retirer', { projetId: premier })
    expect(bilan.conserves.map((c) => c.raison)).toEqual(Array(3).fill('Utilisé aussi par le projet « Second ».'))
    expect(skills.map(skillSurLeDisque)).toEqual([true, false])
    expect(present('pandoc.exe')).toBe(true)
    expect(await connexionsDe()).toEqual(['notion'])

    expect((await appel('assistant.retirer', { projetId: second })).conserves).toEqual([])
    expect(skills.some(skillSurLeDisque)).toBe(false)
    expect(present('pandoc.exe')).toBe(false)
    expect(await connexionsDe()).toEqual([])
  })

  it('un fichier modifié à la main et un outil mis à jour depuis sont conservés et signalés', async () => {
    const projetId = await creerProjet('Cabinet', skills)
    await mettreEnPlace(projetId)
    await ecrireFichier(banc.projet, `.claude/skills/${skills[0]}/SKILL.md`, 'retouché')
    installateurs.winget.set('JohnMacFarlane.Pandoc', '9.9')

    const bilan = await appel('assistant.retirer', { projetId })
    expect(bilan.conserves.map((c) => c.nom)).toEqual([expect.stringContaining(skills[0]!), 'Pandoc'])
    expect(await lireFichier(banc.projet, `.claude/skills/${skills[0]}/SKILL.md`)).toBe('retouché')
    expect(present('pandoc.exe')).toBe(true)
  })

  it('un dossier supprimé depuis l’installation est signalé, et les outils et connexions partent quand même', async () => {
    const projetId = await creerProjet('Cabinet', skills)
    await mettreEnPlace(projetId)
    await appel('arborescence.appliquer', { projetId, racine: banc.projet, gabarit: 'juridique', extras: [], readme: false })
    // Le dossier du projet disparaît : les dossiers créés ne peuvent plus être relus
    await rm(banc.projet, { recursive: true, force: true })

    const bilan = await appel('assistant.retirer', { projetId })
    expect(bilan.conserves.map((c) => c.nom)).toEqual([expect.stringContaining('Dossiers de')])
    expect(bilan.retires).toEqual(expect.arrayContaining(['Outil « Pandoc »', expect.stringContaining('Notion')]))
    expect(present('pandoc.exe')).toBe(false)
    expect(await connexionsDe()).toEqual([])
  })

  it('n’ajoute jamais un élément absent des listes, ni pour un projet inconnu', async () => {
    await mkdir(banc.projet, { recursive: true })
    expect(await message(creerProjet('Cabinet', [], { services: [], outils: ['autre'], connexions: [] }))).toMatch(/pas proposé/)
    expect(await message(appel('outils.ajouter', { id: 'pandoc', accord: true, projetId: 'inconnu' }))).toMatch(/n’existe plus/)
    expect(installateurs.faits('winget install')).toEqual([])
    expect(await message(appel('connexions.ajouter', { dossier: 'aucun', portee: 'partout', projetId: 'inconnu', choix: { id: 'notion' } }))).toMatch(/n’existe plus/)
    expect(claude.faits('add-json')).toEqual([])
  })
})
