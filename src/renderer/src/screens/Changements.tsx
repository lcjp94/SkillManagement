// Ce que « État des lieux » permet de changer : la liste de ce que l'application a fait (avec « Défaire »), le choix
// « où ? », et l'ajout d'une extension. Rien n'est modifié sans un geste de la personne.
import { Plus, Undo2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Bilan, ChangementVue, DossierInventaire, ExtensionProposee } from '@shared/contrat'
import { appeler, messageErreur, useDonnees } from '../api'
import { useGeste } from '../geste'
import { RetirerOutil } from './Outils'
import { LOCALE } from '../i18n'
import { Alerte, Btn, CaseCarte, Champ, Chargement, Dialogue, Donnee, Pastille, dateCourte, pluriel, useNotifs } from '../ui'
import { t } from '../i18n'

export const PRISE_EN_COMPTE = t('C’est pris en compte à la prochaine session de Claude Code.')

export type Ou = 'partout' | 'ici'

function intitule(c: ChangementVue): string {
  if (c.nature === 'connexion') return t('Connexion ajoutée')
  if (c.nature === 'outil') return t('Outil installé')
  if (c.nature === 'extension-installee') return t('Extension installée')
  if (c.nature === 'place-extensions') return t('Dossier d’extensions préparé')
  if (c.nature === 'extension-etat') return c.apres === false ? t('Extension désactivée') : t('Extension réactivée')
  return c.apres === null || c.apres === 'on' ? t('Skill réveillé') : 'Skill mis en sommeil'
}

const LIEUX = { partout: t('Tous vos projets'), ici: t('Ce dossier, pour vous seul'), equipe: t('Ce dossier, partagé') } as const
const nomCourt = (c: ChangementVue): string => (c.nature === 'extension-installee' || c.nature === 'extension-etat' ? c.nom.split('@')[0]! : c.nom)
/** Ce qui a été ajouté se retire ; un réglage se défait. */
const ajout = (c: ChangementVue): boolean => c.nature === 'extension-installee' || c.nature === 'connexion' || c.nature === 'outil' || c.nature === 'place-extensions'

function LigneChangement({ c, onDefaire, occupe }: { c: ChangementVue; onDefaire?: () => void; occupe: boolean }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
      <span className="min-w-0 flex-1">
        <span className="font-semibold break-words">
          {intitule(c)} : <Donnee>{nomCourt(c)}</Donnee>
        </span>
        <span className="block text-sm break-words text-doux">
          {LIEUX[c.portee]}
          {c.dossier && (
            <>
              {' '}
              (<Donnee>{c.dossier}</Donnee>)
            </>
          )}
          {t(', le {0}', dateCourte(c.le))}
        </span>
      </span>
      {c.etat === 'en-cours' && <Pastille ton="attention">{t('Interrompu : à vérifier')}</Pastille>}
      {c.etat === 'laisse' && <Pastille>{t('Modifié depuis : laissé tel quel')}</Pastille>}
      {onDefaire && c.nature === 'outil' && <RetirerOutil nom={c.nom} libelle={t('Retirer : {0} {1}', intitule(c), c.nom)} occupe={occupe} onConfirmer={onDefaire} />}
      {onDefaire && c.nature !== 'outil' && (
        <Btn petit onClick={onDefaire} occupe={occupe} aria-label={`${ajout(c) ? t('Retirer') : t('Défaire')} : ${intitule(c)} ${nomCourt(c)}`}>
          <Undo2 size={15} aria-hidden="true" />
          {ajout(c) ? t('Retirer') : t('Défaire')}
        </Btn>
      )}
    </li>
  )
}

