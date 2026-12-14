// Outils de l'ordinateur : en ajouter un depuis la liste vérifiée, et retirer ceux que l'application a installés.
// Rien n'est installé sans que la personne ait accepté la licence ; rien n'est retiré sans confirmation.
import { Plus, Undo2 } from 'lucide-react'
import { useState } from 'react'
import type { OutilPropose, Sortie } from '@shared/contrat'
import { appeler, messageErreur, useDonnees } from '../api'
import { Alerte, Btn, CaseCarte, Chargement, Dialogue, Donnee, dateJour, useNotifs } from '../ui'

const VOIES = { winget: 'l’installateur de Windows', npm: 'l’installateur de Node.js' } as const

/** Désinstaller un programme ne s'annule pas d'un clic : la personne le confirme. */
export function RetirerOutil({ nom, libelle, occupe, onConfirmer }: { nom: string; libelle: string; occupe: boolean; onConfirmer: () => void }) {
  const [ouvert, setOuvert] = useState(false)
  return (
    <>
      <Btn petit occupe={occupe} onClick={() => setOuvert(true)} aria-label={libelle}>
        <Undo2 size={15} aria-hidden="true" />
        Retirer
      </Btn>
      <Dialogue
        ouvert={ouvert}
        titre={`Retirer ${nom} ?`}
        onFermer={() => setOuvert(false)}
        pied={
          <>
            <Btn onClick={() => setOuvert(false)}>Annuler</Btn>
            <Btn
              ton="danger"
              onClick={() => {
                setOuvert(false)
                onConfirmer()
              }}
            >
              Désinstaller
            </Btn>
          </>
        }
      >
        <p>
          Ce programme a été installé par SkillManagement : il sera désinstallé de votre ordinateur. Vos réglages et la liaison avec votre compte peuvent y rester. La trace que son installation a
          laissée dans les réglages de Windows est enlevée. Windows peut vous demander une autorisation.
        </p>
      </Dialogue>
    </>
  )
}

function Liste({ onChoisir }: { onChoisir: (o: OutilPropose) => void }) {
  const r = useDonnees('outils.proposes')
  if (r.erreur) return <Alerte ton="erreur">{r.erreur}</Alerte>
  if (!r.donnees) return <Chargement texte="Lecture de la liste…" />
  return (
    <>
      <p className="text-sm text-doux">Une liste courte, comparée aux sources de Microsoft et de Node.js le {dateJour(r.donnees.verifieLe)}.</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Outils proposés</legend>
        {r.donnees.entrees.map((o) => (
          <CaseCarte
            key={o.id}
            type="radio"
            name="outil"
            checked={false}
            disabled={o.dejaLa || o.manque !== null}
            onChange={() => onChoisir(o)}
            titre={<Donnee>{o.nom}</Donnee>}
            description={
              <>
                {o.description}
                <span className="block">
                  Éditeur : <Donnee>{o.editeur}</Donnee>
                  {o.dejaLa ? ' · déjà là' : o.manque !== null && <> · demande d’abord {o.manque}</>}
                </span>
              </>
            }
          />
        ))}
      </fieldset>
    </>
  )
}

export function AjouterOutil({ onChange }: { onChange: () => void }) {
  const { toast } = useNotifs()
  const [ouvert, setOuvert] = useState(false)
  const [choix, setChoix] = useState<OutilPropose | null>(null)
  const [accord, setAccord] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [installe, setInstalle] = useState<Sortie<'outils.ajouter'> | null>(null)

  const revenir = () => {
    setChoix(null)
    setAccord(false)
    setErreur(null)
  }
  const fermer = () => {
    if (occupe) return
    setOuvert(false)
    setInstalle(null)
    revenir()
  }

  const installer = async () => {
    if (!choix) return
    setOccupe(true)
    setErreur(null)
    try {
      setInstalle(await appeler('outils.ajouter', { id: choix.id, accord: true }))
      toast('Outil installé.')
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setOccupe(false)
      onChange()
    }
  }

  return (
    <>
      <div>
        <Btn petit onClick={() => setOuvert(true)}>
          <Plus size={15} aria-hidden="true" />
          Ajouter un outil…
        </Btn>
      </div>
      <Dialogue
        ouvert={ouvert}
        titre="Ajouter un outil"
        onFermer={fermer}
        pied={
          installe ? (
            <Btn ton="primaire" onClick={fermer}>
              Terminé
            </Btn>
          ) : (
            <>
              <Btn onClick={fermer} disabled={occupe}>
                Annuler
              </Btn>
              {choix !== null && (
                <>
                  <Btn onClick={revenir} disabled={occupe}>
                    Retour à la liste
                  </Btn>
                  <Btn ton="primaire" onClick={() => void installer()} occupe={occupe} disabled={!accord}>
                    Installer
                  </Btn>
                </>
              )}
            </>
          )
        }
      >
        {installe && choix ? (
          <div role="status" className="flex flex-col gap-3">
            <p>
              <Donnee>{choix.nom}</Donnee> est installé (version <Donnee>{installe.version}</Donnee>).
            </p>
            {installe.lancee ? (
              <Alerte ton="ok">Il se lance correctement. Fermez puis rouvrez Claude Code pour qu’il le voie.</Alerte>
            ) : (
              <Alerte ton="attention">Il ne se lance pas encore depuis l’application : fermez votre session Windows, rouvrez-la, puis relisez l’état des lieux.</Alerte>
            )}
            {installe.connexion && (
              <p>
                Pour le relier à votre compte, ouvrez l’« Invite de commandes » de Windows et tapez <Donnee>{installe.connexion}</Donnee>.
              </p>
            )}
          </div>
        ) : choix === null ? (
          <div className="flex flex-col gap-3">{ouvert && <Liste onChoisir={setChoix} />}</div>
        ) : (
          <div className="flex flex-col gap-3">
            <div>
              <h3 className="font-semibold">
                <Donnee>{choix.nom}</Donnee>
              </h3>
              <p className="text-sm break-words text-doux">
                {choix.description}
                <span className="block">
                  Éditeur : <Donnee>{choix.editeur}</Donnee>
                </span>
                <span className="block">
                  Installé par {VOIES[choix.avec]} : <Donnee>{choix.paquet}</Donnee>
                </span>
              </p>
              <p className="flex flex-wrap gap-x-4 text-sm">
                <a href={choix.documentation} target="_blank" rel="noopener noreferrer">
                  Page de l’éditeur
                </a>
                <a href={choix.licenceUrl} target="_blank" rel="noopener noreferrer">
                  Lire la licence (<Donnee>{choix.licence}</Donnee>)
                </a>
              </p>
            </div>
            <Alerte ton="attention">
              Ce programme sera installé sur votre ordinateur, pour tous vos projets. Windows peut vous demander une autorisation. SkillManagement ne vérifie pas ce qu’il fait.
            </Alerte>
            <CaseCarte type="checkbox" checked={accord} onChange={setAccord} titre="J’accepte sa licence et son installation" />
            {occupe && <Chargement texte="Installation en cours, cela peut prendre plusieurs minutes. Laissez l’application ouverte." />}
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
