// Ce que la personne change depuis « État des lieux » : sommeil des skills, extensions, et retour en arrière.
// L'interface désigne un skill ou une extension par son nom, jamais un chemin ni un contenu à écrire.
import type { Bilan, ChangementVue, Entree, ExtensionProposee, Sortie } from '@shared/contrat'
import type { Changement, PorteeReglage } from '@shared/schemas/changements'
import { assembler } from '../core/inventaire'
import { analyser, lireValeur, type ValeurReglage } from '../core/reglages-claude'
import { lireSkillMd } from '../core/skillmd'
import { sansAccents } from '../core/texte'
import { actif, CLE_DE, defaire, fichierReglages, installerExtension, reglerValeur, type ContexteChangements, type DemandeReglage } from '../fs/changements'
import { trouverClaude } from '../fs/claude-code'
import { listerDisponibles, type Disponible } from '../fs/extensions'
import { OutilError } from '../fs/outils'
import { lireTexte } from '../fs/lecture'
import { memeChemin } from '../fs/perimetre'
import { ErreurUtilisateur, type Services } from './contexte'
import { dossierDemande, releverDossier } from './inventaire'

/** La seule place de marché proposée : celle d'Anthropic. Les autres restent utilisables depuis Claude Code. */
export const MARCHE_PROPOSEE = 'claude-plugins-official'
const DUREE_CATALOGUE = 10 * 60_000
const EN_SOMMEIL = 'user-invocable-only'

export const contexteChangements = (s: Services): ContexteChangements => ({
  poste: s.poste,
  env: s.ctx.env,
  lancer: s.lancer,
  dossierDonnees: s.ctx.dossierDonnees,
  journal: s.changements,
  maintenant: s.maintenant,
  nouvelId: s.nouvelId
})

const claudeDe = async (s: Services): Promise<string | null> => (await trouverClaude(s.poste, s.lancer))[0]?.chemin ?? null

export async function claudeRequis(s: Services): Promise<string> {
  const claude = await claudeDe(s)
  if (claude === null) throw new ErreurUtilisateur('Claude Code n’a pas été trouvé sur cet ordinateur : cette action passe par lui.')
  return claude
}

// --- Couches de réglages : « vous seul ici » l'emporte sur « partagé ici », qui l'emporte sur « partout » -------

interface Couche {
  portee: PorteeReglage
  valeur: ValeurReglage
}

async function couches(s: Services, nature: DemandeReglage['nature'], nom: string, dossier: string | null): Promise<Couche[]> {
  const portees: PorteeReglage[] = dossier === null ? ['partout'] : ['ici', 'equipe', 'partout']
  const resultat: Couche[] = []
  for (const portee of portees) {
    const f = await fichierReglages(contexteChangements(s), portee, dossier)
    resultat.push({ portee, valeur: lireValeur(analyser(await lireTexte(f.chemin)), CLE_DE[nature], nom) })
  }
  return resultat
}

const effective = (c: Couche[]): ValeurReglage => c.find((x) => x.valeur !== null)?.valeur ?? null

/** Le plus récent de nos changements encore en place qui a mis cette entrée dans l'état qu'on veut quitter. */
function notreChangement(s: Services, nature: DemandeReglage['nature'], nom: string, dossier: string | null, etats: Couche[], aQuitter: (v: ValeurReglage) => boolean): Changement | undefined {
  return s.changements
    .get()
    .changements.filter((e) => e.nature === nature && e.nom === nom && actif(e) && aQuitter(e.apres))
    .filter((e) => (e.dossier === null || (dossier !== null && memeChemin(e.dossier, dossier))) && etats.find((c) => c.portee === e.portee)?.valeur === e.apres)
    .at(-1)
}

const exigerDossier = (ou: 'partout' | 'ici', dossier: string | null): void => {
  if (ou === 'ici' && dossier === null) throw new ErreurUtilisateur('Choisissez d’abord le dossier concerné.')
}

const enRetrait = (v: ValeurReglage): boolean => v !== null && v !== 'on'