export function JournalChangements({ liste, onChange }: { liste: ChangementVue[]; onChange: () => void }) {
  const { occupe, agir } = useGeste(onChange)
  const [confirmer, setConfirmer] = useState(false)
  const [laisses, setLaisses] = useState<Bilan['laisses']>([])
  const enPlace = liste.filter((c) => c.etat === 'fait' || c.etat === 'en-cours')
  const anciens = liste.filter((c) => c.etat === 'defait' || c.etat === 'laisse')
  if (liste.length === 0) return null

  const defaire = (cle: string, action: () => Promise<Bilan>) => {
    setLaisses([])
    return agir(cle, async () => {
      const bilan = await action()
      setLaisses(bilan.laisses)
      if (bilan.defaits > 0) return `${pluriel(bilan.defaits, t('changement défait'), t('changements défaits'))}. ${PRISE_EN_COMPTE}`
    })
  }

  return (
    <section aria-labelledby="titre-changements" className="carte flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titre-changements">{t('Ce que SkillManagement a changé')}</h2>
        {enPlace.length > 1 && (
          <Btn petit occupe={occupe === 'tout'} onClick={() => setConfirmer(true)}>
            {t('Tout défaire…')}
          </Btn>
        )}
      </div>
      {laisses.length > 0 && (
        <Alerte ton="attention" annonce>
          <ul>
            {laisses.map((l, i) => (
              <li key={i}>
                <Donnee>{l.nom.split('@')[0]}</Donnee> : {l.raison}
              </li>
            ))}
          </ul>
        </Alerte>
      )}
      {enPlace.length === 0 ? (
        <p>{t('Tout a été défait.')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-separateur">
          {enPlace.map((c) => (
            <LigneChangement key={c.id} c={c} occupe={occupe === c.id} onDefaire={() => void defaire(c.id, () => appeler('changements.defaire', { id: c.id }))} />
          ))}
        </ul>
      )}
      {anciens.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm">{t('Déjà défaits ou laissés ({0})', anciens.length)}</summary>
          <ul className="mt-2 flex flex-col divide-y divide-separateur">
            {anciens.map((c) => (
              <LigneChangement key={c.id} c={c} occupe={false} />
            ))}
          </ul>
        </details>
      )}
      <Dialogue
        ouvert={confirmer}
        titre={t('Tout défaire ?')}
        onFermer={() => setConfirmer(false)}
        pied={
          <>
            <Btn onClick={() => setConfirmer(false)}>{t('Annuler')}</Btn>
            <Btn
              ton="danger"
              onClick={() => {
                setConfirmer(false)
                void defaire('tout', () => appeler('changements.defaireTout'))
              }}
            >
              {t('Tout défaire')}
            </Btn>
          </>
        }
      >
        <p>
          {t('{0}, du plus récent au plus ancien. Les extensions, connexions et outils ajoutés depuis cet écran seront retirés. Ce que vous avez modifié vous-même entre-temps est laissé tel quel.', pluriel(enPlace.length, t('changement sera défait'), t('changements seront défaits')))}
        </p>
      </Dialogue>
    </section>
  )
}

/** « Dans ce dossier seulement, ou partout ? » : demandé quand les deux ont un sens. */
export function DialogueOu({ titre, verbe, onChoisir, onFermer }: { titre: string | null; verbe: string; onChoisir: (ou: Ou) => void; onFermer: () => void }) {
  const [ou, setOu] = useState<Ou>('ici')
  return (
    <Dialogue
      ouvert={titre !== null}
      titre={titre ?? ''}
      onFermer={onFermer}
      pied={
        <>
          <Btn onClick={onFermer}>{t('Annuler')}</Btn>
          <Btn ton="primaire" onClick={() => onChoisir(ou)}>
            {verbe}
          </Btn>
        </>
      }
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-semibold">{t('Où ?')}</legend>
        <CaseCarte type="radio" name="ou" checked={ou === 'ici'} onChange={() => setOu('ici')} titre={t('Dans ce dossier seulement')} description={t('Pour vous ; rien ne change pour vos autres projets.')} />
        <CaseCarte type="radio" name="ou" checked={ou === 'partout'} onChange={() => setOu('partout')} titre={t('Dans tous vos projets')} />
      </fieldset>
    </Dialogue>
  )
}

type Portee = 'partout' | 'ici' | 'equipe'

function Fiche({ e }: { e: ExtensionProposee }) {
  return (
    <>
      <Donnee>{e.description}</Donnee>
      <span className="block">
        {t('Code :')}{' '}<Donnee>{e.source}</Donnee>
        {e.version && (
          <>
            {' '}
            {t('· version')}{' '}<Donnee>{e.version}</Donnee>
          </>
        )}
        {e.installations !== null && t(' · installée {0} fois', e.installations.toLocaleString(LOCALE))}
      </span>
    </>
  )
}

function ListeProposee({ recherche, onChoisir }: { recherche: string; onChoisir: (e: ExtensionProposee) => void }) {
  const r = useDonnees('extensions.disponibles', { recherche })
  if (r.erreur) return <Alerte ton="erreur">{r.erreur}</Alerte>
  if (!r.donnees) return <Chargement texte={t('Lecture de la liste d’Anthropic…')} />
  return (
    <>
      <p role="status" className="text-sm text-doux">
        {r.donnees.total === 0
          ? t('Aucune extension ne correspond.')
          : r.donnees.total > r.donnees.entrees.length
            ? t('Les {0} plus installées sur {1} : précisez la recherche pour en voir d’autres.', r.donnees.entrees.length, r.donnees.total)
            : pluriel(r.donnees.total, 'extension', 'extensions')}
      </p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t('Extensions proposées')}</legend>
        {r.donnees.entrees.map((e) => (
          <CaseCarte
            key={e.id}
            type="radio"
            name="extension"
            checked={false}
            onChange={() => onChoisir(e)}
            titre={<Donnee>{e.nom}</Donnee>}
            description={<Fiche e={e} />}
          />
        ))}
      </fieldset>
    </>
  )
}

