// Consommation : rien n'est lu sans l'accord de la personne ; l'historique est effacé quand elle le retire.
import { join } from 'node:path'
import type { MesureVue, PeriodeMesure } from '@shared/contrat'
import type { Historique } from '@shared/schemas/mesure'
import { assembler, LIGNES_CONSEILLEES } from '../core/inventaire'
import { lireSkillMd } from '../core/skillmd'
import { cleProjet, conseiller, debutPeriode, lireQuotas, resumer, sansTrace, type Matiere } from '../core/mesure'
import { dossierApplicationClaude } from '../fs/claude-code'
import { lireJournaux } from '../fs/journaux'
import { lireTexte } from '../fs/lecture'
import type { Services } from './contexte'
import { releverDossier } from './inventaire'

const enCours = new WeakMap<Services, Promise<{ historique: Historique; illisibles: number }>>()

/** Une seule lecture à la fois : deux écrans qui demandent en même temps attendent la même. */
function actualiser(s: Services): Promise<{ historique: Historique; illisibles: number }> {
  let lecture = enCours.get(s)
  if (!lecture) {
    lecture = (async () => {
      const historique = s.mesure.get()
      const { change, illisibles } = await lireJournaux(s.poste.dossierClaude, historique, s.maintenant())
      if (change) await s.mesure.update(() => historique)
      return { historique, illisibles }
    })().finally(() => enCours.delete(s))
    enCours.set(s, lecture)
  }
  return lecture
}

async function json(chemin: string): Promise<unknown> {
  try {
    const texte = await lireTexte(chemin)
    return texte === null ? null : JSON.parse(texte.replace(/^﻿/, ''))
  } catch {
    return null
  }
}

async function lignes(chemin: string): Promise<number> {
  try {
    const texte = await lireTexte(chemin)
    return texte === null ? 0 : texte.replace(/\n$/, '').split('\n').length
  } catch {
    return 0
  }
}

export async function lireMesure(s: Services, { periode, projet }: { periode: PeriodeMesure; projet?: string }): Promise<MesureVue> {
  if (s.reglages.get().mesure !== true) return { accord: false }
  const { historique, illisibles } = await actualiser(s)
  // La personne a pu retirer son accord pendant une lecture longue
  if (s.reglages.get().mesure !== true) {
    await s.mesure.effacer()
    return { accord: false }
  }
  const maintenant = s.maintenant()
  const { partConversationsLongues, ...resume } = resumer(historique, { periode, projet, maintenant })

  const application = await dossierApplicationClaude(s.poste)
  const quotas = application ? lireQuotas(await json(join(application, 'plan-usage-history.json')), maintenant) : null

  // Fichiers de consignes des projets les plus gourmands : relus à chaque échange, leur longueur pèse
  const consignesLongues: Matiere['consignesLongues'] = []
  for (const p of resume.projets.filter((p) => p.chemin && (projet === undefined || p.cle === projet)).slice(0, 5)) {
    const n = await lignes(join(p.chemin, 'CLAUDE.md'))
    if (n <= LIGNES_CONSEILLEES) continue
    const requetes = Object.values(historique.requetes).filter((r) => r[0] >= debutPeriode(periode, maintenant) && cleProjet(historique.sessions[r[1]]?.projet ?? '') === p.cle).length
    consignesLongues.push({ projet: p.nom, lignes: n, requetes })
  }

  // « Sans trace » ne se juge que sur l'ensemble des projets : ce qui vaut partout sert peut-être ailleurs
  let dormants: ReturnType<typeof sansTrace> = []
  if (projet === undefined && resume.totaux.requetes > 0) {
    // Skills et connexions se lisent dans les fichiers : inutile de lancer Claude Code pour cet écran
    const releve = await releverDossier(s, 'aucun', { programmes: false })
    const inventaire = assembler(releve)
    const dossiers = new Map(releve.skills.map((k) => [lireSkillMd(k.texte).name ?? k.nomDossier, k.nomDossier]))
    dormants = sansTrace(
      [
        // Un skill en sommeil ne coûte déjà plus rien : le proposer à nouveau n'aurait pas de sens
        ...inventaire.skills.filter((k) => k.sommeil === 'actif' || k.sommeil === 'nom-seul').map((k) => ({ genre: 'skill' as const, nom: k.nom, autreNom: dossiers.get(k.nom) })),
        ...inventaire.connexions.filter((c) => c.etat === 'active').map((c) => ({ genre: 'connexion' as const, nom: c.nom }))
      ],
      historique,
      debutPeriode(periode, maintenant)
    )
  }

  return {
    accord: true,
    ...resume,
    luLe: maintenant.toISOString(),
    quotas,
    dormants,
    conseils: conseiller({ limitesAtteintes: resume.limitesAtteintes, partConversationsLongues, consignesLongues, sansTrace: dormants.length }),
    illisibles
  }
}

export async function accorderMesure(s: Services, accord: boolean): Promise<void> {
  await s.reglages.update((r) => ({ ...r, mesure: accord }))
  if (!accord) await s.mesure.effacer()
}
