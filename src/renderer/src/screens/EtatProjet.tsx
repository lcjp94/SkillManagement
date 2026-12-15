// L'état d'un projet en une pastille, le même sur la carte et sur la fiche.
import type { EtatProjet } from '@shared/contrat'
import { Pastille } from '../ui'
import { t } from '../i18n'

export function PastilleEtatProjet({ etat }: { etat: EtatProjet }) {
  if (etat.type === 'jamais') return <Pastille>{t('Jamais appliqué')}</Pastille>
  if (etat.type === 'a-jour') return <Pastille ton="ok">{t('À jour')}</Pastille>
  if (etat.misesAJour === 0) return <Pastille ton="attention">{t('{0} à installer', etat.nombre)}</Pastille>
  if (etat.misesAJour === etat.nombre) return <Pastille ton="attention">{t('{0} à mettre à jour', etat.misesAJour)}</Pastille>
  return <Pastille ton="attention">{t('{0} à installer, dont {1} à mettre à jour', etat.nombre, etat.misesAJour)}</Pastille>
}
