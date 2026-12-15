// Mises à jour des skills importés : vérifier, voir ce qui change, remplacer, figer, revenir. Rien ne se fait sans un clic.
import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ApercuMiseAJourVue, BibliothequeSkill, MisesAJourSkillsVue } from '@shared/contrat'
import { appeler, messageErreur } from '../api'
import { Alerte, Analyse, Btn, Chargement, dateJour, Dialogue, Donnee, Pastille, pluriel, useNotifs } from '../ui'
import { ProblemesAnalyse } from './Analyse'
import { t } from '../i18n'

/** Au-dessus de la liste : vérifier maintenant, et choisir si l'application le fait à l'ouverture. */
export function BarreMisesAJour({ etat, onChange }: { etat: MisesAJourSkillsVue; onChange: () => void }) {
  const { toast } = useNotifs()
  const [occupe, setOccupe] = useState(false)
  const disponibles = Object.values(etat.etats).filter((e) => e === 'modifie').length

  const verifier = async () => {
    setOccupe(true)
    try {
      const r = await appeler('skills.verifierMisesAJour')
      const n = r.skills.filter((k) => k.etat === 'modifie').length
      const echecs = r.skills.filter((k) => k.etat === 'inaccessible')
      if (echecs.length > 0) toast(echecs[0]!.message ?? t('Certains skills n’ont pas pu être vérifiés.'))
      else toast(n === 0 ? t('Aucune nouvelle version dans les dépôts.') : pluriel(n, t('mise à jour disponible'), t('mises à jour disponibles')))
      onChange()
    } catch (e) {
      toast(messageErreur(e))
    } finally {
      setOccupe(false)
    }
  }

  const regler = async (actif: boolean) => {
    try {
      await appeler('skills.verificationAuto', { actif })
      onChange()
    } catch (e) {
      toast(messageErreur(e))
    }
  }

  return (
    <section aria-label={t('Mises à jour des skills importés')} className="carte flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">{t('Skills importés de GitHub')}</p>
          <p className="text-sm text-doux" aria-live="polite">
            {etat.verifieLe ? t('Dernière vérification le {0}.', dateJour(etat.verifieLe)) : t('Jamais vérifiés.')}
            {disponibles > 0 && ` ${pluriel(disponibles, t('mise à jour disponible'), t('mises à jour disponibles'))}.`}
          </p>
        </div>
        <Btn petit onClick={verifier} occupe={occupe}>
          <RefreshCw size={14} aria-hidden="true" />
          {t('Vérifier les mises à jour')}
        </Btn>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4" checked={etat.auto} onChange={(e) => regler(e.target.checked)} />
        {t('Vérifier aussi à l’ouverture de l’application, une fois par jour. Rien n’est remplacé sans votre accord.')}
      </label>
    </section>
  )
}

export function PastilleMiseAJour({ skill }: { skill: BibliothequeSkill }) {
  if (skill.fige) return <Pastille>{t('Version figée')}</Pastille>
  switch (skill.verification) {
    case 'modifie':
      return <Pastille ton="attention">{t('Mise à jour disponible')}</Pastille>
    case 'supprime':
      return <Pastille ton="attention">{t('Retiré de son dépôt')}</Pastille>
    case 'inaccessible':
      return <Pastille>{t('Non vérifié')}</Pastille>
    default:
      return null
  }
}

/** Les boutons d'un skill importé liés à sa version. */
export function ActionsMiseAJour({ skill, onChange }: { skill: BibliothequeSkill; onChange: () => void }) {
  const { toast } = useNotifs()
  const [apercu, setApercu] = useState(false)
  const [retour, setRetour] = useState(false)

  const figer = async () => {
    try {
      await appeler('skills.figer', { slug: skill.slug, fige: !skill.fige })
      onChange()
    } catch (e) {
      toast(messageErreur(e))
    }
  }

  const revenir = async () => {
    try {
      await appeler('skills.revenir', { slug: skill.slug })
      setRetour(false)
      toast(t('La version précédente de « {0} » est remise.', skill.name))
      onChange()
    } catch (e) {
      toast(messageErreur(e))
    }
  }

  if (!skill.provenance) return null
  return (
    <>
      {!skill.fige && skill.verification === 'modifie' && (
        <Btn petit ton="primaire" onClick={() => setApercu(true)}>
          {t('Voir la mise à jour')}
        </Btn>
      )}
      <Btn petit ton="discret" onClick={figer}>
        {skill.fige ? t('Ne plus figer') : t('Figer cette version')}
      </Btn>
      {skill.precedente && (
        <Btn petit ton="discret" onClick={() => setRetour(true)}>
          {t('Revenir à la version précédente')}
        </Btn>
      )}
      {apercu && <DialogueMiseAJour skill={skill} onFermer={() => setApercu(false)} onFait={onChange} />}
      <Dialogue
        ouvert={retour}
        titre={t('Revenir à la version précédente')}
        onFermer={() => setRetour(false)}
        pied={
          <>
            <Btn onClick={() => setRetour(false)}>{t('Annuler')}</Btn>
            <Btn ton="primaire" onClick={revenir}>
              {t('Revenir à la version précédente')}
            </Btn>
          </>
        }
      >
        <p>{t('Le texte de ce skill redevient celui d’avant la dernière mise à jour. La version actuelle ne sera pas gardée ; vous pourrez la reprendre depuis son dépôt.')}</p>
        <p className="mt-2 text-doux">{t('Les copies déjà installées dans vos projets ne changent pas tant que vous ne les réinstallez pas.')}</p>
      </Dialogue>
    </>
  )
}

