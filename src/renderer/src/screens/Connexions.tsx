// Connexions à des services : en ajouter une depuis la liste vérifiée (ou par son adresse), puis voir si elle répond.
// Rien ne démarre ni ne s'écrit sans un geste de la personne.
import { Plus } from 'lucide-react'
import { useState } from 'react'
import type { ConnexionProposee, DossierInventaire, EtatVerification } from '@shared/contrat'
import { appeler, messageErreur, useDonnees } from '../api'
import { Alerte, Btn, CaseCarte, Champ, Chargement, Dialogue, Donnee, dateJour, useNotifs } from '../ui'
import { PRISE_EN_COMPTE } from './Changements'
import { t } from '../i18n'

export type Portee = 'partout' | 'ici' | 'equipe'

export const VERIFICATIONS: Record<EtatVerification, { libelle: string; ton: 'ok' | 'attention' | 'erreur' | 'neutre' }> = {
  repond: { libelle: t('Elle répond'), ton: 'ok' },
  'compte-a-connecter': { libelle: t('Compte à connecter'), ton: 'attention' },
  'en-panne': { libelle: t('Elle ne répond pas'), ton: 'erreur' },
  'a-approuver': { libelle: t('En attente de votre accord'), ton: 'attention' },
  'non-verifie': { libelle: t('Non vérifiée'), ton: 'neutre' }
}

/** Ce que la personne doit faire ensuite, selon la réponse. */
export function SuiteVerification({ etat, nom }: { etat: EtatVerification; nom: string }) {
  switch (etat) {
    case 'repond':
      return <Alerte ton="ok">{t('La connexion répond.')}</Alerte>
    case 'compte-a-connecter':
      return (
        <Alerte ton="attention">
          {t('Il reste à vous connecter à votre compte : dans Claude Code, tapez')}{' '}<Donnee>/mcp</Donnee>{t(', choisissez «')}{' '}<Donnee>{nom}</Donnee>{' '}{t('» et suivez la page qui s’ouvre. Revenez ensuite cliquer sur « Vérifier ».')}
        </Alerte>
      )
    case 'en-panne':
      return <Alerte ton="erreur">{t('La connexion ne répond pas. Vérifiez votre accès à internet, puis réessayez.')}</Alerte>
    case 'a-approuver':
      return <Alerte ton="attention">{t('Claude Code attend votre accord : ouvrez-le dans ce dossier et acceptez cette connexion, puis cliquez sur « Vérifier ».')}</Alerte>
    case 'non-verifie':
      return <Alerte ton="attention">{t('Claude Code ne l’a pas vérifiée. Ouvrez-le une fois dans ce dossier, puis réessayez.')}</Alerte>
  }
}

type Choix = ConnexionProposee | 'adresse'

interface Ajoutee {
  nom: string
  portee: Portee
  /** null tant que la vérification n'a pas répondu. */
  etat: EtatVerification | null
  erreur: string | null
}

function Liste({ dossier, onChoisir }: { dossier: DossierInventaire; onChoisir: (c: Choix) => void }) {
  const r = useDonnees('connexions.proposees', { dossier })
  if (r.erreur) return <Alerte ton="erreur">{r.erreur}</Alerte>
  if (!r.donnees) return <Chargement texte={t('Lecture de la liste…')} />
  return (
    <>
      <p className="text-sm text-doux">{t('Une liste courte, comparée aux pages des éditeurs le {0}.', dateJour(r.donnees.verifieLe))}</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t('Connexions proposées')}</legend>
        {r.donnees.entrees.map((e) => (
          <CaseCarte
            key={e.id}
            type="radio"
            name="connexion"
            checked={false}
            disabled={e.dejaLa}
            onChange={() => onChoisir(e)}
            titre={<Donnee>{e.nom}</Donnee>}
            description={
              <>
                {e.description}
                <span className="block">
                  {t('Éditeur :')}{' '}<Donnee>{e.editeur}</Donnee> · {e.compte ? t('demande votre compte') : t('sans compte')}
                  {e.dejaLa && t(' · déjà là')}
                </span>
              </>
            }
          />
        ))}
      </fieldset>
      <div>
        <Btn petit ton="discret" onClick={() => onChoisir('adresse')}>
          {t('Un autre service, par son adresse…')}
        </Btn>
      </div>
    </>
  )
}

