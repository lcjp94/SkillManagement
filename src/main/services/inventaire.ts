// État des lieux : choisit le dossier examiné, relève, assemble.
import type { DossierInventaire, InventaireVue } from '@shared/contrat'
import { assembler, type Releve } from '../core/inventaire'
import { posteAJour } from '../fs/claude-code'
import { relever } from '../fs/inventaire'
import { verifierRacine } from '../fs/perimetre'
import { listerInstalles } from '../fs/retrait'
import { ErreurUtilisateur, type Services } from './contexte'

export async function dossierDemande(s: Services, demande: DossierInventaire): Promise<string | null> {
  if (demande === 'aucun') return null
  if (demande === 'choisi') return s.dossierInventaire.chemin
  const projet = s.etat.get().projects.find((p) => p.id === demande.projetId)
  if (!projet) throw new ErreurUtilisateur('Ce projet n’existe pas.')
  const dossier = projet.dossiers['claude-code']
  if (!dossier) throw new ErreurUtilisateur('Ce projet n’a pas encore de dossier pour Claude Code : choisissez-en un.')
  return verifierRacine(dossier, s.ctx.env)
}

export async function releverDossier(s: Services, demande: DossierInventaire, { programmes = true } = {}): Promise<Releve> {
  const dossier = await dossierDemande(s, demande)
  const poses = async (portee: 'projet' | 'global'): Promise<string[]> =>
    (await listerInstalles(s.ctx, { racine: dossier ?? '', portee, cible: 'claude-code' })).map((i) => i.slug)
  return relever({
    poste: await posteAJour(s.poste, s.lancer),
    dossier,
    lancer: s.lancer,
    programmes,
    maintenant: s.maintenant,
    poses: { partout: await poses('global'), equipe: dossier === null ? [] : await poses('projet') }
  })
}

export async function lireInventaire(s: Services, demande: DossierInventaire, options: { programmes?: boolean } = {}): Promise<InventaireVue> {
  return assembler(await releverDossier(s, demande, options))
}

/** Sélecteur natif ; le dossier est vérifié comme pour une installation, puis gardé en mémoire. */
export async function choisirDossierInventaire(s: Services): Promise<boolean> {
  const choisi = await s.dialogues.choisirDossier()
  if (choisi === null) return false
  s.dossierInventaire.chemin = await verifierRacine(choisi, s.ctx.env)
  return true
}
