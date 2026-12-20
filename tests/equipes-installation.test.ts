// Équipes, étape E5 : poser et retirer en une fois ce que l'application sait poser. Le critère : « retirer l'équipe »
// rend l'état d'avant, et rien de ce qui était là avant n'est retiré. Faux installateurs : aucun vrai logiciel n'est posé.
import { basename } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fauxClaude } from './helpers/claude'
import { ecrireFichier, lireFichier } from './helpers/disque'
import type { Lancer } from '../src/main/fs/processus'
import { getConnexions } from '../src/shared/schemas/connexions'
import { fauxInstallateurs, type OptionsInstallateurs as Options } from './helpers/installateurs'
import { appeler, MARQUE_MESSAGE } from '../src/main/services/registre'
import type { Canal, Entree } from '../src/shared/contrat'
import type { Skill } from '../src/shared/schemas/catalog'
import { getEquipes } from '../src/shared/schemas/equipes'
import { getOutils } from '../src/shared/schemas/outils'
import { creerBancServices, type BancServices } from './helpers/services'

let banc: BancServices
let faux: ReturnType<typeof fauxInstallateurs>
let claude: ReturnType<typeof fauxClaude>
let options: Options

const appel = <C extends Canal>(canal: C, entree?: Entree<C>) => appeler(banc.s, canal, entree)
const message = async (promesse: Promise<unknown>): Promise<string> => (await promesse.then(() => '', (e: Error) => e.message)).replace(MARQUE_MESSAGE, '')
const journal = () => banc.s.changements.get().changements
const actifs = () => journal().filter((c) => c.etat === 'fait' || c.etat === 'en-cours')
const installer = (equipe: Entree<'equipes.installer'>['equipe'], accord = false) => appel('equipes.installer', { equipe, accord })

beforeEach(async () => {
  options = { node: 'v24.1.0' }
  faux = fauxInstallateurs(() => banc, options)
  claude = fauxClaude(() => banc, {})
  const lancer: Lancer = (fichier, args, o) => (basename(fichier) === 'claude.exe' ? claude.lancer(fichier, args, o) : faux.lancer(fichier, args, o))
  delete process.env['VIRUSTOTAL_API_KEY']
  banc = await creerBancServices({ lancer })
  await faux.poser('claude.exe')
  await faux.poser('winget.exe')
  banc.s.poste.registre = { powershell: 'powershell.exe', rubrique: 'Environment' }
})
afterEach(() => banc.nettoyer())

describe('l’aperçu', () => {
  it('dit pour chaque élément ce qui se pose, ce qui se choisit et ce qui n’est pas posé ici, et ce qu’il faut poser avant', async () => {
    const v = await appel('equipes.apercu', { equipe: 'guard' })
    const par = Object.fromEntries(v.etapes.map((e) => [e.membre, e]))
    expect(v.aPoser).toBe(4)
    expect(v.avant).toEqual(['uv', 'Node.js 22.22 ou plus récent'])
    expect(par['garak']).toMatchObject({ action: 'outil', etat: 'a-poser', detail: 'garak 0.18.0', manque: 'uv' })
    expect(par['promptfoo']).toMatchObject({ action: 'outil', etat: 'a-poser', manque: 'Node.js 22.22 ou plus récent' })
    expect(par['agent-scan']).toMatchObject({ action: 'a-decider', etat: 'pas-ici' })
    expect(par['awesome-mcp-security']).toMatchObject({ action: 'lien', etat: 'pas-ici' })
    // L'aperçu n'écrit rien et ne lance aucune installation
    expect(faux.faits('uv tool install')).toEqual([])
    expect(faux.faits('winget install')).toEqual([])
    expect(journal()).toEqual([])
  })

  it('range les éléments non posables par nature : extension, connexion, guidé, skills à choisir', async () => {
    const att = await appel('equipes.apercu', { equipe: 'attack' })
    expect(att.aPoser).toBe(0)
    expect(att.etapes.find((e) => e.membre === 'claude-red')).toMatchObject({ action: 'skills', etat: 'a-poser', importes: 0 })
    expect(att.etapes.find((e) => e.membre === 'pentest-ai-agents')).toMatchObject({ action: 'plugin', etat: 'pas-ici' })
    expect(att.etapes.find((e) => e.membre === 'burp-ai-agent')).toMatchObject({ action: 'guide' })
    expect(att.etapes.some((e) => e.membre === 'kali-mcp' && e.action === 'a-decider')).toBe(true)
    const rec = await appel('equipes.apercu', { equipe: 'recon' })
    expect(rec.etapes.find((e) => e.membre === 'virustotal-mcp')).toMatchObject({ action: 'connexion', etat: 'a-poser', cles: [{ nom: 'VIRUSTOTAL_API_KEY', definie: false }] })
    // Un élément écarté n'est pas proposé
    expect(rec.etapes.some((e) => e.membre === 'mcp-for-security')).toBe(false)
  })
})