export async function reglerSkill(s: Services, e: Entree<'changements.skill'>): Promise<Sortie<'changements.skill'>> {
  const releve = await releverDossier(s, e.dossier, { programmes: false })
  const { dossier } = releve
  exigerDossier(e.ou, dossier)
  const trouve = releve.skills.find((k) => k.portee !== 'compte' && (lireSkillMd(k.texte).name ?? k.nomDossier).slice(0, 100) === e.nom)
  if (!trouve) throw new ErreurUtilisateur('Ce skill n’est plus là : relisez l’état des lieux.')
  // Claude Code désigne un skill par le nom de son dossier, pas par celui qu'il déclare
  const lu = lireSkillMd(trouve.texte)
  const nom = trouve.nomDossier

  const c = contexteChangements(s)
  let etats = await couches(s, 'skill', nom, dossier)
  if (e.action === 'sommeil') {
    if (enRetrait(effective(etats))) return { message: 'Ce skill est déjà en retrait.' }
    await reglerValeur(c, { nature: 'skill', nom, portee: e.ou, dossier, valeur: EN_SOMMEIL })
    const ensuite = effective(await couches(s, 'skill', nom, dossier))
    return { message: enRetrait(ensuite) ? null : 'Dans ce dossier, un réglage plus précis le garde actif.' }
  }

  const notre = notreChangement(s, 'skill', nom, dossier, etats, enRetrait)
  if (notre) {
    await defaire(c, null, notre.id)
    etats = await couches(s, 'skill', nom, dossier)
  }
  const rang = etats.findIndex((x) => x.valeur !== null)
  const posee = etats[rang]
  if (!posee || !enRetrait(posee.valeur)) {
    return { message: !notre && lu.surDemande ? 'Son auteur l’a réglé pour ne servir qu’à votre demande : ce réglage n’est pas modifié.' : null }
  }
  // Le fichier partagé avec l'équipe n'est pas retouché : le réveil est posé pour vous seul
  const portee = posee.portee === 'equipe' ? 'ici' : posee.portee
  const dessous = etats.slice(rang + (posee.portee === 'equipe' ? 0 : 1))
  await reglerValeur(c, { nature: 'skill', nom, portee, dossier, valeur: enRetrait(effective(dessous)) ? 'on' : null })
  return { message: null }
}

export async function reglerExtension(s: Services, e: Entree<'changements.extension'>): Promise<Sortie<'changements.extension'>> {
  const releve = await releverDossier(s, e.dossier)
  const { dossier } = releve
  exigerDossier(e.ou, dossier)
  const vue = assembler(releve).extensions.find((x) => `${x.nom}@${x.marche}` === e.id)
  if (!vue || vue.portee === 'compte' || vue.marche === 'builtin') throw new ErreurUtilisateur('Cette extension ne se règle pas depuis l’application.')

  const c = contexteChangements(s)
  let etats = await couches(s, 'extension-etat', e.id, dossier)
  if (e.action === 'desactiver') {
    if (!vue.active) return { message: 'Cette extension est déjà désactivée.' }
    await reglerValeur(c, { nature: 'extension-etat', nom: e.id, portee: e.ou, dossier, valeur: false })
    const ensuite = effective(await couches(s, 'extension-etat', e.id, dossier))
    return { message: ensuite === false ? null : 'Dans ce dossier, un réglage plus précis la garde activée.' }
  }

  if (vue.active) return { message: 'Cette extension est déjà activée.' }
  const notre = notreChangement(s, 'extension-etat', e.id, dossier, etats, (v) => v === false)
  if (notre) {
    await defaire(c, null, notre.id)
    etats = await couches(s, 'extension-etat', e.id, dossier)
    if (effective(etats) === true) return { message: null }
  }
  const posee = etats.find((x) => x.valeur !== null)
  const defaut: PorteeReglage = vue.portee === 'partout' ? 'partout' : 'ici'
  const portee = !posee || posee.valeur === true ? defaut : posee.portee === 'equipe' ? 'ici' : posee.portee
  await reglerValeur(c, { nature: 'extension-etat', nom: e.id, portee, dossier, valeur: true })
  return { message: null }
}

// --- Extensions proposées ----------------------------------------------------------------------------------

async function catalogue(s: Services): Promise<Disponible[]> {
  const maintenant = s.maintenant().getTime()
  if (s.catalogueExtensions && maintenant - s.catalogueExtensions.le < DUREE_CATALOGUE) return s.catalogueExtensions.liste
  const tout = await listerDisponibles(await claudeRequis(s), s.lancer, s.poste.accueil)
  // Une extension « à commande » lance un programme pour s'installer : elle n'est pas proposée ici
  const liste = tout.filter((p) => p.marketplaceName === MARCHE_PROPOSEE && (typeof p.source === 'string' || p.source.source !== 'command'))
  s.catalogueExtensions = { le: maintenant, liste }
  return liste
}

/** D'où vient le code, sans protocole ni identifiants. */
function origine(source: Disponible['source']): string {
  if (typeof source === 'string') return 'anthropics/claude-plugins-official'
  const adresse = source.url ?? source.repo ?? ''
  try {
    const u = new URL(adresse)
    return `${u.hostname}${u.pathname}`.replace(/\.git$/, '').slice(0, 200)
  } catch {
    return adresse.replace(/^.*@/, '').replace(/\.git$/, '').slice(0, 200)
  }
}

