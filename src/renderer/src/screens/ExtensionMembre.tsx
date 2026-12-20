// Poser une extension d'équipe : l'application lit l'extension entière à une version précise du dépôt, analyse tous ses
// fichiers (scripts compris) et ne pose, pour vous seul dans le dossier d'un projet, que ce qui a été analysé.
// Rien n'est posé sans votre geste ; ce qui est refusé par l'analyse n'est jamais recopié.
import { useState } from 'react'
import type { ExtensionAnalyseeVue, Sortie } from '@shared/contrat'
import { appeler, messageErreur, useDonnees } from '../api'
import { Alerte, Btn, Chargement, Dialogue, Donnee, Pastille, useNotifs } from '../ui'
import { t } from '../i18n'

type Resultat = Sortie<'equipes.poserExtensions'>

const posable = (e: ExtensionAnalyseeVue): boolean => e.refus === null && !e.pose

function Composants({ e }: { e: ExtensionAnalyseeVue }) {
  const morceaux = [
    e.composants.skills > 0 && t('{0} skills', e.composants.skills),
    e.composants.agents > 0 && t('{0} agents', e.composants.agents),
    e.composants.commandes > 0 && t('{0} commandes', e.composants.commandes)
  ].filter((x): x is string => x !== false)
  return <>{[...morceaux, t('{0} fichiers analysés et recopiés', e.fichiers)].join(' · ')}</>
}

function Detail({ e }: { e: ExtensionAnalyseeVue }) {
  const nbLance = e.lance.crochets.length + e.lance.serveurs.length
  return (
    <details className="ml-6 text-sm">
      <summary>{t('Voir le détail')}</summary>
      <div className="mt-2 flex flex-col gap-3">
        {nbLance > 0 && (
          <div>
            <p className="font-semibold">{t('Programmes que cette extension lance d’elle-même :')}</p>
            <ul className="ml-5 list-disc">
              {[...e.lance.crochets, ...e.lance.serveurs].map((c) => (
                <li key={c} className="break-all">
                  <Donnee>{c}</Donnee>
                </li>
              ))}
            </ul>
            <p className="text-doux">{t('L’analyse lit ces commandes mais ne peut pas garantir ce que les programmes appelés feront : lisez-les avant de confirmer.')}</p>
          </div>
        )}
        {e.aExaminer.length > 0 && (
          <div>
            <p className="font-semibold">{t('Fichiers à examiner ({0}) :', e.aExaminerTotal)}</p>
            <ul className="ml-5 list-disc">
              {e.aExaminer.map((f) => (
                <li key={f.chemin} className="break-all">
                  <Donnee>{f.chemin}</Donnee> : {f.raisons.join(' ; ')}
                </li>
              ))}
            </ul>
            {e.aExaminerTotal > e.aExaminer.length && <p className="text-doux">{t('… et {0} autres.', e.aExaminerTotal - e.aExaminer.length)}</p>}
          </div>
        )}
        {e.ecartes.length > 0 && (
          <div>
            <p className="font-semibold">{t('Non recopiés ({0}) :', e.ecartesTotal)}</p>
            <ul className="ml-5 list-disc">
              {e.ecartes.map((f) => (
                <li key={f.chemin} className="break-all">
                  <Donnee>{f.chemin}</Donnee> : {f.raison}
                </li>
              ))}
            </ul>
            {e.ecartesTotal > e.ecartes.length && <p className="text-doux">{t('… et {0} autres.', e.ecartesTotal - e.ecartes.length)}</p>}
          </div>
        )}
      </div>
    </details>
  )
}

