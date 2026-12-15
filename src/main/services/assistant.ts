// Assistant guidé : la proposition d'outils et de connexions, l'état de la mise en place d'un projet, et « Tout
// retirer ». Il n'installe rien lui-même : les installations passent par les mêmes canaux que les autres écrans.
import { join } from 'node:path'
import type { BrouillonProjet, ElementEquipement, Sortie } from '@shared/contrat'
import { getAssistant } from '@shared/schemas/assistant'
import type { AssistantId, LevelId } from '@shared/schemas/catalog'
import { getConnexions } from '@shared/schemas/connexions'
import { getOutils } from '@shared/schemas/outils'
import type { Project } from '@shared/schemas/state'
import { choisirEquipement, premiereDemande, type Genre } from '../core/assistant'
import { assembler } from '../core/inventaire'
import { remplacerProjet, selectionnes, trouverProjet } from '../core/projets'
import { actif } from '../fs/changements'
import { trouverClaude } from '../fs/claude-code'
import { existe } from '../fs/lecture'
import { lireManifestes } from '../fs/manifestes'
import { trouverCommande, type Moyens } from '../fs/outils'
import { memeChemin, PerimetreError, verifierRacine } from '../fs/perimetre'
import { desinstaller, listerInstalles, RetraitError, retirerArborescence } from '../fs/retrait'
import { defaireListe } from './changements'
import { releverDossier } from './inventaire'
import { dejaBranchees, memeService } from './connexions'
import { destination, tousLesSkills, type Services } from './contexte'
import { moyens } from './outils'

const ficheOutil = (id: string) => getOutils().entrees.find((o) => o.id === id)
const ficheConnexion = (id: string) => getConnexions().entrees.find((c) => c.id === id)

function element(genre: Genre, id: string, pourquoi: string, prerequis: boolean): ElementEquipement | null {
  if (genre === 'outil') {
    const f = ficheOutil(id)
    return f ? { genre, id, nom: f.nom, editeur: f.editeur, pourquoi, prerequis, documentation: f.documentation, licence: f.licence, licenceUrl: f.licenceUrl, compte: f.connexion !== undefined, enLigne: false, remarque: null, requiert: f.type === 'npm' ? 'node' : undefined } : null
  }
  const f = ficheConnexion(id)
  return f ? { genre, id, nom: f.nom, editeur: f.editeur, pourquoi, prerequis, documentation: f.documentation, compte: f.compte, enLigne: f.type === 'en-ligne', remarque: f.remarque ?? null } : null
}

const outilsPresents = async (m: Moyens): Promise<Set<string>> => {
  const presents = new Set<string>()
  for (const f of getOutils().entrees) if ((await trouverCommande(m.poste, m.lancer, f.commande)) !== null) presents.add(f.id)
  return presents
}

/** Les connexions de la liste déjà branchées et visibles depuis ce dossier, avec le nom sous lequel elles le sont. */
async function connexionsPresentes(s: Services, dossier: string | null): Promise<Map<string, string>> {
  const branchees = await dejaBranchees(s, dossier)
  return new Map(
    getConnexions().entrees.flatMap((f) => {
      const trouvee = branchees.find(([nom, configuration]) => memeService(f, nom, configuration))
      return trouvee ? [[f.id, trouvee[0]] as const] : []
    })
  )
}

const dossierVerifie = async (s: Services, chemin: string | undefined): Promise<string | null> =>
  chemin === undefined ? null : verifierRacine(chemin, s.ctx.env).catch(() => null)

export async function equipement(s: Services, b: BrouillonProjet, niveau: LevelId): Promise<NonNullable<Sortie<'projets.proposition'>['equipement']>> {
  const dossier = await dossierVerifie(s, b.dossier)
  const claudeCode = (await trouverClaude(s.poste, s.lancer)).length > 0
  const { elements, ecartes } = choisirEquipement(
    {
      besoins: b.besoins,
      services: b.services ?? [],
      niveau,
      depot: dossier !== null && (await existe(join(dossier, '.git')).catch(() => false)),
      claudeCode,
      outilsPresents: await outilsPresents(await moyens(s)),
      connexionsPresentes: new Set((await connexionsPresentes(s, dossier)).keys())
    },
    { assistant: getAssistant(), outils: getOutils(), connexions: getConnexions() }
  )
  return {
    claudeCode,
    elements: elements.flatMap((e) => element(e.genre, e.id, e.pourquoi, e.prerequis) ?? []),
    ecartes: ecartes.map((e) => ({ nom: element(e.genre, e.id, '', false)?.nom ?? e.id, genre: e.genre, raison: e.raison }))
  }
}