describe('installer l’équipe', () => {
  it('pose d’abord uv et Node.js, puis chaque outil, tout est noté pour l’équipe, et « retirer l’équipe » rend l’état d’avant', async () => {
    const r = await installer('guard')
    expect(r.resultats.map((x) => [x.nom, x.issue])).toEqual([
      ['uv', 'pose'],
      ['Node.js', 'pose'],
      ['SkillSpector', 'pose'],
      ['garak', 'pose'],
      ['MCP Scanner', 'pose'],
      ['Promptfoo', 'pose']
    ])
    // uv et Node.js sont posés avant ce qui en dépend
    const installs = faux.appels.filter((a) => /^(winget|uv tool|npm) install/.test(a))
    expect(installs.slice(0, 2)).toEqual(['winget install astral-sh.uv', 'winget install OpenJS.NodeJS.LTS'])
    expect(actifs().map((c) => [c.nom, c.equipe])).toEqual([['uv', 'guard'], ['node', 'guard'], ['skillspector', 'guard'], ['garak', 'guard'], ['mcp-scanner', 'guard'], ['promptfoo', 'guard']])
    expect([...faux.uv.keys()].sort()).toEqual(['cisco-ai-mcp-scanner', 'garak', 'skillspector'])
    expect((await appel('equipes.apercu', { equipe: 'guard' })).etapes.filter((e) => e.action === 'outil').map((e) => e.etat)).toEqual(['pose', 'pose', 'pose', 'pose'])

    // Rien de plus à poser : la deuxième demande le dit, sans rien lancer (reprise sans doublon)
    const avant = faux.appels.length
    expect(await message(installer('guard'))).toMatch(/Rien à poser/)
    expect(faux.appels.slice(avant).filter((a) => /install/.test(a))).toEqual([])

    expect(await appel('equipes.retirer', { equipe: 'guard' })).toEqual({ defaits: 6, laisses: [] })
    expect(faux.uv.size).toBe(0)
    expect(faux.npm.size).toBe(0)
    expect(faux.winget.size).toBe(0)
    expect(actifs()).toEqual([])
    // Du plus récent au plus ancien : les outils avant uv et Node.js
    const retraits = faux.appels.filter((a) => /^(winget|uv tool|npm) (un|re)install|uninstall/.test(a)).filter((a) => /uninstall/.test(a))
    expect(retraits.at(-2)).toBe('winget uninstall OpenJS.NodeJS.LTS')
    expect(retraits.at(-1)).toBe('winget uninstall astral-sh.uv')
  })

  it('un outil déjà là n’est ni réinstallé ni jamais retiré', async () => {
    await faux.poser('uv.exe')
    faux.uv.set('garak', '0.17.0')
    await faux.poser('uvtools/garak.exe')
    const v = await appel('equipes.apercu', { equipe: 'guard' })
    expect(v.etapes.find((e) => e.membre === 'garak')).toMatchObject({ etat: 'deja-la' })
    expect(v.aPoser).toBe(3)
    await installer('guard')
    expect(faux.faits('uv tool install').some((a) => a.includes('garak'))).toBe(false)
    const bilan = await appel('equipes.retirer', { equipe: 'guard' })
    expect(bilan.laisses).toEqual([])
    expect(faux.uv.get('garak')).toBe('0.17.0')
    expect(faux.uv.size).toBe(1)
  })

  it('refuse sans accord pour une équipe qui a une mise en garde, avant toute autre chose', async () => {
    for (const equipe of ['attack', 'recon', 'reverse'] as const) expect(await message(installer(equipe))).toMatch(/mise en garde/)
    // Avec l'accord, rien n'est posable en un clic dans ces équipes aujourd'hui : le dire plutôt que de feindre
    expect(await message(installer('attack', true))).toMatch(/Rien à poser/)
    expect(faux.appels.filter((a) => /install/.test(a))).toEqual([])
    // Une équipe sans mise en garde n'en demande pas
    expect(getEquipes().equipes.filter((e) => !e.avertissement).map((e) => e.id)).toEqual(['code', 'guard'])
  })

  it('si uv ne peut pas être posé, ce qui en dépend n’est pas tenté et rien n’est noté', async () => {
    options.echec = 'rien'
    const r = await installer('guard')
    expect(r.resultats.filter((x) => x.issue === 'echec').map((x) => x.nom)).toEqual(['uv', 'Node.js'])
    expect(r.resultats.filter((x) => x.issue === 'saute').map((x) => x.nom)).toEqual(['SkillSpector', 'garak', 'MCP Scanner', 'Promptfoo'])
    expect(r.resultats.filter((x) => x.issue === 'saute')[0]!.message).toMatch(/demande uv, qui n’a pas pu être posé/)
    expect(faux.faits('uv tool install')).toEqual([])
    expect(journal()).toEqual([])
  })

  it('un échec isolé n’arrête pas les autres', async () => {
    await faux.poser('uv.exe')
    await faux.poserNode()
    const lancer = faux.lancer
    banc.s.lancer = async (f, a, o) => (a.includes('garak==0.18.0') ? { code: 1, stdout: '' } : lancer(f, a, o))
    const r = await installer('guard')
    expect(r.resultats.map((x) => [x.nom, x.issue])).toEqual([['SkillSpector', 'pose'], ['garak', 'echec'], ['MCP Scanner', 'pose'], ['Promptfoo', 'pose']])
    expect(actifs().map((c) => c.nom)).toEqual(['skillspector', 'mcp-scanner', 'promptfoo'])
  })
})