function Version({ titre, v }: { titre: string; v: ApercuMiseAJourVue['actuelle'] }) {
  const licence = v.licence === undefined ? null : v.licence === null ? t('aucune licence déclarée') : t('licence {0}', v.licence)
  return (
    <p className="text-sm">
      <strong>{titre}</strong>{' '}
      {v.commit ? t('version du dépôt {0}', v.commit.slice(0, 7)) : t('version du dépôt inconnue')}
      {v.version && ` · v${v.version}`}
      {licence && ` · ${licence}`}
      {v.date && ` · ${dateJour(v.date)}`}
    </p>
  )
}

const STYLE_LIGNE = { '+': 'bg-[var(--ok-fond)] text-[var(--ok-texte)]', '-': 'bg-[var(--erreur-fond)] text-[var(--erreur-texte)]', ' ': '' } as const

/** Avant de remplacer : ce qui change, d'où ça vient, et ce qu'en dit l'analyse de sécurité. */
function DialogueMiseAJour({ skill, onFermer, onFait }: { skill: BibliothequeSkill; onFermer: () => void; onFait: () => void }) {
  const { toast } = useNotifs()
  const [apercu, setApercu] = useState<ApercuMiseAJourVue | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [confirme, setConfirme] = useState(false)
  const [occupe, setOccupe] = useState(false)

  useEffect(() => {
    let courant = true
    appeler('skills.apercuMiseAJour', { slug: skill.slug }).then(
      (a) => courant && setApercu(a),
      (e: unknown) => courant && setErreur(messageErreur(e))
    )
    return () => {
      courant = false
    }
  }, [skill.slug])

  const remplacer = async () => {
    if (!skill.provenance) return
    setOccupe(true)
    setErreur(null)
    try {
      await appeler('sources.importer', { repo: skill.provenance.repo, path: skill.provenance.path, remplacer: true, confirme })
      toast(t('« {0} » est mis à jour dans votre bibliothèque.', skill.name))
      onFermer()
      onFait()
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setOccupe(false)
    }
  }

  const verdict = apercu?.analyse.analyse
  return (
    <Dialogue
      ouvert
      titre={t('Mettre à jour un skill')}
      onFermer={onFermer}
      pied={
        <>
          <Btn onClick={onFermer}>{t('Fermer')}</Btn>
          {apercu && !apercu.identique && (
            <Btn ton="primaire" onClick={remplacer} occupe={occupe} disabled={verdict === 'danger' || (verdict === 'warning' && !confirme)}>
              {t('Mettre à jour')}
            </Btn>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {erreur && (
          <Alerte ton="erreur" annonce>
            {erreur}
          </Alerte>
        )}
        {!apercu && !erreur && <Chargement texte={t('Lecture et analyse de la nouvelle version…')} />}
        {apercu && (
          <>
            <p className="text-lg font-semibold">
              <Donnee>{apercu.name}</Donnee>
            </p>
            <div className="flex flex-col gap-1">
              <Version titre={t('Votre version :')} v={apercu.actuelle} />
              <Version titre={t('Nouvelle version :')} v={apercu.nouvelle} />
            </div>
            {apercu.identique && <Alerte ton="ok">{t('Ce skill est déjà à jour.')}</Alerte>}
            {apercu.licenceChangee && <Alerte ton="attention">{t('La licence déclarée par ce dépôt a changé depuis votre import. Vérifiez qu’elle vous convient avant de mettre à jour.')}</Alerte>}
            <p className="flex items-center gap-2 font-semibold">
              {t('Analyse de sécurité :')} <Analyse statut={apercu.analyse.analyse} />
            </p>
            <ProblemesAnalyse analyse={apercu.analyse} />
            {verdict === 'warning' && (
              <label className="flex items-center gap-2">
                <input type="checkbox" className="size-4" checked={confirme} onChange={(e) => setConfirme(e.target.checked)} />
                {t('J’ai lu ces points et je veux mettre à jour ce skill.')}
              </label>
            )}
            {verdict === 'danger' && <Alerte ton="erreur">{t('La nouvelle version contient un contenu dangereux : elle ne peut pas être installée. Votre version reste en place.')}</Alerte>}
            {!apercu.identique && (
              <section className="flex flex-col gap-1.5">
                <h3 className="font-semibold">
                  {t('Ce qui change')}{' '}
                  <span className="font-normal text-doux">
                    ({pluriel(apercu.ajoutees, t('ligne ajoutée'), t('lignes ajoutées'))}, {pluriel(apercu.retirees, t('ligne retirée'), t('lignes retirées'))})
                  </span>
                </h3>
                {apercu.lignes.length > 0 && (
                  <pre className="texte-brut" tabIndex={0} aria-label={t('Lignes ajoutées et retirées')}>
                    {apercu.lignes.map((l, i) => (
                      <span key={i} data-donnee="" className={`block ${STYLE_LIGNE[l.type]}`}>
                        {`${l.type} ${l.texte}`}
                      </span>
                    ))}
                  </pre>
                )}
                {apercu.tronque && <p className="text-sm text-doux">{t('Les changements sont trop nombreux pour être tous affichés.')}</p>}
              </section>
            )}
            {!apercu.identique && <p className="text-sm text-doux">{t('Votre version actuelle est gardée : vous pourrez y revenir. Les copies déjà installées dans vos projets ne changent pas tant que vous ne les réinstallez pas.')}</p>}
          </>
        )}
      </div>
    </Dialogue>
  )
}
