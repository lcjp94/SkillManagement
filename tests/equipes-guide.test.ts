// Équipes, étape E6 : le guide d'un élément à installer soi-même. Rien n'est écrit ni lancé : l'application relève ce qui
// est déjà sur l'ordinateur et explique le reste. Un logiciel introuvable aux emplacements habituels n'est pas dit absent.
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appeler, MARQUE_MESSAGE } from '../src/main/services/registre'
import type { Canal, Entree } from '../src/shared/contrat'
import { getEquipes } from '../src/shared/schemas/equipes'
import { ecrireFichier } from './helpers/disque'
import { creerBancServices, type BancServices } from './helpers/services'

let banc: BancServices
let programmes: string
const appel = <C extends Canal>(canal: C, entree?: Entree<C>) => appeler(banc.s, canal, entree)
const logiciel = async (membre: string, nom: string) => (await appel('equipes.guide', { membre })).logiciels.find((l) => l.nom === nom)

beforeEach(async () => {
  banc = await creerBancServices()
  programmes = join(banc.home, 'Program Files')
  await mkdir(programmes, { recursive: true })
  banc.s.poste.emplacements = { programmes: [programmes], disque: join(banc.home, 'disque') + '\\' }
  delete process.env['MSF_PASSWORD']
})
afterEach(() => banc.nettoyer())

describe('le guide d’un élément à installer soi-même', () => {
  it('relève les logiciels aux emplacements habituels, sans jamais dire « absent » : seulement « non trouvé »', async () => {
    expect(await logiciel('ida-pro-mcp', 'IDA Pro')).toEqual({ nom: 'IDA Pro', payant: true, etat: 'non-trouve' })
    await mkdir(join(programmes, 'IDA Professional 9.3'), { recursive: true })
    expect(await logiciel('ida-pro-mcp', 'IDA Pro')).toEqual({ nom: 'IDA Pro', payant: true, etat: 'present' })
    // La casse ne compte pas, et un fichier du même nom n'est pas un dossier d'installation
    await mkdir(join(programmes, 'burpsuitecommunity'), { recursive: true })
    expect(await logiciel('burp-ai-agent', 'Burp Suite')).toMatchObject({ etat: 'present' })
    await ecrireFichier(programmes, 'Vector35', 'pas un dossier')
    expect(await logiciel('binary-ninja-mcp', 'Binary Ninja')).toMatchObject({ etat: 'non-trouve' })
  })

  it('cherche aussi dans le dossier local de la personne, son dossier personnel et le PATH', async () => {
    await mkdir(join(banc.s.poste.localAppData, 'Vector35', 'BinaryNinja'), { recursive: true })
    expect(await logiciel('binary-ninja-mcp', 'Binary Ninja')).toMatchObject({ etat: 'present' })
    await mkdir(join(banc.home, 'ghidra_12.1.4_PUBLIC'), { recursive: true })
    expect(await logiciel('ghidra-mcp', 'Ghidra 12.1.4')).toMatchObject({ etat: 'present' })
    expect(await logiciel('radare2-mcp', 'radare2 (6.2.6 ou plus récent)')).toMatchObject({ etat: 'non-trouve' })
    await ecrireFichier(banc.home, 'bin/radare2.exe', '')
    expect(await logiciel('radare2-mcp', 'radare2 (6.2.6 ou plus récent)')).toMatchObject({ etat: 'present' })
  })

  it('dit « non relevé » quand l’application n’a aucun moyen sûr de chercher', async () => {
    expect(await logiciel('bloodhound-mcp', 'BloodHound CE')).toEqual({ nom: 'BloodHound CE', payant: false, etat: 'non-releve' })
    expect(await logiciel('hexstrike-ai', 'Outils offensifs (ceux de Kali Linux)')).toMatchObject({ etat: 'non-releve' })
  })

  it('remplace le commit et la version relevés dans les commandes, et renvoie au guide d’origine à ce commit', async () => {
    const ida = await appel('equipes.guide', { membre: 'ida-pro-mcp' })
    expect(ida.commandes).toContain('pip install ida-pro-mcp==1.4.0')
    const bh = await appel('equipes.guide', { membre: 'bloodhound-mcp' })
    const m = getEquipes().membres.find((x) => x.id === 'bloodhound-mcp')!
    expect(bh.commandes).toEqual([`uvx --from git+https://github.com/mwnickerson/bloodhound_mcp@${m.commit} bloodhound-mcp`])
    expect(bh.lien).toBe(`https://github.com/mwnickerson/bloodhound_mcp/blob/${m.commit}/README.md`)
    for (const g of [ida, bh]) expect(g.commandes.join(' ')).not.toMatch(/\{(commit|version)\}/)
  })

  it('ne donne que la présence des clés, jamais leur valeur', async () => {
    expect((await appel('equipes.guide', { membre: 'metasploit-mcp' })).cles).toEqual([{ nom: 'MSF_PASSWORD', definie: false }])
    process.env['MSF_PASSWORD'] = 'mot-de-passe-factice-pour-essai'
    try {
      const g = await appel('equipes.guide', { membre: 'metasploit-mcp' })
      expect(g.cles).toEqual([{ nom: 'MSF_PASSWORD', definie: true }])
      expect(JSON.stringify(g)).not.toContain('mot-de-passe-factice-pour-essai')
    } finally {
      delete process.env['MSF_PASSWORD']
    }
  })

  it('n’écrit rien : ni journal, ni état, ni fichier', async () => {
    const avant = JSON.stringify([banc.s.changements.get(), banc.s.etat.get()])
    for (const m of getEquipes().membres.filter((x) => x.guide)) await appel('equipes.guide', { membre: m.id })
    expect(JSON.stringify([banc.s.changements.get(), banc.s.etat.get()])).toBe(avant)
  })

  it('refuse un élément sans guide', async () => {
    const e = await appel('equipes.guide', { membre: 'claude-red' }).then(() => '', (x: Error) => x.message.replace(MARQUE_MESSAGE, ''))
    expect(e).toMatch(/n’a pas de guide/)
  })
})

describe('le catalogue des guides', () => {
  const guides = getEquipes().membres.filter((m) => m.statut === 'retenu-guide')

  it('chaque élément à installer soi-même a son guide, et lui seul', () => {
    expect(guides.map((m) => m.id).sort()).toEqual(['binary-ninja-mcp', 'bloodhound-mcp', 'burp-ai-agent', 'ghidra-mcp', 'hexstrike-ai', 'ida-pro-mcp', 'jadx-ai-mcp', 'metasploit-mcp', 'radare2-mcp'])
    expect(getEquipes().membres.filter((m) => m.guide && m.statut !== 'retenu-guide')).toEqual([])
  })

  it('chaque variable de clé du membre est expliquée dans ses étapes ou sa liste, et le guide dit comment faire', () => {
    for (const m of guides.filter((x) => x.cles.length > 0)) expect(m.guide!.etapes.join(' '), m.id).toMatch(/jamais saisi/)
  })

  it('tout élément qui modifie lui-même la configuration des assistants le dit', () => {
    for (const id of ['ida-pro-mcp', 'binary-ninja-mcp']) expect(guides.find((m) => m.id === id)!.guide!.avertissements.join(' '), id).toMatch(/ne pourra pas/)
  })

  it('les éléments offensifs rappellent l’autorisation écrite', () => {
    for (const id of ['hexstrike-ai', 'burp-ai-agent', 'metasploit-mcp']) expect(guides.find((m) => m.id === id)!.guide!.avertissements.join(' '), id).toMatch(/autorisation écrite/)
  })
})
