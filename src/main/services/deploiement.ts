// Services d'installation : l'interface désigne un projet et un assistant, jamais un chemin à écrire ni un contenu.
import type { ApercuVue, ApprofondieVue, Entree, HistoriqueVue, RapportRetraitVue, Sortie } from '@shared/contrat'
import { join } from 'node:path'
import type { AssistantId } from '@shared/schemas/catalog'
import type { Project } from '@shared/schemas/state'
import { choisirSkills } from '../core/deploiement'
import { corpsDuSkill } from '../core/frontmatter'
import { chevauchements, getDisposition, type SkillAEcrire } from '../core/layouts'
import { selectionnes, remplacerProjet, trouverProjet } from '../core/projets'
import { planArborescence } from '../core/tree'
import { appliquer, apercu, type Apercu, type DemandeDeploiement } from '../fs/deploiement'
import { lireManifestes } from '../fs/manifestes'
import { annulerDerniere, desinstaller, listerInstalles, retirerArborescence, type SkillInstalle } from '../fs/retrait'
import type { Skill } from '@shared/schemas/catalog'
import { markdownDuSkill } from './analyse'
import { destination, ErreurUtilisateur, libelleAssistant, peutPartout, reprendre, tousLesSkills, type Services } from './contexte'

const versApercuVue = (a: Apercu): ApercuVue => a

const PAS_DE_DOSSIER = 'Choisissez d’abord le dossier où installer les skills de ce projet.'

/** La destination mémorisée, ou le dossier que la personne vient de choisir. */
function destinationDe(s: Services, projet: Project, assistant: AssistantId, choisi?: string): { portee: 'projet' | 'global'; racine: string } {
  const memorisee = destination(s, projet, assistant)
  if (memorisee?.portee === 'global' || choisi === undefined) {
    if (!memorisee) throw new ErreurUtilisateur(PAS_DE_DOSSIER)
    return memorisee
  }
  return { portee: 'projet', racine: choisi }
}

/** Mémorise l'assistant et le dossier dans le projet (le choix survit à la fermeture de l'application). */
async function memoriser(s: Services, projetId: string, assistant: AssistantId, { portee, racine }: { portee: 'projet' | 'global'; racine: string }): Promise<void> {
  // « Pour tous les projets » ne remplace pas le dossier choisi : il se retrouve en revenant en arrière
  if (portee === 'global') return
  const projet = trouverProjet(s.etat.get(), projetId)
  if (projet.dossiers[assistant] === racine && projet.assistants.includes(assistant)) return
  await s.etat.update((etat) => {
    const courant = trouverProjet(etat, projetId)
    return remplacerProjet(
      etat,
      {
        ...courant,
        assistants: courant.assistants.includes(assistant) ? courant.assistants : [...courant.assistants, assistant],
        dossiers: { ...courant.dossiers, [assistant]: racine }
      },
      s.maintenant()
    )
  })
}

/**
 * Skills installés dans ce dossier dans une version plus ancienne : le fichier est bien celui que l'application avait
 * écrit, mais ce n'est plus ce qu'elle écrirait aujourd'hui. Un fichier modifié par la personne n'en fait pas partie.
 * Seuls les skills importés ou rédigés sont regardés : un skill intégré change de texte avec la langue de l'interface.
 */
