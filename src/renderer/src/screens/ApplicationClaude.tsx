// L'application Claude (discussion), depuis l'état des lieux : ajouter une connexion locale à son fichier de réglages,
// et préparer des skills en fichiers ZIP. L'application ne peut rien envoyer ni retirer dans la discussion : la personne
// le fait, et ce qu'elle doit faire est écrit en toutes lettres.
import { FolderOpen, Plus, Undo2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ArchivePreparee, InventaireVue, ServeurApplication, Sortie } from '@shared/contrat'
import { appeler, messageErreur, useDonnees } from '../api'
import { Alerte, Btn, CaseCarte, Champ, Chargement, Dialogue, Donnee, Pastille, dateCourte, pluriel, useNotifs } from '../ui'
import { Ligne, Rubrique } from './Rubrique'

const REDEMARRAGE = 'Fermez complètement l’application Claude, puis rouvrez-la : elle ne relit ses connexions qu’au démarrage.'

// Les libellés de l'application Claude changent selon sa version et sa langue : les deux chemins de son aide sont donnés
const ENVOYER = [
  'Ouvrez l’application Claude, puis « Personnaliser » et « Skills », le bouton « + », « Créer un skill », « Téléverser un skill ». Selon votre version : « Plugins », « Ajouter », « Téléverser un plugin ».',
  'Choisissez le fichier .zip préparé ici, un à la fois.',
  'Si l’envoi est refusé, vérifiez dans Paramètres > Capacités que l’exécution de code est activée (sur un compte d’équipe ou d’entreprise, c’est l’administrateur qui la règle).'
]
const RETIRER = 'Dans « Personnaliser » > « Skills », ouvrez le skill, coupez son interrupteur en haut à droite, cliquez sur « … » puis « Supprimer ». SkillManagement ne peut ni le faire à votre place, ni savoir si vous avez envoyé un fichier.'