// --- Mise en place d'un projet ------------------------------------------------------------------------------

/** Les outils et connexions ajoutés par l'application pour ce projet, encore en place d'après le journal. */
const ajoutsDe = (s: Services, projetId: string) =>
  s.changements.get().changements.filter((c) => c.projetId === projetId && actif(c) && (c.nature === 'outil' || c.nature === 'connexion'))

/** L'identifiant de la fiche derrière une entrée du journal (un outil y est noté sous sa commande). */
const idDe = (nature: string, nom: string): string => (nature === 'outil' ? (getOutils().entrees.find((o) => o.commande === nom)?.id ?? nom) : nom)

export async function etatMiseEnPlace(s: Services, projetId: string): Promise<Sortie<'assistant.etat'>> {
  const etat = s.etat.get()
  const projet = trouverProjet(etat, projetId)
  const { profiles } = s.catalogue
  const retenu = projet.miseEnPlace
  const dossier = await dossierVerifie(s, projet.dossiers['claude-code'])
  const claudeCode = (await trouverClaude(s.poste, s.lancer)).length > 0
  const m = await moyens(s)
  const branchees = await connexionsPresentes(s, dossier)
  const declarees = assembler(await releverDossier(s, dossier === null ? 'aucun' : { projetId }, { programmes: false })).connexions
  const ajouts = ajoutsDe(s, projetId)
  const parNous = (genre: Genre, id: string): boolean => ajouts.some((c) => c.nature === genre && idDe(c.nature, c.nom) === id)

  const elements: Sortie<'assistant.etat'>['elements'] = []
  // Node.js d'abord : d'autres outils en ont besoin
  const outils = [...(retenu?.outils ?? [])].sort((a, b) => Number(b === 'node') - Number(a === 'node'))
  for (const id of outils) {
    const f = ficheOutil(id)
    if (!f) continue
    const base = element('outil', id, '', false)!
    const present = (await trouverCommande(m.poste, m.lancer, f.commande)) !== null
    elements.push({ ...base, present, parNous: parNous('outil', id), commandeCompte: f.connexion ?? null, branchement: null })
  }
  for (const id of retenu?.connexions ?? []) {
    const base = element('connexion', id, '', false)
    if (!base) continue
    const declaree = declarees.find((c) => c.nom === branchees.get(id) && !c.remplacee)
    const branchement = declaree ? { nom: declaree.nom, portee: declaree.portee } : null
    elements.push({ ...base, present: branchees.has(id), parNous: parNous('connexion', id), commandeCompte: null, branchement })
  }

  const metier = projet.metier ?? etat.profile?.metier
  return {
    claudeCode,
    elements,
    demande: premiereDemande({
      besoins: projet.besoins.flatMap((id) => profiles.besoins.find((b) => b.id === id)?.libelle ?? []),
      description: projet.description,
      autreBesoin: projet.autreBesoin,
      metier: profiles.natures.find((n) => n.id === metier && n.id !== 'autre')?.name,
      niveau: projet.aisance ?? etat.profile?.aisance ?? 'debutant',
      reussite: retenu?.reussite
    })
  }
}

// --- Fin de projet : tout retirer ------------------------------------------------------------------------------

interface Ou {
  cible: AssistantId
  portee: 'projet' | 'global'
  racine: string
}

const memeDestination = (a: Ou, b: Ou): boolean => a.cible === b.cible && a.portee === b.portee && memeChemin(a.racine, b.racine)

/** Un autre projet qui se sert encore de cet élément, ou undefined. */
function autreUtilisateur(autres: Project[], genre: Genre, id: string): Project | undefined {
  return autres.find((p) => (genre === 'outil' ? p.miseEnPlace?.outils : p.miseEnPlace?.connexions)?.includes(id))
}