export async function skillsEnAncienneVersion(
  s: Services,
  projetId: string,
  assistant: AssistantId,
  ou: { portee: 'projet' | 'global'; racine: string },
  installes: SkillInstalle[],
  retenus: string[],
  parSlug: ReadonlyMap<string, Skill>
): Promise<string[]> {
  const candidats = installes.flatMap((i) => {
    const k = parSlug.get(i.slug)
    return i.etat === 'installe' && retenus.includes(i.slug) && k && k.source !== 'integre' ? [k] : []
  })
  if (candidats.length === 0) return []
  try {
    const a = await apercu(s.ctx, {
      cible: assistant,
      ...ou,
      projetId,
      skills: candidats.map((k) => ({ slug: k.slug, name: k.name, description: k.description, content: k.content })),
      // Un skill déjà installé avec un avertissement accepté reste comparé
      avertissementsConfirmes: candidats.map((k) => k.slug)
    })
    const change = new Set(
      a.lignes
        .filter((l) => l.action === 'modify')
        .flatMap((l) => l.skills.filter((slug) => !a.ecrasements.includes(l.chemin) && !a.ecrasements.includes(`${l.chemin}#${slug}`)))
    )
    return candidats.map((k) => k.slug).filter((slug) => change.has(slug))
  } catch {
    // Dossier devenu inaccessible ou refusé : l'aperçu d'installation le dira ; ici on n'annonce rien
    return []
  }
}

async function preparer(s: Services, e: Entree<'deploiement.apercu'>) {
  const etat = s.etat.get()
  const projet = trouverProjet(etat, e.projetId)
  const ou = destinationDe(s, projet, e.assistant, e.racine)
  const parSlug = new Map(tousLesSkills(s, etat).map((k) => [k.slug, k]))
  const retenus = selectionnes(projet).filter((slug) => parSlug.has(slug))
  const installes = await listerInstalles(s.ctx, { ...ou, cible: e.assistant })
  const presents = installes.map((i) => i.slug)
  const obsoletes = await skillsEnAncienneVersion(s, projet.id, e.assistant, ou, installes, retenus, parSlug)
  const options = { reinstaller: e.reinstaller, tout: e.tout, obsoletes }
  let choix = choisirSkills(retenus, presents, options)
  let skills: SkillAEcrire[] = choix.aEcrire.map((slug) => {
    const k = parSlug.get(slug)!
    return { slug, name: k.name, description: k.description, content: k.content }
  })

  // Analyse approfondie (facultative) : elle ne peut que retirer des skills de ce qui sera écrit
  const approfondie: ApprofondieVue = { disponible: s.info.analyseApprofondie.disponible, executee: false, erreurs: [] }
  const refusApprofondi: Apercu['refus'] = []
  const aConfirmerApprofondi: Apercu['aConfirmer'] = []
  if (e.analyseApprofondie && approfondie.disponible && skills.length > 0) {
    const lots = await s.skillspector.analyser(skills.map((k) => ({ slug: k.slug, markdown: markdownDuSkill(k.slug, k.description, corpsDuSkill(k.content)) })))
    approfondie.executee = true
    const confirmes = new Set(e.avertissementsConfirmes ?? [])
    const exclus = new Set<string>()
    for (const k of skills) {
      const lot = lots.get(k.slug)
      if (!lot) continue
      if (!lot.ok) {
        approfondie.erreurs.push(k.slug)
        continue
      }
      if (lot.resultat.statut === 'danger') {
        refusApprofondi.push({ slug: k.slug, raison: 'L’analyse approfondie recommande de ne pas installer ce skill.', problemes: lot.resultat.problemes })
        exclus.add(k.slug)
      } else if (lot.resultat.statut === 'warning' && !confirmes.has(k.slug)) {
        aConfirmerApprofondi.push({ slug: k.slug, problemes: lot.resultat.problemes })
        exclus.add(k.slug)
      }
    }
    if (exclus.size > 0) {
      skills = skills.filter((k) => !exclus.has(k.slug))
      // Le libellé du bouton suit ce qui sera réellement écrit
      choix = choisirSkills(retenus.filter((slug) => !exclus.has(slug)), presents, options)
    }
  }

  const demande: DemandeDeploiement = {
    cible: e.assistant,
    ...ou,
    projetId: projet.id,
    skills,
    avertissementsConfirmes: e.avertissementsConfirmes,
    ecrasementsConfirmes: e.ecrasementsConfirmes
  }
  const completer = (a: Apercu): ApercuVue => ({ ...a, refus: [...a.refus, ...refusApprofondi], aConfirmer: [...a.aConfirmer, ...aConfirmerApprofondi] })
  return { projet, ou, choix, demande, approfondie, completer }
}

