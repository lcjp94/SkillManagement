// Choisir, dans la collection de skills d'une équipe, ceux à ajouter à la bibliothèque. Rien n'est coché au départ :
// jamais « tout ». Les skills sont lus au commit relevé ; un skill refusé par l'analyse ne peut pas être coché.
import { useState } from 'react'
import type { SkillEquipeVue, Sortie } from '@shared/contrat'
import { appeler, messageErreur, useDonnees } from '../api'
import { Alerte, Btn, Chargement, Dialogue, Donnee, Pastille, useNotifs } from '../ui'
import { t } from '../i18n'

type Resultat = Sortie<'equipes.importerSkills'>

function Verdict({ v }: { v: SkillEquipeVue['verdict'] }) {
  if (v === 'clean') return <Pastille ton="ok">{t('Vérifié')}</Pastille>
  if (v === 'warning') return <Pastille ton="attention">{t('À examiner')}</Pastille>
  if (v === 'danger') return <Pastille ton="erreur">{t('Refusé')}</Pastille>
  return <Pastille ton="erreur">{t('Illisible')}</Pastille>
}

const choisissable = (k: SkillEquipeVue): boolean => (k.verdict === 'clean' || k.verdict === 'warning') && !k.dejaImporte

function Contenu({ membre, onFini }: { membre: string; onFini: (r: Resultat) => void }) {
  const r = useDonnees('equipes.skills', { membre })
  const [coches, setCoches] = useState<Set<string>>(new Set())
  const [confirme, setConfirme] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  if (r.erreur) return <Alerte ton="erreur">{r.erreur}</Alerte>
  if (!r.donnees) return <Chargement texte={t('Lecture et analyse des skills de cette collection… Cela peut prendre une minute.')} />
  const v = r.donnees
  const tous = v.domaines.flatMap((d) => d.skills)
  const aExaminer = tous.filter((k) => coches.has(k.path) && k.verdict === 'warning').length

  const basculer = (path: string) => setCoches((c) => new Set(c.has(path) ? [...c].filter((p) => p !== path) : [...c, path]))
  const cocherVerifies = (skills: SkillEquipeVue[]) => setCoches((c) => new Set([...c, ...skills.filter((k) => k.verdict === 'clean' && choisissable(k)).map((k) => k.path)]))

  const importer = async () => {
    setOccupe(true)
    setErreur(null)
    try {
      onFini(await appeler('equipes.importerSkills', { membre, chemins: [...coches], ...(aExaminer > 0 ? { confirme } : {}) }))
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setOccupe(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-doux">
        {t('Licence {0}. Les skills sont lus à une version précise du dépôt (commit {1}) et ajoutés à votre bibliothèque : rien n’est écrit ailleurs sur votre ordinateur.', v.licence, v.commit.slice(0, 7))}
      </p>
      <p className="text-sm text-doux">{t('Le verdict affiché est celui de la pré-analyse intégrée. L’analyse complète est refaite au moment d’importer, et un skill refusé ne peut jamais l’être.')}</p>
      {v.tronque && <Alerte ton="attention">{t('GitHub n’a pas rendu toute la liste de ce dépôt : certains skills peuvent manquer.')}</Alerte>}
      {v.domaines.map((d) => (
        <fieldset key={d.nom} className="flex flex-col gap-2">
          <legend className="flex items-center gap-2 font-semibold">
            <Donnee>{d.nom}</Donnee> <span className="text-sm font-normal text-doux">({d.skills.length})</span>
            <Btn petit onClick={() => cocherVerifies(d.skills)} aria-label={t('Cocher les vérifiés du domaine {0}', d.nom)}>
              {t('Cocher les vérifiés')}
            </Btn>
          </legend>
          <ul className="flex flex-col gap-2">
            {d.skills.map((k) => (
              <li key={k.path} className="flex flex-col gap-1 rounded-xl border border-separateur px-3 py-2">
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1 size-4" checked={coches.has(k.path) || k.dejaImporte} disabled={!choisissable(k)} onChange={() => basculer(k.path)} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <Donnee>{k.name}</Donnee>
                      <Verdict v={k.verdict} />
                      {k.dejaImporte && <Pastille>{t('Déjà dans la bibliothèque')}</Pastille>}
                    </span>
                    {k.description !== '' && (
                      <span className="block text-sm text-doux">
                        <Donnee>{k.description}</Donnee>
                      </span>
                    )}
                  </span>
                </label>
                {k.raisons.length > 0 && (
                  <details className="ml-6 text-sm">
                    <summary>{t('Voir le détail')}</summary>
                    <ul className="mt-1 ml-5 list-disc">
                      {k.raisons.map((raison) => (
                        <li key={raison}>{raison}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </fieldset>
      ))}
      {aExaminer > 0 && (
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4" checked={confirme} onChange={(e) => setConfirme(e.target.checked)} />
          {t('J’ai lu les points signalés et je veux importer les skills « à examiner » cochés.')}
        </label>
      )}
      {erreur && <Alerte ton="erreur" annonce>{erreur}</Alerte>}
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-separateur pt-3">
        <span aria-live="polite" className="text-sm text-doux">
          {t('Cochés : {0}', coches.size)}
        </span>
        <Btn ton="primaire" occupe={occupe} disabled={coches.size === 0 || (aExaminer > 0 && !confirme)} onClick={importer}>
          {t('Importer les skills cochés')}
        </Btn>
      </div>
    </div>
  )
}

function Bilan({ r }: { r: Resultat }) {
  return (
    <div className="flex flex-col gap-3" role="status">
      <p className="font-semibold">{t('Importés dans la bibliothèque : {0}', r.importes.length)}</p>
      {r.dejaLa > 0 && <p>{t('Déjà présents, laissés tels quels : {0}', r.dejaLa)}</p>}
      {r.refuses.length > 0 && (
        <Alerte ton="attention">
          <p className="font-semibold">{t('Non importés ({0}) :', r.refuses.length)}</p>
          <ul className="ml-5 list-disc">
            {r.refuses.map((x) => (
              <li key={x.path}>
                <Donnee>{x.path.split('/').at(-2) ?? x.path}</Donnee> : {x.raison}
              </li>
            ))}
          </ul>
        </Alerte>
      )}
      <p className="text-sm text-doux">{t('Vous les retrouvez dans la Bibliothèque, avec leur origine. Pour les installer dans un dossier, ajoutez-les à un projet.')}</p>
    </div>
  )
}

export function ChoixSkillsEquipe({ membre, nom }: { membre: string; nom: string }) {
  const [ouvert, setOuvert] = useState(false)
  const [bilan, setBilan] = useState<Resultat | null>(null)
  const { toast } = useNotifs()
  const fermer = () => {
    setOuvert(false)
    setBilan(null)
  }
  return (
    <>
      <Btn petit onClick={() => setOuvert(true)} aria-label={t('Choisir des skills de {0}', nom)}>
        {t('Choisir des skills…')}
      </Btn>
      <Dialogue
        ouvert={ouvert}
        titre={t('Skills de {0}', nom)}
        onFermer={fermer}
        pied={<Btn onClick={fermer}>{bilan ? t('Terminé') : t('Annuler')}</Btn>}
      >
        {bilan ? (
          <Bilan r={bilan} />
        ) : (
          <Contenu
            membre={membre}
            onFini={(r) => {
              setBilan(r)
              if (r.importes.length > 0) toast(t('Skills importés : {0}', r.importes.length))
            }}
          />
        )}
      </Dialogue>
    </>
  )
}