function Contenu({ membre, avertissement, onFini }: { membre: string; avertissement: string | null; onFini: (r: Resultat) => void }) {
  const r = useDonnees('equipes.extension', { membre })
  const projets = useDonnees('projets.liste', {})
  const [coches, setCoches] = useState<Set<string>>(new Set())
  const [projetId, setProjetId] = useState('')
  const [confirme, setConfirme] = useState(false)
  const [accord, setAccord] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  if (r.erreur) return <Alerte ton="erreur">{r.erreur}</Alerte>
  if (!r.donnees) return <Chargement texte={t('Lecture et analyse de l’extension entière… Cela peut prendre une minute.')} />
  const v = r.donnees
  // Seul un projet qui a un dossier pour Claude Code peut recevoir une extension
  const choix = (projets.donnees ?? []).filter((p) => p.projet.dossiers['claude-code'] !== undefined)
  const choisies = v.extensions.filter((e) => coches.has(e.nom))
  const demandeAccord = choisies.some((e) => e.confirmation)

  const basculer = (nom: string) => setCoches((c) => new Set(c.has(nom) ? [...c].filter((x) => x !== nom) : [...c, nom]))
  const poser = async () => {
    setOccupe(true)
    setErreur(null)
    try {
      onFini(await appeler('equipes.poserExtensions', { membre, extensions: [...coches], projetId, accord, ...(demandeAccord ? { confirme } : {}) }))
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setOccupe(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-doux">
        {t('Licence {0}. L’application a lu toute l’extension à une version précise du dépôt (commit {1}), scripts compris. Elle ne pose que des fichiers analysés, recopiés tels quels : Claude Code ne va rien chercher d’autre.', v.licence, v.commit.slice(0, 7))}
      </p>
      <p className="text-sm text-doux">{t('Un skill, un agent ou une commande dont un fichier est refusé n’est pas recopié, le reste l’est. Si un fichier refusé s’exécute de lui-même, l’extension entière est refusée.')}</p>
      {v.horsAnalyse.length > 0 && (
        <Alerte ton="info">
          <p>{t('Non proposées, car l’analyse ne peut pas les couvrir :')}</p>
          <ul className="ml-5 list-disc">
            {v.horsAnalyse.map((h) => (
              <li key={h.nom}>
                <Donnee>{h.nom}</Donnee> : {h.raison}
              </li>
            ))}
          </ul>
        </Alerte>
      )}
      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">{t('Extensions de cet élément')}</legend>
        <ul className="flex flex-col gap-2">
          {v.extensions.map((e) => (
            <li key={e.nom} className="flex flex-col gap-1 rounded-xl border border-separateur px-3 py-2">
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1 size-4" checked={coches.has(e.nom) || e.pose} disabled={!posable(e)} onChange={() => basculer(e.nom)} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <Donnee>{e.nom}</Donnee>
                    {e.version !== null && <span className="text-sm text-doux">{t('version {0}', e.version)}</span>}
                    {e.refus !== null && <Pastille ton="erreur">{t('Refusée')}</Pastille>}
                    {e.refus === null && e.pose && <Pastille ton="ok">{t('Posée pour cette équipe')}</Pastille>}
                    {e.refus === null && !e.pose && e.confirmation && <Pastille ton="attention">{t('Demande votre accord')}</Pastille>}
                    {e.refus === null && !e.pose && !e.confirmation && <Pastille ton="ok">{t('Vérifiée')}</Pastille>}
                  </span>
                  {e.description !== '' && (
                    <span className="block text-sm text-doux">
                      <Donnee>{e.description}</Donnee>
                    </span>
                  )}
                  {e.refus === null && (
                    <span className="block text-sm">
                      <Composants e={e} />
                    </span>
                  )}
                  {e.refus !== null && <span className="block text-sm">{e.refus}</span>}
                </span>
              </label>
              {(e.ecartes.length > 0 || e.aExaminer.length > 0 || e.confirmation) && <Detail e={e} />}
            </li>
          ))}
        </ul>
      </fieldset>
      <div className="flex flex-col gap-1">
        <label htmlFor="projet-extensions" className="font-semibold">
          {t('Projet qui reçoit les extensions')}
        </label>
        <select id="projet-extensions" className="champ" value={projetId} onChange={(e) => setProjetId(e.target.value)}>
          <option value="">{t('Choisissez un projet')}</option>
          {choix.map((p) => (
            <option key={p.projet.id} value={p.projet.id}>
              {p.projet.nom}
            </option>
          ))}
        </select>
        <p className="text-sm text-doux">{t('Une extension est ajoutée pour vous seul, dans le dossier de ce projet : jamais pour tous vos projets. Chaque skill de l’extension occupe une place dans le contexte de Claude, choisissez ce dont vous avez besoin.')}</p>
      </div>
      {avertissement !== null && (
        <Alerte ton="attention">
          <p className="font-semibold">{t('À lire avant de vous en servir')}</p>
          <p>{avertissement}</p>
          <label className="mt-2 flex items-center gap-2">
            <input type="checkbox" className="size-4" checked={accord} onChange={(e) => setAccord(e.target.checked)} />
            {t('J’ai lu cette mise en garde.')}
          </label>
        </Alerte>
      )}
      {demandeAccord && (
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4" checked={confirme} onChange={(e) => setConfirme(e.target.checked)} />
          {t('J’ai lu les points signalés et les programmes lancés, et je veux poser ces extensions.')}
        </label>
      )}
      {erreur && (
        <Alerte ton="erreur" annonce>
          {erreur}
        </Alerte>
      )}
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-separateur pt-3">
        <span aria-live="polite" className="text-sm text-doux">
          {t('Cochées : {0}', coches.size)}
        </span>
        <Btn ton="primaire" occupe={occupe} disabled={coches.size === 0 || projetId === '' || (avertissement !== null && !accord) || (demandeAccord && !confirme)} onClick={poser}>
          {t('Poser les extensions cochées')}
        </Btn>
      </div>
    </div>
  )
}

function Bilan({ r }: { r: Resultat }) {
  const poses = r.resultats.filter((x) => x.issue === 'pose')
  const echecs = r.resultats.filter((x) => x.issue === 'echec')
  return (
    <div className="flex flex-col gap-3" role="status">
      <p className="font-semibold">{t('Extensions posées : {0}', poses.length)}</p>
      {poses.some((x) => x.message !== null) && (
        <ul className="ml-5 list-disc">
          {poses
            .filter((x) => x.message !== null)
            .map((x) => (
              <li key={x.nom}>
                <Donnee>{x.nom}</Donnee> : {x.message}
              </li>
            ))}
        </ul>
      )}
      {echecs.length > 0 && (
        <Alerte ton="attention">
          <p className="font-semibold">{t('Non posées ({0}) :', echecs.length)}</p>
          <ul className="ml-5 list-disc">
            {echecs.map((x) => (
              <li key={x.nom}>
                <Donnee>{x.nom}</Donnee> : {x.message}
              </li>
            ))}
          </ul>
        </Alerte>
      )}
      <p className="text-sm text-doux">{t('C’est pris en compte à la prochaine session de Claude Code. Vous pouvez tout retirer depuis « Retirer l’équipe » ou depuis le journal des changements.')}</p>
    </div>
  )
}

export function ChoixExtensionEquipe({ membre, nom, avertissement, onChange }: { membre: string; nom: string; avertissement: string | null; onChange: () => void }) {
  const [ouvert, setOuvert] = useState(false)
  const [bilan, setBilan] = useState<Resultat | null>(null)
  const { toast } = useNotifs()
  const fermer = () => {
    setOuvert(false)
    setBilan(null)
  }
  return (
    <>
      <Btn petit onClick={() => setOuvert(true)} aria-label={t('Analyser et poser les extensions de {0}', nom)}>
        {t('Analyser et poser…')}
      </Btn>
      <Dialogue ouvert={ouvert} titre={<>{t('Extensions de')} <Donnee>{nom}</Donnee></>} onFermer={fermer} pied={<Btn onClick={fermer}>{bilan ? t('Terminé') : t('Annuler')}</Btn>}>
        {bilan ? (
          <Bilan r={bilan} />
        ) : (
          <Contenu
            membre={membre}
            avertissement={avertissement}
            onFini={(r) => {
              setBilan(r)
              const n = r.resultats.filter((x) => x.issue === 'pose').length
              if (n > 0) toast(t('Extensions posées : {0}', n))
              onChange()
            }}
          />
        )}
      </Dialogue>
    </>
  )
}