export async function toutRetirer(s: Services, projetId: string): Promise<Sortie<'assistant.retirer'>> {
  const etat = s.etat.get()
  const projet = trouverProjet(etat, projetId)
  const autres = etat.projects.filter((p) => p.id !== projetId && p.retireLe === undefined)
  const noms = new Map(tousLesSkills(s, etat).map((k) => [k.slug, k.name]))
  const bilan: Sortie<'assistant.retirer'> = { retires: [], conserves: [], aFaire: [] }
  const conserver = (rapport: { conserves: { chemin: string; raison: string }[] }): void => void bilan.conserves.push(...rapport.conserves.map((c) => ({ nom: c.chemin, raison: c.raison })))

  // Un dossier supprimé ou déplacé depuis l'installation ne doit pas arrêter le reste : il est signalé, et la suite continue
  const essayer = async (nom: string, tache: () => Promise<void>): Promise<void> => {
    try {
      await tache()
    } catch (erreur) {
      if (!(erreur instanceof RetraitError || erreur instanceof PerimetreError)) throw erreur
      bilan.conserves.push({ nom, raison: erreur.message })
    }
  }

  // Les skills : là où le projet en a posé, et là où il est réglé aujourd'hui
  const { manifestes } = await lireManifestes(s.ctx.dossierDonnees)
  const siens = manifestes.filter((m) => m.projetId === projetId && m.etat === 'termine')
  const lieux: { ou: Ou; slugs: Set<string> }[] = []
  const lieu = (ou: Ou): Set<string> => {
    let trouve = lieux.find((l) => memeDestination(l.ou, ou))
    if (!trouve) lieux.push((trouve = { ou, slugs: new Set(selectionnes(projet)) }))
    return trouve.slugs
  }
  for (const m of siens) {
    if (m.cible === 'arborescence') continue
    const slugs = lieu({ cible: m.cible as AssistantId, portee: m.portee, racine: m.racine })
    for (const f of m.fichiers) for (const k of f.skills) slugs.add(k.slug)
  }
  for (const cible of projet.assistants) {
    const ou = destination(s, projet, cible)
    if (ou) lieu({ cible, ...ou })
  }
  for (const { ou, slugs } of lieux) {
    await essayer(`Skills de ${ou.racine}`, async () => {
      const avant = (await listerInstalles(s.ctx, ou)).map((i) => i.slug).filter((slug) => slugs.has(slug))
      const retirer = avant.filter((slug) => {
        const autre = autres.find((p) => {
          const sienne = destination(s, p, ou.cible)
          return sienne !== null && memeDestination({ cible: ou.cible, ...sienne }, ou) && selectionnes(p).includes(slug)
        })
        if (autre) bilan.conserves.push({ nom: noms.get(slug) ?? slug, raison: `Utilisé aussi par le projet « ${autre.nom} ».` })
        return !autre
      })
      if (retirer.length === 0) return
      conserver(await desinstaller(s.ctx, { ...ou, slugs: retirer }))
      const restants = new Set((await listerInstalles(s.ctx, ou)).map((i) => i.slug))
      bilan.retires.push(...retirer.filter((slug) => !restants.has(slug)).map((slug) => `Skill « ${noms.get(slug) ?? slug} »`))
    })
  }

  for (const m of siens.filter((x) => x.cible === 'arborescence').reverse()) {
    await essayer(`Dossiers de ${m.racine}`, async () => {
      const rapport = await retirerArborescence(s.ctx, m.id)
      conserver(rapport)
      if (rapport.dossiersRetires.length > 0) bilan.retires.push(`Dossiers vides créés par l’application : ${rapport.dossiersRetires.length}`)
    })
  }

  // Les outils et connexions, du plus récent au plus ancien (Node.js part ainsi après ce qui en dépend)
  const aDefaire: string[] = []
  for (const c of ajoutsDe(s, projetId).reverse()) {
    const genre = c.nature as Genre
    const id = idDe(c.nature, c.nom)
    const autre = autreUtilisateur(autres, genre, id)
    if (!autre) {
      aDefaire.push(c.id)
      continue
    }
    // L'élément passe à l'autre projet : « Tout retirer » depuis celui-là l'enlèvera
    await s.changements.update((j) => ({ ...j, changements: j.changements.map((x) => (x.id === c.id ? { ...x, projetId: autre.id } : x)) }))
    bilan.conserves.push({ nom: element(genre, id, '', false)?.nom ?? c.nom, raison: `Utilisé aussi par le projet « ${autre.nom} ».` })
  }
  const { faits, laisses } = await defaireListe(s, aDefaire)
  for (const c of faits) {
    const e = element(c.nature as Genre, idDe(c.nature, c.nom), '', false)
    const nom = e?.nom ?? c.nom
    bilan.retires.push(`${c.nature === 'outil' ? 'Outil' : 'Connexion'} « ${nom} »`)
    if (e?.compte) bilan.aFaire.push(`${nom} : si vous aviez relié votre compte, retirez aussi cet accès depuis les réglages de votre compte.`)
  }
  await s.etat.update((courant) => remplacerProjet(courant, { ...trouverProjet(courant, projetId), retireLe: s.maintenant().toISOString() }, s.maintenant()))
  bilan.conserves.push(...laisses.map((l) => ({ nom: element('outil', idDe('outil', l.nom), '', false)?.nom ?? element('connexion', l.nom, '', false)?.nom ?? l.nom, raison: l.raison })))
  return bilan
}