export function AjouterExtension({ dossier, onChange }: { dossier: DossierInventaire; onChange: () => void }) {
  const { toast } = useNotifs()
  const [ouvert, setOuvert] = useState(false)
  const [saisie, setSaisie] = useState('')
  const [recherche, setRecherche] = useState('')
  const [choisie, setChoisie] = useState<ExtensionProposee | null>(null)
  const [portee, setPortee] = useState<Portee>('partout')
  const [accord, setAccord] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    const attente = setTimeout(() => setRecherche(saisie), 300)
    return () => clearTimeout(attente)
  }, [saisie])

  const revenir = () => {
    setChoisie(null)
    setAccord(false)
    setErreur(null)
    setPortee('partout')
  }
  const fermer = () => {
    if (occupe) return
    setOuvert(false)
    revenir()
  }

  const installer = async () => {
    if (!choisie) return
    setOccupe(true)
    setErreur(null)
    try {
      await appeler('extensions.installer', { dossier, id: choisie.id, portee })
      toast(t('Extension installée. {0}', PRISE_EN_COMPTE))
      setOccupe(false)
      setOuvert(false)
      revenir()
      onChange()
    } catch (e) {
      setErreur(messageErreur(e))
      setOccupe(false)
      onChange()
    }
  }

  return (
    <>
      <div>
        <Btn petit onClick={() => setOuvert(true)}>
          <Plus size={15} aria-hidden="true" />
          {t('Ajouter une extension…')}
        </Btn>
      </div>
      <Dialogue
        ouvert={ouvert}
        titre={t('Ajouter une extension')}
        onFermer={fermer}
        pied={
          <>
            <Btn onClick={fermer} disabled={occupe}>
              {t('Annuler')}
            </Btn>
            {choisie && (
              <>
                <Btn onClick={revenir} disabled={occupe}>
                  {t('Retour à la liste')}
                </Btn>
                <Btn ton="primaire" onClick={() => void installer()} occupe={occupe} disabled={!accord}>
                  {t('Installer')}
                </Btn>
              </>
            )}
          </>
        }
      >
        {choisie ? (
          <div className="flex flex-col gap-3">
            <div>
              <h3 className="font-semibold">
                <Donnee>{choisie.nom}</Donnee>
              </h3>
              <p className="text-sm break-words text-doux">
                <Fiche e={choisie} />
              </p>
            </div>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 font-semibold">{t('Où ?')}</legend>
              <CaseCarte type="radio" name="portee" checked={portee === 'partout'} onChange={() => setPortee('partout')} titre={t('Dans tous vos projets')} />
              {dossier !== 'aucun' && (
                <>
                  <CaseCarte type="radio" name="portee" checked={portee === 'ici'} onChange={() => setPortee('ici')} titre={t('Dans ce dossier, pour vous seul')} />
                  <CaseCarte type="radio" name="portee" checked={portee === 'equipe'} onChange={() => setPortee('equipe')} titre={t('Dans ce dossier, partagé avec l’équipe')} />
                </>
              )}
            </fieldset>
            <Alerte ton="attention">
              {t('Une extension peut lancer des programmes sur votre ordinateur avec vos droits, et Claude Code peut la mettre à jour tout seul. SkillManagement ne vérifie pas son contenu.')}
            </Alerte>
            <CaseCarte type="checkbox" checked={accord} onChange={setAccord} titre={t('Je fais confiance à l’éditeur de cette extension')} />
            {erreur && (
              <Alerte ton="erreur" annonce>
                {erreur}
              </Alerte>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <Champ libelle={t('Rechercher')} aide={t('Les descriptions sont en anglais : cherchez par exemple « design », « review » ou le nom d’un service.')}>
              {(c) => <input {...c} type="search" className="champ" value={saisie} onChange={(e) => setSaisie(e.target.value)} />}
            </Champ>
            {ouvert && <ListeProposee recherche={recherche} onChoisir={setChoisie} />}
          </div>
        )}
      </Dialogue>
    </>
  )
}