export async function apercuDeploiement(s: Services, e: Entree<'deploiement.apercu'>): Promise<Sortie<'deploiement.apercu'>> {
  const { projet, ou, choix, demande, approfondie, completer } = await preparer(s, e)
  const a = await apercu(s.ctx, demande)
  // Le choix de dossier et d'assistant est mémorisé dès l'aperçu : on le retrouve en revenant sur l'écran
  await memoriser(s, projet.id, e.assistant, ou)
  return { choix, apercu: completer(a), chevauchements: chevauchements(projet.assistants).map((c) => c.message), dossier: a.racine, approfondie }
}

export async function appliquerDeploiement(s: Services, e: Entree<'deploiement.appliquer'>): Promise<Sortie<'deploiement.appliquer'>> {
  const { projet, ou, choix, demande, approfondie, completer } = await preparer(s, e)
  const r = await appliquer(s.ctx, demande)
  await memoriser(s, projet.id, e.assistant, ou)
  if (r.statut === 'applique') await reprendre(s, projet.id)
  return {
    statut: r.statut,
    ...(r.statut === 'applique' ? { id: r.id } : {}),
    choix,
    apercu: completer(r.apercu),
    chevauchements: chevauchements(projet.assistants).map((c) => c.message),
    dossier: r.apercu.racine,
    approfondie
  }
}

const rapportVue = (r: RapportRetraitVue): RapportRetraitVue => ({ retires: r.retires, restaures: r.restaures, conserves: r.conserves, dossiersRetires: r.dossiersRetires })

export async function desinstallerSkills(s: Services, e: Entree<'deploiement.desinstaller'>): Promise<RapportRetraitVue> {
  const projet = trouverProjet(s.etat.get(), e.projetId)
  const ou = destinationDe(s, projet, e.assistant)
  // Pour tous les projets, « tous » ne vise que les skills de ce projet : d'autres projets en ont peut-être posé
  const slugs = ou.portee === 'global' && e.slugs === 'tous' ? selectionnes(projet) : e.slugs
  return rapportVue(await desinstaller(s.ctx, { ...ou, cible: e.assistant, slugs }))
}

export async function annulerInstallation(s: Services, e: Entree<'deploiement.annuler'>): Promise<RapportRetraitVue> {
  const projet = trouverProjet(s.etat.get(), e.projetId)
  const { portee } = destinationDe(s, projet, e.assistant)
  const { manifestes } = await lireManifestes(s.ctx.dossierDonnees)
  // « La dernière » s'entend dans ce que l'écran montre : le dossier, ou « tous vos projets »
  const derniere = manifestes.filter((m) => m.etat === 'termine' && m.cible === e.assistant && m.projetId === projet.id && m.portee === portee).at(-1)
  if (!derniere) throw new ErreurUtilisateur('Il n’y a aucune installation à annuler pour cet assistant.')
  return rapportVue(await annulerDerniere(s.ctx, { racine: derniere.racine, portee: derniere.portee, id: derniere.id }))
}

export async function ouvrirDossierProjet(s: Services, e: Entree<'dossier.ouvrir'>): Promise<void> {
  const projet = trouverProjet(s.etat.get(), e.projetId)
  const ou = destinationDe(s, projet, e.assistant)
  await s.dialogues.ouvrirDossier(ou.portee === 'global' ? join(s.poste.dossierClaude, 'skills') : ou.racine)
}