export function AjouterConnexion({ dossier, onChange }: { dossier: DossierInventaire; onChange: () => void }) {
  const { toast } = useNotifs()
  const [ouvert, setOuvert] = useState(false)
  const [choix, setChoix] = useState<Choix | null>(null)
  const [nom, setNom] = useState('')
  const [adresse, setAdresse] = useState('')
  const [portee, setPortee] = useState<Portee>('partout')
  const [accord, setAccord] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [ajoutee, setAjoutee] = useState<Ajoutee | null>(null)

  const revenir = () => {
    setChoix(null)
    setAccord(false)
    setErreur(null)
    setPortee('partout')
    setNom('')
    setAdresse('')
  }
  const fermer = () => {
    if (occupe) return
    setOuvert(false)
    setAjoutee(null)
    revenir()
  }

  const verifier = async (a: Ajoutee) => {
    setAjoutee({ ...a, etat: null, erreur: null })
    try {
      const { etat } = await appeler('connexions.verifier', { dossier, nom: a.nom, portee: a.portee })
      setAjoutee({ ...a, etat, erreur: null })
    } catch (e) {
      setAjoutee({ ...a, etat: null, erreur: messageErreur(e) })
    }
  }

  const ajouter = async () => {
    if (!choix) return
    setOccupe(true)
    setErreur(null)
    try {
      const r = await appeler('connexions.ajouter', { dossier, portee, choix: choix === 'adresse' ? { nom: nom.trim(), adresse: adresse.trim() } : { id: choix.id } })
      toast(t('Connexion ajoutée. {0}', PRISE_EN_COMPTE))
      setOccupe(false)
      onChange()
      await verifier({ nom: r.nom, portee, etat: null, erreur: null })
    } catch (e) {
      setErreur(messageErreur(e))
      setOccupe(false)
      onChange()
    }
  }

  const complet = accord && (choix !== 'adresse' || (nom.trim() !== '' && adresse.trim() !== ''))
  const fiche = choix !== null && choix !== 'adresse' ? choix : null

  return (
    <>
      <div>
        <Btn petit onClick={() => setOuvert(true)}>
          <Plus size={15} aria-hidden="true" />
          {t('Ajouter une connexion…')}
        </Btn>
      </div>
      <Dialogue
        ouvert={ouvert}
        titre={t('Ajouter une connexion')}
        onFermer={fermer}
        pied={
          ajoutee ? (
            <>
              {ajoutee.etat !== 'repond' && (
                <Btn onClick={() => void verifier(ajoutee)} occupe={ajoutee.etat === null && ajoutee.erreur === null}>
                  {t('Vérifier à nouveau')}
                </Btn>
              )}
              <Btn ton="primaire" onClick={fermer}>
                {t('Terminé')}
              </Btn>
            </>
          ) : (
            <>
              <Btn onClick={fermer} disabled={occupe}>
                {t('Annuler')}
              </Btn>
              {choix !== null && (
                <>
                  <Btn onClick={revenir} disabled={occupe}>
                    {t('Retour à la liste')}
                  </Btn>
                  <Btn ton="primaire" onClick={() => void ajouter()} occupe={occupe} disabled={!complet}>
                    {t('Ajouter')}
                  </Btn>
                </>
              )}
            </>
          )
        }
      >
        {ajoutee ? (
          <div className="flex flex-col gap-3">
            <p>
              {t('La connexion «')}{' '}<Donnee>{ajoutee.nom}</Donnee>{' '}{t('» est ajoutée.')}
            </p>
            {ajoutee.erreur ? (
              <Alerte ton="erreur" annonce>
                {ajoutee.erreur}
              </Alerte>
            ) : ajoutee.etat === null ? (
              <Chargement texte={t('Vérification qu’elle répond…')} />
            ) : (
              <div role="status">
                <SuiteVerification etat={ajoutee.etat} nom={ajoutee.nom} />
              </div>
            )}
          </div>
        ) : choix === null ? (
          <div className="flex flex-col gap-3">{ouvert && <Liste dossier={dossier} onChoisir={setChoix} />}</div>
        ) : (
          <div className="flex flex-col gap-3">
            {fiche ? (
              <div>
                <h3 className="font-semibold">
                  <Donnee>{fiche.nom}</Donnee>
                </h3>
                <p className="text-sm break-words text-doux">
                  {fiche.description}
                  <span className="block">
                    {t('Éditeur :')}{' '}<Donnee>{fiche.editeur}</Donnee> · {fiche.enLigne ? 'service en ligne' : t('programme de l’ordinateur')} : <Donnee>{fiche.destination}</Donnee>
                  </span>
                  {fiche.remarque && <span className="block">{fiche.remarque}</span>}
                </p>
                <a href={fiche.documentation} target="_blank" rel="noopener noreferrer" className="text-sm">
                  {t('Page de l’éditeur')}
                </a>
              </div>
            ) : (
              <>
                <Champ libelle={t('Nom')} aide={t('Court, en minuscules : par exemple « mon-service ».')}>
                  {(c) => <input {...c} className="champ" value={nom} onChange={(e) => setNom(e.target.value)} />}
                </Champ>
                <Champ libelle={t('Adresse du service')} aide={t('Celle donnée par le service, qui commence par https://. Sans clé ni code personnel dedans.')}>
                  {(c) => <input {...c} type="url" className="champ" value={adresse} onChange={(e) => setAdresse(e.target.value)} placeholder={t('https://…')} />}
                </Champ>
              </>
            )}
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 font-semibold">{t('Où ?')}</legend>
              <CaseCarte type="radio" name="portee-connexion" checked={portee === 'partout'} onChange={() => setPortee('partout')} titre={t('Dans tous vos projets')} />
              {dossier !== 'aucun' && (
                <>
                  <CaseCarte type="radio" name="portee-connexion" checked={portee === 'ici'} onChange={() => setPortee('ici')} titre={t('Dans ce dossier, pour vous seul')} />
                  <CaseCarte type="radio" name="portee-connexion" checked={portee === 'equipe'} onChange={() => setPortee('equipe')} titre={t('Dans ce dossier, partagé avec l’équipe')} />
                </>
              )}
            </fieldset>
            <Alerte ton="attention">
              {t('{0} SkillManagement ne vérifie pas ce qu’il fait.', fiche && !fiche.enLigne ? t('Ce programme s’exécute sur votre ordinateur avec vos droits.') : t('Ce service recevra ce que votre assistant lui envoie, et ce qu’il renvoie guidera ses réponses.'))}
            </Alerte>
            <CaseCarte type="checkbox" checked={accord} onChange={setAccord} titre={t('Je fais confiance à cet éditeur')} />
            {erreur && (
              <Alerte ton="erreur" annonce>
                {erreur}
              </Alerte>
            )}
          </div>
        )}
      </Dialogue>
    </>
  )
}
