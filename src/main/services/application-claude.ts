// L'application Claude (discussion) : l'état de ce qu'on peut lui ajouter, l'ajout d'un serveur local et la
// préparation de skills en fichiers ZIP. Rien n'est jamais envoyé à l'application : la personne le fait elle-même.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Entree, Sortie } from '@shared/contrat'
import { getConnexions, type FicheConnexion } from '@shared/schemas/connexions'
import { archivesDesSkills, serveurDeBureau } from '../core/application-claude'
import { analyser } from '../core/reglages-claude'
import { actif, ChangementError } from '../fs/changements'
import { applicationOuverte, ecrireArchive, fichierConfiguration, installerServeurApplication } from '../fs/application-claude'
import { lireTexte } from '../fs/lecture'
import { verifierRacine } from '../fs/perimetre'
import { assezRecent, trouverNode } from '../fs/outils'
import { contexteChangements } from './changements'
import { ErreurUtilisateur, tousLesSkills, type Services } from './contexte'
import { moyens } from './outils'

type Programme = Extract<FicheConnexion, { type: 'programme' }>
// Les fiches d'équipe (clés lues dans une variable) ne sont proposées que pour Claude Code
const programmes = (): Programme[] => getConnexions().entrees.filter((f): f is Programme => f.type === 'programme' && f.equipe === undefined)

/** Les serveurs déjà inscrits dans le fichier de l'application : nom et configuration. Illisible : aucun. */
async function inscrits(chemin: string | null): Promise<[string, unknown][]> {
  if (chemin === null) return []
  try {
    const liste = analyser(await lireTexte(chemin))['mcpServers']
    return typeof liste === 'object' && liste !== null ? Object.entries(liste) : []
  } catch {
    return []
  }
}

const memeServeur = (f: Programme, nom: string, configuration: unknown): boolean =>
  nom === f.id || (typeof configuration === 'object' && configuration !== null && JSON.stringify((configuration as { args?: unknown }).args ?? []).includes(`${f.paquet}@`))

/** Ce qui manque pour que l'application Claude lance ce programme, ou null. */
async function manque(s: Services, f: Programme): Promise<string | null> {
  if (f.nodeMinimum === undefined) return null
  const node = await trouverNode(await moyens(s))
  return node?.npm && assezRecent(node.version, f.nodeMinimum) ? null : `Node.js ${f.nodeMinimum.replace(/\.0\.0$/, '')} ou plus récent`
}

export async function etatApplication(s: Services): Promise<Sortie<'application.etat'>> {
  const c = contexteChangements(s)
  const chemin = await fichierConfiguration(c)
  const lus = await inscrits(chemin)
  const journal = s.changements.get().changements.filter(actif)
  const serveurs: Sortie<'application.etat'>['serveurs'] = []
  for (const f of programmes()) {
    serveurs.push({
      id: f.id,
      nom: f.nom,
      editeur: f.editeur,
      description: f.description,
      destination: `${f.paquet} ${f.version}`,
      remarque: f.remarque ?? null,
      documentation: f.documentation,
      dejaLa: lus.some(([nom, configuration]) => memeServeur(f, nom, configuration)),
      changementId: journal.find((x) => x.nature === 'connexion-application' && x.nom === f.id)?.id ?? null,
      manque: await manque(s, f)
    })
  }
  const noms = new Map(tousLesSkills(s, s.etat.get()).map((k) => [k.slug, k.name]))
  const archives = journal
    .filter((x) => x.nature === 'archive-skill' && x.dossier !== null)
    .map((x) => ({ id: x.id, slug: x.nom, nom: noms.get(x.nom) ?? x.nom, fichier: `${x.nom}.zip`, dossier: x.dossier!, le: x.le, present: existsSync(join(x.dossier!, `${x.nom}.zip`)) }))
    .reverse()
  return { presente: chemin !== null, ouverte: chemin === null ? null : await applicationOuverte(s.poste, s.lancer), serveurs, archives }
}

export async function ajouterServeurApplication(s: Services, e: Entree<'application.ajouterServeur'>): Promise<Sortie<'application.ajouterServeur'>> {
  const fiche = programmes().find((f) => f.id === e.id)
  if (!fiche) throw new ErreurUtilisateur('Ce serveur n’est pas proposé par l’application.')
  const absent = await manque(s, fiche)
  if (absent !== null) throw new ErreurUtilisateur(`Ce serveur demande ${absent}. Installez-le d’abord depuis « Outils de l’ordinateur », dans l’état des lieux.`)
  await installerServeurApplication(contexteChangements(s), { nom: fiche.id, configuration: serveurDeBureau(fiche) })
  return { nom: fiche.id }
}

/** Ouvre le dossier où un fichier a été préparé, désigné par son entrée du journal : l'interface n'envoie aucun chemin. */
export async function ouvrirDossierArchives(s: Services, id: string): Promise<void> {
  const entree = s.changements.get().changements.find((x) => x.id === id && x.nature === 'archive-skill' && actif(x))
  if (!entree?.dossier) throw new ErreurUtilisateur('Ce fichier n’est plus suivi : relisez l’état des lieux.')
  await s.dialogues.ouvrirDossier(await verifierRacine(entree.dossier, s.ctx.env))
}

export async function preparerSkills(s: Services, e: Entree<'application.preparerSkills'>): Promise<Sortie<'application.preparerSkills'>> {
  const connus = new Map(tousLesSkills(s, s.etat.get()).map((k) => [k.slug, k]))
  const confirmes = new Set(e.confirmes ?? [])
  const bilan: Sortie<'application.preparerSkills'> = { prepares: [], dejaPrets: [], refus: [], aConfirmer: [] }
  const prets = []
  for (const slug of new Set(e.slugs)) {
    const k = connus.get(slug)
    if (!k) throw new ErreurUtilisateur('Un des skills demandés n’existe plus : rouvrez la liste.')
    // Comme à l'installation : l'analyse porte sur tout ce qui sera écrit, et se fait au moment d'écrire
    const scan = s.ctx.scanner(`${k.name}\n${k.description}\n${k.content}`)
    if (scan.status === 'danger') bilan.refus.push({ slug, raison: 'L’analyse a trouvé un contenu dangereux : ce skill n’est pas préparé.' })
    else if (scan.status === 'warning' && !confirmes.has(slug)) bilan.aConfirmer.push({ slug, name: k.name, problemes: scan.issues })
    else prets.push({ slug, name: k.name, description: k.description, content: k.content })
  }
  const { archives, refus } = archivesDesSkills(prets)
  bilan.refus.push(...refus)
  for (const archive of archives) {
    try {
      const r = await ecrireArchive(contexteChangements(s), { dossier: e.dossier, archive })
      if (r.etat === 'inchange') bilan.dejaPrets.push(archive.slug)
      else bilan.prepares.push(archive.slug)
    } catch (erreur) {
      if (!(erreur instanceof ChangementError)) throw erreur
      bilan.refus.push({ slug: archive.slug, raison: erreur.message })
    }
  }
  return bilan
}
