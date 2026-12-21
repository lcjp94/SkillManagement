// Installer ou retirer une équipe en une fois : un aperçu de tout ce qui sera posé, l'accord pour les équipes qui ont une
// mise en garde, puis un bilan élément par élément. Seuls les outils se posent ici ; les skills se choisissent à part.
import { useState } from 'react'
import type { ApercuEquipe, Sortie } from '@shared/contrat'
import { appeler, messageErreur, useDonnees } from '../api'
import { Alerte, Btn, Chargement, Dialogue, Donnee, Pastille, useNotifs } from '../ui'
import { t } from '../i18n'

type Etape = ApercuEquipe['etapes'][number]
type Pose = Sortie<'equipes.installer'>

function EtatEtape({ e }: { e: Etape }) {
  if (e.etat === 'pose') return <Pastille ton="ok">{e.action === 'skills' ? t('Importés : {0}', e.importes) : t('Posé pour cette équipe')}</Pastille>
  if (e.etat === 'deja-la') return <Pastille>{t('Déjà là : laissé tel quel')}</Pastille>
  if (e.etat === 'a-poser') return <Pastille ton="info">{e.action === 'skills' ? t('À choisir') : t('Sera posé')}</Pastille>
  return <Pastille>{e.action === 'a-decider' ? t('Choix en attente') : t('Pas posé par ce bouton')}</Pastille>
}

function Apercu({ v, accord, onAccord, projetId, onProjet }: { v: ApercuEquipe; accord: boolean; onAccord: (b: boolean) => void; projetId: string; onProjet: (id: string) => void }) {
  const projets = useDonnees('projets.liste', {})
  // Seul un projet qui a un dossier pour Claude Code peut recevoir une connexion
  const choix = (projets.donnees ?? []).filter((p) => p.projet.dossiers['claude-code'] !== undefined)
  const avecConnexion = v.etapes.some((e) => e.action === 'connexion' && e.etat !== 'pas-ici')
  return (
    <div className="flex flex-col gap-4">
      <p>
        {v.aPoser > 0
          ? t('Seuls les programmes et les connexions à des services se posent en un geste. Chacun est posé à une version précise, noté dans le journal des changements, et vous pourrez retirer toute l’équipe d’un clic.')
          : t('Rien ne peut être posé en un geste pour cette équipe : ce qui peut l’être est déjà là, ou se choisit ou s’installe autrement.')}
      </p>
      {v.avant.length > 0 && v.aPoser > 0 && (
        <Alerte ton="info">
          <p>{t('Il faut d’abord poser :')}</p>
          <ul className="ml-5 list-disc">
            {v.avant.map((a) => (
              <li key={a}>
                <Donnee>{a}</Donnee>
              </li>
            ))}
          </ul>
        </Alerte>
      )}
      {avecConnexion && (
        <div className="flex flex-col gap-1">
          <label htmlFor="projet-connexions" className="font-semibold">
            {t('Projet qui reçoit les connexions')}
          </label>
          <select id="projet-connexions" className="champ" value={projetId} onChange={(e) => onProjet(e.target.value)}>
            <option value="">{t('Aucun : les connexions ne seront pas posées')}</option>
            {choix.map((p) => (
              <option key={p.projet.id} value={p.projet.id}>
                {p.projet.nom}
              </option>
            ))}
          </select>
          <p className="text-sm text-doux">{t('Une connexion est ajoutée pour vous seul, dans le dossier de ce projet : jamais pour tous vos projets.')}</p>
        </div>
      )}
      {/* Focalisable : la fenêtre défile, et un défilement doit pouvoir se faire au clavier */}
      <ul className="flex flex-col gap-2" tabIndex={0} aria-label={t('Éléments de l’équipe')}>
        {v.etapes.map((e) => (
          <li key={`${e.membre}-${e.action}`} className="flex flex-col gap-1 rounded-xl border border-separateur px-3 py-2">
            <span className="flex flex-wrap items-center gap-2">
              <Donnee>{e.nom}</Donnee>
              <EtatEtape e={e} />
            </span>
            {e.detail !== null && (
              <span className="text-sm text-doux">
                {e.action === 'outil' || e.action === 'connexion' ? <Donnee>{e.detail}</Donnee> : e.detail}
              </span>
            )}
            {e.cles.map((c) => (
              <span key={c.nom} className="flex flex-wrap items-center gap-2 text-sm">
                {t('Clé lue dans la variable')} <Donnee>{c.nom}</Donnee>
                <Pastille ton={c.definie ? 'ok' : 'attention'}>{c.definie ? t('Définie') : t('À définir')}</Pastille>
              </span>
            ))}
            {e.cles.some((c) => !c.definie) && (
              <details className="text-sm">
                <summary>{t('Comment définir une clé')}</summary>
                <p className="mt-1">{t('Dans Windows, cherchez « variables d’environnement », ouvrez « Modifier les variables d’environnement pour votre compte », ajoutez une variable à ce nom avec votre clé comme valeur, puis relancez cette application. La clé n’est jamais saisie ni lue ici : seule sa présence est vérifiée.')}</p>
              </details>
            )}
            {e.manque !== null && (
              <span className="text-sm text-doux">
                {t('Demande d’abord :')} <Donnee>{e.manque}</Donnee>
              </span>
            )}
          </li>
        ))}
      </ul>
      {v.avertissement !== null && (
        <>
          <Alerte ton="attention">
            <p className="font-semibold">{t('À lire avant de vous en servir')}</p>
            <p>{v.avertissement}</p>
          </Alerte>
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1 size-4" checked={accord} onChange={(e) => onAccord(e.target.checked)} />
            {t('J’ai lu cette mise en garde.')}
          </label>
        </>
      )}
    </div>
  )
}