const proposee = (p: Disponible): ExtensionProposee => ({
  id: p.pluginId,
  nom: p.name.slice(0, 100),
  description: (p.description ?? '').slice(0, 600),
  source: origine(p.source),
  version: ((typeof p.source === 'string' ? undefined : p.source.sha?.slice(0, 12)) ?? p.version ?? '').slice(0, 40),
  installations: p.installCount ?? null
})

export async function extensionsDisponibles(s: Services, e: Entree<'extensions.disponibles'>): Promise<Sortie<'extensions.disponibles'>> {
  const mots = sansAccents(e.recherche).split(/\s+/).filter(Boolean)
  const trouvees = (await catalogue(s))
    .filter((p) => {
      const texte = sansAccents(`${p.name} ${p.description ?? ''}`)
      return mots.every((m) => texte.includes(m))
    })
    .sort((a, b) => (b.installCount ?? 0) - (a.installCount ?? 0) || a.name.localeCompare(b.name, 'fr'))
  return { entrees: trouvees.slice(0, 20).map(proposee), total: trouvees.length }
}

export async function installer(s: Services, e: Entree<'extensions.installer'>): Promise<void> {
  if (!(await catalogue(s)).some((p) => p.pluginId === e.id)) throw new ErreurUtilisateur('Cette extension n’est pas proposée par l’application.')
  const dossier = await dossierDemande(s, e.dossier)
  if (e.portee !== 'partout' && dossier === null) throw new ErreurUtilisateur('Choisissez d’abord le dossier concerné.')
  await installerExtension(contexteChangements(s), await claudeRequis(s), { id: e.id, portee: e.portee, dossier })
  s.catalogueExtensions = null
}

// --- Journal et retour en arrière ---------------------------------------------------------------------------

export function listerChangements(s: Services): ChangementVue[] {
  return s.changements
    .get()
    .changements.map(({ id, le, nature, nom, portee, dossier, etat, apres }) => ({ id, le, nature, nom, portee, dossier, etat, apres }))
    .reverse()
}

const raisonLaisse = (c: Changement): string =>
  c.nature === 'outil'
    ? 'Mis à jour ou réinstallé depuis, ou installation interrompue : par prudence, il n’est pas retiré. Vous pouvez le retirer depuis les Paramètres de Windows.'
    : 'Modifié depuis par vous ou par Claude Code : laissé tel quel.'

export async function defaireChangement(s: Services, id: string): Promise<Bilan> {
  const cible = s.changements.get().changements.find((x) => x.id === id)
  // Retirer une extension ou une connexion passe par Claude Code ; remettre un réglage, non
  const parClaude = cible?.nature === 'connexion' || cible?.nature === 'place-extensions' || s.changements.get().changements.some((x) => x.nature === 'extension-installee' && x.nom === cible?.nom)
  const claude = parClaude ? await claudeDe(s) : null
  const resultat = await defaire(contexteChangements(s), claude, id)
  s.catalogueExtensions = null
  return resultat === 'fait' ? { defaits: 1, laisses: [] } : { defaits: 0, laisses: [{ nom: cible!.nom, raison: raisonLaisse(cible!) }] }
}

/** Défait ces changements dans l'ordre donné. Ce qui ne peut pas l'être est signalé et n'arrête pas le reste. */
export async function defaireListe(s: Services, ids: string[]): Promise<{ faits: Changement[]; laisses: Bilan['laisses'] }> {
  const claude = await claudeDe(s)
  const faits: Changement[] = []
  const laisses: Bilan['laisses'] = []
  for (const id of ids) {
    const courant = s.changements.get().changements.find((x) => x.id === id)
    if (!courant || !actif(courant)) continue
    try {
      if ((await defaire(contexteChangements(s), claude, id)) === 'fait') faits.push(courant)
      else laisses.push({ nom: courant.nom, raison: raisonLaisse(courant) })
    } catch (erreur) {
      s.ctx.journal?.warn('changement non défait', { type: erreur instanceof Error ? erreur.name : 'inconnu' })
      const raison = erreur instanceof OutilError ? erreur.message : 'N’a pas pu être défait : fermez Claude Code et réessayez.'
      laisses.push({ nom: courant.nom, raison })
    }
  }
  s.catalogueExtensions = null
  return { faits, laisses }
}

/** Du plus récent au plus ancien. */
export async function defaireTout(s: Services): Promise<Bilan> {
  const { faits, laisses } = await defaireListe(s, s.changements.get().changements.filter(actif).map((x) => x.id).reverse())
  return { defaits: faits.length, laisses }
}