describe('retirer l’équipe', () => {
  it('ne retire pas uv tant qu’une autre équipe en a besoin, puis le retire avec la dernière', async () => {
    await installer('guard')
    await installer('code')
    // Code a trouvé uv déjà là : il est noté pour Guard
    expect(actifs().find((c) => c.nom === 'uv')!.equipe).toBe('guard')
    const g = await appel('equipes.retirer', { equipe: 'guard' })
    expect(g.laisses).toMatchObject([{ nom: 'uv', raison: expect.stringMatching(/Encore utilisé par .*Code/) }])
    expect(faux.winget.has('astral-sh.uv')).toBe(true)
    expect([...faux.uv.keys()]).toEqual(['semgrep'])
    // L'entrée a changé d'équipe : elle part avec la dernière qui en dépend
    expect(actifs().map((c) => [c.nom, c.equipe])).toContainEqual(['uv', 'code'])
    await appel('equipes.retirer', { equipe: 'code' })
    expect(faux.winget.has('astral-sh.uv')).toBe(false)
    expect(faux.uv.size).toBe(0)
    expect(actifs()).toEqual([])
  })

  it('ne touche pas à ce que l’équipe n’a pas posé, ni à un outil posé à la main', async () => {
    await faux.poser('uv.exe')
    await appel('outils.ajouter', { id: 'garak', accord: true })
    await installer('guard')
    await appel('equipes.retirer', { equipe: 'guard' })
    expect(actifs().map((c) => [c.nom, c.equipe])).toEqual([['garak', undefined]])
    expect(faux.uv.has('garak')).toBe(true)
  })

  it('retire les skills importés pour l’équipe, sauf ceux qu’un projet utilise', async () => {
    const skill = (slug: string, equipe?: 'attack'): Skill => ({
      slug, name: slug, category: 'securite', description: 'x', environments: [], tokenEstimate: 10, tags: [], personas: [], levels: [], content: 'x', source: 'importe',
      sourceRepo: 'SnailSploit/Claude-Red', sourcePath: `${slug}/SKILL.md`, ...(equipe ? { equipe } : {})
    })
    await banc.s.etat.update((e) => ({ ...e, userSkills: [...e.userSkills, skill('reco-web', 'attack'), skill('reco-api', 'attack'), skill('mien')] }))
    expect((await appel('equipes.apercu', { equipe: 'attack' })).retirables).toBe(2)
    await appel('projets.creer', { nom: 'Essai', slugs: ['reco-api'], brouillon: { besoins: [], assistants: ['claude-code'] } })
    const bilan = await appel('equipes.retirer', { equipe: 'attack' })
    expect(bilan.defaits).toBe(1)
    expect(bilan.laisses).toMatchObject([{ nom: 'reco-api', raison: expect.stringMatching(/sélectionné dans/) }])
    expect(banc.s.etat.get().userSkills.map((k) => k.slug).sort()).toEqual(['mien', 'reco-api'])
  })
})