function AjouterConnexionLocale({ serveurs, ouverte, onChange }: { serveurs: ServeurApplication[]; ouverte: boolean | null; onChange: () => void }) {
  const { toast } = useNotifs()
  const [ouvert, setOuvert] = useState(false)
  const [choix, setChoix] = useState<ServeurApplication | null>(null)
  const [accord, setAccord] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [fait, setFait] = useState(false)
  const proposes = serveurs.filter((s) => !s.dejaLa)

  const fermer = () => {
    if (occupe) return
    setOuvert(false)
    setChoix(null)
    setAccord(false)
    setErreur(null)
    setFait(false)
  }
  const ajouter = async () => {
    if (!choix) return
    setOccupe(true)
    setErreur(null)
    try {
      await appeler('application.ajouterServeur', { id: choix.id, accord: true })
      setFait(true)
      toast('Connexion ajoutée à l’application Claude.')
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
          Ajouter une connexion locale…
        </Btn>
      </div>
      <Dialogue
        ouvert={ouvert}
        titre="Ajouter une connexion à l’application Claude"
        onFermer={fermer}
        pied={
          fait ? (
            <Btn ton="primaire" onClick={fermer}>
              Terminé
            </Btn>
          ) : (
            <>
              <Btn onClick={fermer} disabled={occupe}>
                Annuler
              </Btn>
              {choix && (
                <Btn ton="primaire" onClick={() => void ajouter()} occupe={occupe} disabled={!accord || ouverte === true || choix.manque !== null}>
                  Ajouter
                </Btn>
              )}
            </>
          )
        }
      >
        {fait && choix ? (
          <div role="status" className="flex flex-col gap-3">
            <p>
              <Donnee>{choix.nom}</Donnee> est ajouté au fichier de réglages de l’application Claude.
            </p>
            <Alerte ton="attention">{REDEMARRAGE}</Alerte>
            {choix.remarque && <p className="text-sm text-doux">{choix.remarque}</p>}
          </div>
        ) : choix === null ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-doux">
              L’application Claude n’accepte ici que des programmes qui s’exécutent sur votre ordinateur. Les services en ligne s’ajoutent dans ses propres réglages, sous « Connecteurs ».
            </p>
            {proposes.length === 0 && <p>Toutes les connexions locales proposées sont déjà ajoutées.</p>}
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">Connexions locales proposées</legend>
              {proposes.map((s) => (
                <CaseCarte
                  key={s.id}
                  type="radio"
                  name="connexion-locale"
                  checked={false}
                  onChange={() => setChoix(s)}
                  titre={<Donnee>{s.nom}</Donnee>}
                  description={
                    <>
                      {s.description}
                      <span className="block">
                        Éditeur : <Donnee>{s.editeur}</Donnee>
                      </span>
                    </>
                  }
                />
              ))}
            </fieldset>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div>
              <h3 className="font-semibold">
                <Donnee>{choix.nom}</Donnee>
              </h3>
              <p className="text-sm break-words text-doux">
                {choix.description}
                <span className="block">
                  Programme lancé par l’application Claude : <Donnee>{choix.destination}</Donnee>
                </span>
              </p>
              <p className="text-sm">
                <a className="underline" href={choix.documentation} target="_blank" rel="noopener noreferrer">
                  Page de l’éditeur
                </a>
              </p>
            </div>
            {ouverte === true && <Alerte ton="attention">L’application Claude est ouverte. Fermez-la complètement avant d’ajouter la connexion, puis rouvrez-la.</Alerte>}
            {choix.manque && <Alerte ton="attention">Cette connexion demande {choix.manque}. Installez-le d’abord depuis « Outils de l’ordinateur ».</Alerte>}
            <Alerte ton="attention">
              Ce programme sera téléchargé depuis internet puis exécuté sur votre ordinateur, avec vos droits, chaque fois que vous ouvrirez l’application Claude. SkillManagement ne vérifie pas ce qu’il fait.
            </Alerte>
            <CaseCarte type="checkbox" checked={accord} onChange={setAccord} titre="Je fais confiance à cet éditeur et j’accepte cette connexion" />
            {occupe && <Chargement texte="Ajout en cours…" />}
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

const MAX_SKILLS = 20
const MAX_LISTE = 30

function PreparerSkills({ onChange }: { onChange: () => void }) {
  const { toast } = useNotifs()
  const [ouvert, setOuvert] = useState(false)
  const catalogue = useDonnees('catalogue.liste', undefined, ouvert)
  const projets = useDonnees('projets.liste', {}, ouvert)
  const [recherche, setRecherche] = useState('')
  const [coches, setCoches] = useState<string[]>([])
  const [dossier, setDossier] = useState<string | null>(null)
  const [confirmes, setConfirmes] = useState<string[]>([])
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [bilan, setBilan] = useState<Sortie<'application.preparerSkills'> | null>(null)

  const fermer = () => {
    if (occupe) return
    setOuvert(false)
    setCoches([])
    setDossier(null)
    setConfirmes([])
    setRecherche('')
    setErreur(null)
    setBilan(null)
  }

  const visibles = useMemo(() => {
    const mots = recherche.toLocaleLowerCase('fr').split(/\s+/).filter(Boolean)
    return (catalogue.donnees ?? []).filter((k) => mots.every((m) => `${k.name} ${k.description}`.toLocaleLowerCase('fr').includes(m))).slice(0, MAX_LISTE)
  }, [catalogue.donnees, recherche])
  const noms = new Map((catalogue.donnees ?? []).map((k) => [k.slug, k.name]))

  const basculer = (slug: string, c: boolean) => setCoches((l) => (c ? (l.includes(slug) || l.length >= MAX_SKILLS ? l : [...l, slug]) : l.filter((x) => x !== slug)))
  const ceuxDuProjet = (id: string) => {
    const retenus = new Set((catalogue.donnees ?? []).filter((k) => k.selectionneDans.some((p) => p.id === id)).map((k) => k.slug))
    setCoches([...retenus].slice(0, MAX_SKILLS))
  }

  const choisirDossier = async () => {
    try {
      const chemin = await appeler('dossier.choisir')
      if (chemin) setDossier(chemin)
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }
  const preparer = async () => {
    if (!dossier || coches.length === 0) return
    setOccupe(true)
    setErreur(null)
    try {
      const r = await appeler('application.preparerSkills', { slugs: coches, dossier, confirmes: confirmes.length > 0 ? confirmes : undefined })
      setBilan(r)
      if (r.prepares.length > 0) toast(`${pluriel(r.prepares.length, 'fichier préparé', 'fichiers préparés')}.`)
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setOccupe(false)
      onChange()
    }
  }

  const termine = bilan !== null && bilan.aConfirmer.length === 0
  return (
    <>
      <div>
        <Btn petit onClick={() => setOuvert(true)}>
          <Plus size={15} aria-hidden="true" />
          Préparer des skills…
        </Btn>
      </div>
      <Dialogue
        ouvert={ouvert}
        titre="Préparer des skills pour l’application Claude"
        onFermer={fermer}
        pied={
          termine ? (
            <Btn ton="primaire" onClick={fermer}>
              Terminé
            </Btn>
          ) : (
            <>
              <Btn onClick={fermer} disabled={occupe}>
                Annuler
              </Btn>
              <Btn ton="primaire" onClick={() => void preparer()} occupe={occupe} disabled={!dossier || coches.length === 0 || (bilan !== null && confirmes.length === 0)}>
                {bilan ? 'Préparer avec mon accord' : 'Préparer les fichiers'}
              </Btn>
            </>
          )
        }
      >
        {bilan ? (
          <div role="status" className="flex flex-col gap-3">
            {[...bilan.prepares, ...bilan.dejaPrets].length > 0 && (
              <div>
                <h3 className="font-semibold">Prêts à envoyer</h3>
                <ul className="list-disc pl-5 text-sm break-words">
                  {[...bilan.prepares, ...bilan.dejaPrets].map((slug) => (
                    <li key={slug}>
                      <Donnee>{noms.get(slug) ?? slug}</Donnee> : <Donnee>{slug}.zip</Donnee>
                      {bilan.dejaPrets.includes(slug) && ' (déjà préparé)'}
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-sm break-words text-doux">
                  Dans le dossier <Donnee>{dossier}</Donnee>
                </p>
              </div>
            )}
            {bilan.refus.length > 0 && (
              <div>
                <h3 className="font-semibold">Non préparés</h3>
                <ul className="list-disc pl-5 text-sm break-words">
                  {bilan.refus.map((r) => (
                    <li key={r.slug}>
                      <Donnee>{noms.get(r.slug) ?? r.slug}</Donnee> : {r.raison}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {bilan.aConfirmer.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="font-semibold">Demandent votre accord</h3>
                <p className="text-sm text-doux">L’analyse de sécurité a relevé des points à lire avant de préparer ces skills.</p>
                {bilan.aConfirmer.map((a) => (
                  <div key={a.slug} className="flex flex-col gap-1">
                    <ul className="list-disc pl-5 text-sm break-words">
                      {a.problemes.map((p, i) => (
                        <li key={i}>{p.message}</li>
                      ))}
                    </ul>
                    <CaseCarte
                      type="checkbox"
                      checked={confirmes.includes(a.slug)}
                      onChange={(c) => setConfirmes((l) => (c ? [...l, a.slug] : l.filter((x) => x !== a.slug)))}
                      titre={
                        <>
                          Préparer <Donnee>{a.name}</Donnee> malgré ces points
                        </>
                      }
                    />
                  </div>
                ))}
              </div>
            )}
            {[...bilan.prepares, ...bilan.dejaPrets].length > 0 && (
              <div>
                <h3 className="font-semibold">Pour les envoyer</h3>
                <ol className="list-decimal pl-5 text-sm">
                  {ENVOYER.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-doux">
              L’application Claude reçoit un skill sous forme d’un fichier ZIP que vous lui envoyez vous-même. Chaque skill est analysé, puis son fichier est écrit dans le dossier que vous choisissez.
            </p>
            {catalogue.erreur && <Alerte ton="erreur">{catalogue.erreur}</Alerte>}
            {!catalogue.donnees ? (
              <Chargement texte="Lecture des skills…" />
            ) : (
              <>
                {(projets.donnees ?? []).length > 0 && (
                  <Champ libelle="Cocher ceux d’un projet">
                    {(c) => (
                      <select {...c} className="champ max-w-md" value="" onChange={(e) => e.target.value && ceuxDuProjet(e.target.value)}>
                        <option value="">Choisir un projet…</option>
                        {(projets.donnees ?? []).map((p) => (
                          <option key={p.projet.id} value={p.projet.id}>
                            {p.projet.nom}
                          </option>
                        ))}
                      </select>
                    )}
                  </Champ>
                )}
                <Champ libelle="Chercher un skill" aide={`Jusqu’à ${MAX_SKILLS} skills à la fois. ${pluriel(coches.length, 'coché', 'cochés')}.`}>
                  {(c) => <input {...c} className="champ" value={recherche} onChange={(e) => setRecherche(e.target.value)} />}
                </Champ>
                <fieldset className="flex max-h-64 flex-col gap-2 overflow-y-auto">
                  <legend className="sr-only">Skills</legend>
                  {visibles.map((k) => (
                    <CaseCarte key={k.slug} type="checkbox" checked={coches.includes(k.slug)} onChange={(c) => basculer(k.slug, c)} titre={<Donnee>{k.name}</Donnee>} description={k.description} />
                  ))}
                  {visibles.length === 0 && <p className="text-doux">Aucun skill ne correspond.</p>}
                </fieldset>
                <div className="flex flex-wrap items-center gap-3">
                  <Btn onClick={() => void choisirDossier()}>
                    <FolderOpen size={15} aria-hidden="true" />
                    {dossier ? 'Changer de dossier' : 'Choisir le dossier des fichiers…'}
                  </Btn>
                  {dossier && (
                    <span className="min-w-0 text-sm break-words text-doux">
                      <Donnee>{dossier}</Donnee>
                    </span>
                  )}
                </div>
              </>
            )}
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

function LigneArchive({ a, onChange }: { a: ArchivePreparee; onChange: () => void }) {
  const { toast } = useNotifs()
  const [occupe, setOccupe] = useState(false)
  const agir = async (tache: () => Promise<unknown>) => {
    setOccupe(true)
    try {
      await tache()
    } catch (e) {
      toast(messageErreur(e))
    } finally {
      setOccupe(false)
      onChange()
    }
  }
  return (
    <Ligne nom={<Donnee>{a.nom}</Donnee>} detail={<>Préparé le {dateCourte(a.le)} : <Donnee>{a.fichier}</Donnee></>}>
      {a.present ? <Pastille ton="info">Fichier présent</Pastille> : <Pastille>Fichier absent</Pastille>}
      {a.present && (
        <Btn petit occupe={occupe} onClick={() => void agir(() => appeler('application.ouvrirDossier', { id: a.id }))} aria-label={`Ouvrir le dossier : ${a.nom}`}>
          <FolderOpen size={15} aria-hidden="true" />
          Ouvrir le dossier
        </Btn>
      )}
      <Btn petit occupe={occupe} onClick={() => void agir(() => appeler('changements.defaire', { id: a.id }))} aria-label={`Supprimer le fichier préparé : ${a.nom}`}>
        <Undo2 size={15} aria-hidden="true" />
        Supprimer le fichier
      </Btn>
    </Ligne>
  )
}

/** Les deux rubriques de l'application Claude : ses connexions, et les skills préparés pour elle. */
export function RubriquesApplication({ v, onChange }: { v: InventaireVue; onChange: () => void }) {
  const { toast } = useNotifs()
  const etat = useDonnees('application.etat')
  const [occupe, setOccupe] = useState<string | null>(null)
  const recharger = () => {
    etat.recharger()
    onChange()
  }
  const d = etat.donnees

  const retirer = async (nom: string, id: string) => {
    setOccupe(nom)
    try {
      const bilan = await appeler('changements.defaire', { id })
      toast(bilan.laisses[0]?.raison ?? `Connexion retirée. ${REDEMARRAGE}`)
    } catch (e) {
      toast(messageErreur(e))
    } finally {
      setOccupe(null)
      recharger()
    }
  }

  return (
    <>
      {v.application.presente && (
        <Rubrique
          titre="Application Claude (discussion)"
          nombre={v.application.connexions.length}
          aide="Les connexions réglées pour la discussion dans l’application Claude. Elle ne les relit qu’à son démarrage."
          pied={
            d && (
              <>
                {d.ouverte === true && <Alerte ton="attention">L’application Claude est ouverte : fermez-la complètement avant d’ajouter ou de retirer une connexion.</Alerte>}
                <AjouterConnexionLocale serveurs={d.serveurs} ouverte={d.ouverte} onChange={recharger} />
              </>
            )
          }
        >
          {v.application.connexions.map((c) => {
            const ajout = d?.serveurs.find((s) => s.id === c.nom && s.changementId !== null)
            return (
              <Ligne key={c.nom} nom={<Donnee>{c.nom}</Donnee>} detail={<Donnee>{c.cible}</Donnee>}>
                {c.cleEnClair && <Pastille ton="attention">Clé écrite en clair</Pastille>}
                {ajout && <Pastille ton="info">Ajoutée par SkillManagement</Pastille>}
                {ajout && (
                  <Btn petit occupe={occupe === c.nom} onClick={() => void retirer(c.nom, ajout.changementId!)} aria-label={`Retirer la connexion de l’application Claude : ${c.nom}`}>
                    Retirer
                  </Btn>
                )}
              </Ligne>
            )
          })}
        </Rubrique>
      )}

      <Rubrique
        titre="Skills pour la discussion (fichiers ZIP)"
        nombre={d?.archives.length ?? 0}
        aide="L’application Claude n’accepte un skill que sous forme d’un fichier ZIP envoyé par vous. SkillManagement prépare ces fichiers ; il ne peut ni voir ce que vous y avez envoyé, ni le retirer."
        pied={
          <>
            <PreparerSkills onChange={recharger} />
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold">Comment retirer un skill envoyé à l’application Claude</summary>
              <p className="mt-1">{RETIRER}</p>
              {d && d.archives.length > 0 && (
                <p className="mt-1">
                  Fichiers préparés ici, à retirer ainsi si vous les avez envoyés : {d.archives.map((a) => a.nom).join(', ')}.
                </p>
              )}
            </details>
          </>
        }
      >
        {(d?.archives ?? []).map((a) => (
          <LigneArchive key={a.id} a={a} onChange={recharger} />
        ))}
      </Rubrique>
    </>
  )
}
