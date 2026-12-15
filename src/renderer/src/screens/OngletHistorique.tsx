import { useDonnees } from '../api'
import { Alerte, Chargement, Donnee, Pastille, dateCourte, pluriel } from '../ui'
import { t } from '../i18n'

export function OngletHistorique({ projetId }: { projetId: string }) {
  const { donnees, erreur, chargement } = useDonnees('deploiement.historique', { projetId })
  if (erreur) {
    return (
      <Alerte ton="erreur" annonce>
        {erreur}
      </Alerte>
    )
  }
  if (chargement && !donnees) return <Chargement />
  if (!donnees || donnees.length === 0) return <p className="text-doux">{t('Rien n’a encore été écrit sur votre disque pour ce projet.')}</p>
  return (
    <ul className="flex flex-col gap-3">
      {donnees.map((h) => (
        <li key={h.id} className="carte flex flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">
              {h.libelleCible} · {dateCourte(h.creeLe)}
            </p>
            {h.etat === 'annule' ? <Pastille ton="attention">{t('Annulée')}</Pastille> : h.etat === 'en-cours' ? <Pastille ton="erreur">{t('Interrompue')}</Pastille> : h.retires > 0 && h.retires >= h.nbSkills ? <Pastille>{t('Retirée')}</Pastille> : <Pastille ton="ok">{t('Installée')}</Pastille>}
          </div>
          <p className="text-sm text-doux">
            {pluriel(h.nbFichiers, t('fichier écrit'), t('fichiers écrits'))}
            {h.nbSkills > 0 && ` · ${pluriel(h.nbSkills, 'skill', 'skills')}`}
            {h.retires > 0 && h.etat === 'termine' && ` · ${pluriel(h.retires, t('retiré depuis'), t('retirés depuis'))}`}
          </p>
          <p className="text-sm text-doux">
            {t('Dossier :')}{' '}<Donnee>{h.dossier}</Donnee>
          </p>
          {h.annuleLe && <p className="text-sm text-doux">{t('Annulée le {0}.', dateCourte(h.annuleLe))}</p>}
        </li>
      ))}
    </ul>
  )
}