/** Dans le dossier du projet, ou pour tous les projets. Rien n'est écrit : seul le choix est retenu. */
export async function choisirPortee(s: Services, e: Entree<'deploiement.portee'>): Promise<void> {
  trouverProjet(s.etat.get(), e.projetId)
  if (e.partout && !peutPartout(s, e.assistant)) throw new ErreurUtilisateur(`${libelleAssistant(e.assistant)} ne permet pas d’installer pour tous les projets sur cet ordinateur.`)
  await s.etat.update((etat) => {
    const projet = trouverProjet(etat, e.projetId)
    const portees = { ...projet.portees }
    if (e.partout) portees[e.assistant] = 'global'
    else delete portees[e.assistant]
    return remplacerProjet(etat, { ...projet, portees }, s.maintenant())
  })
}

export async function historique(s: Services, projetId: string): Promise<HistoriqueVue> {
  const { manifestes } = await lireManifestes(s.ctx.dossierDonnees)
  return manifestes
    .filter((m) => m.projetId === projetId)
    .map((m) => {
      const ecrits = m.fichiers.filter((f) => f.action !== 'unchanged')
      const slugs = new Set(ecrits.flatMap((f) => f.skills.map((k) => k.slug)))
      const retires = new Set(ecrits.flatMap((f) => f.skills.filter((k) => k.retire).map((k) => k.slug)))
      return {
        id: m.id,
        creeLe: m.creeLe,
        cible: m.cible,
        libelleCible: m.cible === 'arborescence' ? 'Arborescence' : libelleAssistant(m.cible),
        dossier: m.racine,
        etat: m.etat,
        nbFichiers: ecrits.length,
        nbSkills: slugs.size,
        retires: retires.size,
        ...(m.annuleLe ? { annuleLe: m.annuleLe } : {})
      }
    })
    .reverse()
}

// --- Arborescence --------------------------------------------------------------------------------

async function preparerArborescence(s: Services, e: Entree<'arborescence.apercu'>) {
  const projet = trouverProjet(s.etat.get(), e.projetId)
  // Par défaut, le premier dossier déjà mémorisé pour le projet
  const defaut = projet.assistants.map((a) => projet.dossiers[a]).find((d): d is string => Boolean(d))
  const racine = e.racine ?? defaut
  if (!racine) throw new ErreurUtilisateur(PAS_DE_DOSSIER)
  const plan = planArborescence({ gabarit: e.gabarit, extras: e.extras, besoins: projet.besoins, readme: e.readme }, s.catalogue.profiles)
  return { projet, racine, demande: { cible: 'arborescence' as const, racine, projetId: projet.id, arborescence: plan } }
}

export async function apercuArborescence(s: Services, e: Entree<'arborescence.apercu'>): Promise<Sortie<'arborescence.apercu'>> {
  const { demande } = await preparerArborescence(s, e)
  const a = await apercu(s.ctx, demande)
  return { apercu: versApercuVue(a), dossier: a.racine }
}

export async function appliquerArborescence(s: Services, e: Entree<'arborescence.appliquer'>): Promise<Sortie<'arborescence.appliquer'>> {
  const { projet, demande } = await preparerArborescence(s, e)
  const r = await appliquer(s.ctx, demande)
  if (r.statut === 'confirmation-requise') throw new ErreurUtilisateur('Un fichier existant serait remplacé : l’arborescence n’a pas été créée.')
  await s.etat.update((etat) =>
    remplacerProjet(etat, { ...trouverProjet(etat, projet.id), arborescence: { gabarit: e.gabarit, extras: e.extras } }, s.maintenant())
  )
  return { statut: r.statut === 'applique' ? 'applique' : 'rien-a-faire', apercu: versApercuVue(r.apercu) }
}

export async function retirerArborescenceProjet(s: Services, projetId: string): Promise<RapportRetraitVue> {
  const { manifestes } = await lireManifestes(s.ctx.dossierDonnees)
  const m = manifestes.filter((x) => x.cible === 'arborescence' && x.etat === 'termine' && x.projetId === projetId).at(-1)
  if (!m) throw new ErreurUtilisateur('Aucune arborescence créée par l’application pour ce projet.')
  return rapportVue(await retirerArborescence(s.ctx, m.id))
}

export { getDisposition }