function BilanPose({ r }: { r: Pose }) {
  const TON = { pose: 'ok', 'deja-la': 'neutre', echec: 'erreur', saute: 'attention' } as const
  const LIBELLE = { pose: t('Posé'), 'deja-la': t('Déjà là'), echec: t('Non posé'), saute: t('Pas tenté') } as const
  return (
    <ul className="flex flex-col gap-2" role="status">
      {r.resultats.map((x) => (
        <li key={x.nom} className="flex flex-col gap-1 rounded-xl border border-separateur px-3 py-2">
          <span className="flex flex-wrap items-center gap-2">
            <Donnee>{x.nom}</Donnee>
            <Pastille ton={TON[x.issue]}>{LIBELLE[x.issue]}</Pastille>
          </span>
          {x.message !== null && <span className="text-sm">{x.message}</span>}
        </li>
      ))}
    </ul>
  )
}

export function InstallerEquipe({ equipe, nom, onChange }: { equipe: ApercuEquipe['equipe']; nom: string; onChange: () => void }) {
  const [ouvert, setOuvert] = useState(false)
  const [accord, setAccord] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [bilan, setBilan] = useState<Pose | null>(null)
  const [projetId, setProjetId] = useState('')
  const r = useDonnees('equipes.apercu', { equipe, ...(projetId !== '' ? { projetId } : {}) }, ouvert && bilan === null)
  const { toast } = useNotifs()
  const fermer = () => {
    if (occupe) return
    setOuvert(false)
    setBilan(null)
    setAccord(false)
    setProjetId('')
    setErreur(null)
  }
  const installer = async () => {
    setOccupe(true)
    setErreur(null)
    try {
      setBilan(await appeler('equipes.installer', { equipe, accord, ...(projetId !== '' ? { projetId } : {}) }))
      toast(t('Équipe installée.'))
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setOccupe(false)
      onChange()
    }
  }
  const v = r.donnees
  const peut = v !== null && v.aPoser > 0 && (v.avertissement === null || accord)
  return (
    <>
      <Btn petit onClick={() => setOuvert(true)} aria-label={t('Installer l’équipe {0}', nom)}>
        {t('Installer l’équipe…')}
      </Btn>
      <Dialogue
        ouvert={ouvert}
        titre={t('Installer {0}', nom)}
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
              <Btn ton="primaire" occupe={occupe} disabled={!peut} onClick={() => void installer()}>
                {t('Poser ce qui peut l’être')}
              </Btn>
            </>
          )
        }
      >
        {bilan ? (
          <BilanPose r={bilan} />
        ) : (
          <div className="flex flex-col gap-3">
            {r.erreur && <Alerte ton="erreur">{r.erreur}</Alerte>}
            {!v && !r.erreur && <Chargement texte={t('Lecture de ce qui est déjà sur votre ordinateur…')} />}
            {v && <Apercu v={v} accord={accord} onAccord={setAccord} projetId={projetId} onProjet={setProjetId} />}
            {erreur && <Alerte ton="erreur" annonce>{erreur}</Alerte>}
          </div>
        )}
      </Dialogue>
    </>
  )
}

export function RetirerEquipe({ equipe, nom, retirables, onChange }: { equipe: ApercuEquipe['equipe']; nom: string; retirables: number; onChange: () => void }) {
  const [ouvert, setOuvert] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [bilan, setBilan] = useState<Sortie<'equipes.retirer'> | null>(null)
  const { toast } = useNotifs()
  const fermer = () => {
    if (occupe) return
    setOuvert(false)
    setBilan(null)
    setErreur(null)
  }
  const retirer = async () => {
    setOccupe(true)
    setErreur(null)
    try {
      setBilan(await appeler('equipes.retirer', { equipe }))
      toast(t('Équipe retirée.'))
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setOccupe(false)
      onChange()
    }
  }
  return (
    <>
      <Btn petit onClick={() => setOuvert(true)} aria-label={t('Retirer l’équipe {0}', nom)}>
        {t('Retirer l’équipe…')}
      </Btn>
      <Dialogue
        ouvert={ouvert}
        titre={t('Retirer {0}', nom)}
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
              <Btn ton="danger" occupe={occupe} onClick={() => void retirer()}>
                {t('Retirer')}
              </Btn>
            </>
          )
        }
      >
        {bilan ? (
          <div className="flex flex-col gap-3" role="status">
            <p className="font-semibold">{t('Retirés : {0}', bilan.defaits)}</p>
            {bilan.laisses.length > 0 && (
              <Alerte ton="attention">
                <p className="font-semibold">{t('Laissés en place ({0}) :', bilan.laisses.length)}</p>
                <ul className="ml-5 list-disc">
                  {bilan.laisses.map((x) => (
                    <li key={x.nom}>
                      <Donnee>{x.nom}</Donnee> : {x.raison}
                    </li>
                  ))}
                </ul>
              </Alerte>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p>{t('Cela retire ce que l’application a posé pour cette équipe : {0} éléments (programmes et skills de la bibliothèque), du plus récent au plus ancien.', retirables)}</p>
            <p>{t('Ce qui était déjà sur votre ordinateur, ce que vous avez posé vous-même et ce qu’une autre équipe utilise encore ne sont pas touchés. Un skill choisi dans un projet reste en place.')}</p>
            {erreur && <Alerte ton="erreur" annonce>{erreur}</Alerte>}
          </div>
        )}
      </Dialogue>
    </>
  )
}
