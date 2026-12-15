// « Tout retirer » : ce que l'application a posé pour un projet, après confirmation, avec le compte rendu.
import { useState } from 'react'
import type { FicheProjet, Sortie } from '@shared/contrat'
import { appeler, messageErreur, useDonnees } from '../api'
import { Alerte, Btn, Chargement, Dialogue, Donnee, pluriel } from '../ui'
import { t } from '../i18n'

type Bilan = Sortie<'assistant.retirer'>

function Liste({ titre, entrees }: { titre: string; entrees: string[] }) {
  if (entrees.length === 0) return null
  return (
    <div>
      <h3 className="font-semibold">{titre}</h3>
      <ul className="list-disc pl-5 text-sm break-words">
        {entrees.map((e, i) => (
          <li key={i}>
            <Donnee>{e}</Donnee>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function DialogueToutRetirer({ fiche, ouvert, onFermer, onRetire }: { fiche: FicheProjet; ouvert: boolean; onFermer: () => void; onRetire: () => void }) {
  const etat = useDonnees('assistant.etat', { projetId: fiche.projet.id }, ouvert)
  const [bilan, setBilan] = useState<Bilan | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)

  const ajouts = etat.donnees?.elements.filter((e) => e.parNous && e.present) ?? []
  const skills = fiche.deploiements.reduce((n, d) => n + d.installes.length, 0)
  const arborescence = fiche.arborescence.installee !== null
  const rien = etat.donnees !== null && ajouts.length === 0 && skills === 0 && !arborescence

  const fermer = () => {
    if (occupe) return
    setBilan(null)
    setErreur(null)
    onFermer()
  }
  const retirer = async () => {
    setOccupe(true)
    setErreur(null)
    try {
      setBilan(await appeler('assistant.retirer', { projetId: fiche.projet.id }))
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setOccupe(false)
      onRetire()
    }
  }

  return (
    <Dialogue
      ouvert={ouvert}
      titre={t('Tout retirer ?')}
      onFermer={fermer}
      pied={
        bilan ? (
          <Btn ton="primaire" onClick={fermer}>
            {t('Terminé')}
          </Btn>
        ) : (
          <>
            <Btn onClick={fermer} disabled={occupe}>
              {t('Annuler')}
            </Btn>
            <Btn ton="danger" onClick={() => void retirer()} occupe={occupe} disabled={etat.donnees === null || rien}>
              {t('Retirer')}
            </Btn>
          </>
        )
      }
    >
      <div className="flex flex-col gap-3">
        {bilan ? (
          <div role="status" className="flex flex-col gap-3">
            {bilan.retires.length === 0 && bilan.conserves.length === 0 && <p>{t('Il n’y avait rien à retirer.')}</p>}
            <Liste titre={t('Retiré')} entrees={bilan.retires} />
            <Liste titre={t('Conservé')} entrees={bilan.conserves.map((c) => `${c.nom} : ${c.raison}`)} />
            <Liste titre={t('À faire à la main')} entrees={bilan.aFaire} />
          </div>
        ) : !etat.donnees ? (
          etat.erreur ? <Alerte ton="erreur">{etat.erreur}</Alerte> : <Chargement texte={t('Lecture de ce qui a été posé…')} />
        ) : rien ? (
          <p>{t('L’application n’a rien posé qui soit encore en place pour ce projet.')}</p>
        ) : (
          <>
            <p>{t('Ce que SkillManagement a posé pour ce projet va être retiré :')}</p>
            <ul className="list-disc pl-5">
              {skills > 0 && <li>{pluriel(skills, t('skill installé'), t('skills installés'))}</li>}
              {arborescence && <li>{t('les dossiers créés et restés vides')}</li>}
              {ajouts.map((e) => (
                <li key={`${e.genre}:${e.id}`}>
                  {e.genre === 'outil' ? t('désinstallation de ') : 'connexion '}
                  <Donnee>{e.nom}</Donnee>
                </li>
              ))}
            </ul>
            <p className="text-sm text-doux">{t('Ce que vous avez modifié, ou ce dont un autre projet se sert, est conservé et signalé. Windows peut vous demander une autorisation.')}</p>
          </>
        )}
        {erreur && (
          <Alerte ton="erreur" annonce>
            {erreur}
          </Alerte>
        )}
      </div>
    </Dialogue>
  )
}