const creerProjet = async (): Promise<string> => (await appel('projets.creer', { nom: 'Essai', slugs: [], brouillon: { besoins: [], assistants: ['claude-code'] }, dossiers: { 'claude-code': banc.projet } })).id
const registre = async (): Promise<Record<string, any>> => JSON.parse(await lireFichier(banc.home, '.claude.json').catch(() => '{}')) // eslint-disable-line @typescript-eslint/no-explicit-any

describe('les connexions d’une équipe', () => {
  it('Recon : la connexion exige la variable de clé, ne la lit jamais, et ne passe que « ${NOM} » à Claude Code', async () => {
    await faux.poserNode()
    await faux.poser('npx.cmd')
    const projetId = await creerProjet()
    // Sans projet choisi : rien n'est branché, et rien n'est posé pour une connexion qui ne le sera pas
    const sans = await installer('recon', true)
    expect(sans.resultats).toMatchObject([{ nom: 'VirusTotal MCP', issue: 'saute', message: expect.stringMatching(/Choisissez d’abord un projet/) }])
    expect(faux.faits('winget install')).toEqual([])
    // Clé non définie : refusé avec la marche à suivre
    const sansCle = await appel('equipes.installer', { equipe: 'recon', accord: true, projetId })
    expect(sansCle.resultats).toMatchObject([{ issue: 'echec', message: expect.stringMatching(/La variable VIRUSTOTAL_API_KEY n’est pas définie.*jamais lue/) }])
    expect(await registre()).toEqual({})
    // Définie dans les réglages de Windows : la connexion est branchée pour vous seul dans le dossier du projet
    faux.variables.add('VIRUSTOTAL_API_KEY')
    expect((await appel('equipes.apercu', { equipe: 'recon', projetId })).etapes.find((x) => x.action === 'connexion')?.cles).toEqual([{ nom: 'VIRUSTOTAL_API_KEY', definie: true }])
    const r = await appel('equipes.installer', { equipe: 'recon', accord: true, projetId })
    expect(r.resultats).toEqual([{ nom: 'VirusTotal MCP', issue: 'pose', message: expect.stringMatching(/lira votre clé au prochain lancement/) }])
    // Pas de démarrage du serveur : la clé n'est pas transmise aux programmes lancés par l'application
    expect(claude.faits('get')).toHaveLength(0)
    const serveur = Object.values((await registre())['projects'] as Record<string, any>)[0].mcpServers['virustotal'] // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(serveur).toMatchObject({ type: 'stdio', command: 'npx', args: ['-y', '@burtthecoder/mcp-virustotal@1.0.42'], env: { VIRUSTOTAL_API_KEY: '${VIRUSTOTAL_API_KEY}' } })
    expect(actifs().map((c) => [c.nature, c.nom, c.equipe, c.portee])).toEqual([['connexion', 'virustotal', 'recon', 'ici']])
    expect((await appel('equipes.apercu', { equipe: 'recon', projetId })).etapes.find((x) => x.action === 'connexion')).toMatchObject({ etat: 'pose' })
    // Le journal ne contient ni la configuration ni une valeur de clé
    expect(await lireFichier(banc.donnees, 'changements.json')).not.toContain('mcp-virustotal')

    expect(await appel('equipes.retirer', { equipe: 'recon' })).toEqual({ defaits: 1, laisses: [] })
    expect(JSON.stringify(await registre())).not.toContain('virustotal')
    expect(actifs()).toEqual([])
  })

  it('Code : uv, le programme Semgrep puis la connexion lancée par uvx à la version exacte ; tout part, uv en dernier', async () => {
    const projetId = await creerProjet()
    const r = await appel('equipes.installer', { equipe: 'code', accord: false, projetId })
    expect(r.resultats.map((x) => [x.nom, x.issue])).toEqual([['uv', 'pose'], ['Semgrep', 'pose'], ['Semgrep MCP', 'pose']])
    const serveur = Object.values((await registre())['projects'] as Record<string, any>)[0].mcpServers['semgrep-mcp'] // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(serveur).toEqual({ type: 'stdio', command: 'uvx', args: ['--from', 'semgrep==1.190.0', 'semgrep', 'mcp'] })
    expect(actifs().map((c) => [c.nature, c.nom])).toEqual([['outil', 'uv'], ['outil', 'semgrep'], ['connexion', 'semgrep-mcp']])
    expect(claude.faits('get')).toHaveLength(1)

    expect(await appel('equipes.retirer', { equipe: 'code' })).toEqual({ defaits: 3, laisses: [] })
    expect(JSON.stringify(await registre())).not.toContain('semgrep')
    expect(faux.winget.size).toBe(0)
    expect(faux.uv.size).toBe(0)
    expect(actifs()).toEqual([])
  })

  it('une connexion déjà branchée n’est ni doublée ni retirée', async () => {
    await faux.poser('uv.exe')
    await faux.poser('uvx.exe')
    const projetId = await creerProjet()
    await ecrireFichier(banc.home, '.claude.json', JSON.stringify({ projects: { [banc.projet.replaceAll('\\', '/')]: { mcpServers: { 'semgrep-mcp': { type: 'stdio', command: 'mon-semgrep', args: [] } } } } }))
    const v = await appel('equipes.apercu', { equipe: 'code', projetId })
    expect(v.etapes.find((x) => x.action === 'connexion')).toMatchObject({ etat: 'deja-la' })
    await appel('equipes.installer', { equipe: 'code', accord: false, projetId })
    expect(claude.faits('add-json')).toHaveLength(0)
    await appel('equipes.retirer', { equipe: 'code' })
    expect(JSON.stringify(await registre())).toContain('mon-semgrep')
  })

  it('les fiches d’équipe ne sont pas dans la liste générale des connexions', async () => {
    const noms = (await appel('connexions.proposees', { dossier: 'aucun' })).entrees.map((x) => x.id)
    expect(noms).toContain('notion')
    expect(noms).not.toContain('virustotal')
    expect(noms).not.toContain('semgrep-mcp')
  })

  it('chaque connexion d’un membre existe, à la même version, pour la même équipe et avec les mêmes clés', () => {
    for (const m of getEquipes().membres.filter((x) => x.connexion !== undefined)) {
      const fiche = getConnexions().entrees.find((f) => f.id === m.connexion)
      expect(fiche, m.id).toBeDefined()
      expect(fiche!.equipe, m.id).toBe(m.equipe)
      expect(fiche!.type !== 'en-ligne' && `${fiche!.paquet} ${fiche!.version}`, m.id).toBe(`${m.paquet} ${m.version}`)
      expect(fiche!.cles, m.id).toEqual(m.cles)
    }
  })
})

describe('le catalogue', () => {
  it('chaque outil retenu a sa fiche, et aucun élément n’est partagé entre deux équipes', () => {
    const outils = getOutils().entrees
    const membres = getEquipes().membres
    for (const m of membres.filter((x) => x.nature === 'outil' && x.statut === 'retenu')) expect(outils.some((o) => o.type !== 'winget' && o.paquet === m.paquet), m.id).toBe(true)
    const paquets = membres.flatMap((m) => (m.paquet ? [m.paquet] : []))
    expect(new Set(paquets).size).toBe(paquets.length)
  })
})
