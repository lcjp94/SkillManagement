// Tableau de bord : ce que Claude Code a consommé, d'après ses journaux. Rien n'est lu sans accord, chaque chiffre
// vient d'une mesure datée ; ce qui n'a pas été mesuré est dit « indisponible », jamais zéro.
import { useId, useState, type ReactNode } from 'react'
import type { MesureDonnees, PeriodeMesure } from '@shared/contrat'
import { appeler, messageErreur, useDonnees } from '../api'
import { lien } from '../routes'
import { LOCALE } from '../i18n'
import { Alerte, Btn, Champ, Chargement, Dialogue, Donnee, dateCourte, dateJour, pluriel } from '../ui'
import { t } from '../i18n'

const PERIODES: { id: PeriodeMesure; libelle: string }[] = [
  { id: 'jour', libelle: t('Aujourd’hui') },
  { id: 'semaine', libelle: t('7 jours') },
  { id: 'mois', libelle: t('30 jours') }
]
type Mesure = 'produits' | 'relus' | 'misEnCache' | 'nouveaux'
const MESURES: { id: Mesure; libelle: string; aide: string }[] = [
  { id: 'produits', libelle: t('Produits'), aide: t('Ce que l’assistant a écrit.') },
  { id: 'relus', libelle: t('Relus'), aide: t('La conversation déjà lue, relue à chaque échange.') },
  { id: 'misEnCache', libelle: t('Mis en cache'), aide: t('Ce qui est gardé pour être relu ensuite.') },
  { id: 'nouveaux', libelle: t('Nouveaux'), aide: t('Lus pour la première fois, sans mise en cache.') }
]

const entier = (n: number): string => n.toLocaleString(LOCALE)
/** « 1,2 million », « 45 k » : lisible d'un coup d'œil, la valeur exacte restant au survol. */
const compact = (n: number): string => n.toLocaleString(LOCALE, { notation: 'compact', maximumFractionDigits: 1 })
const jourCourt = (jour: string): string => new Date(`${jour}T12:00:00`).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' })

function Nombre({ n }: { n: number }) {
  return <span title={entier(n)}>{compact(n)}</span>
}

function Carte({ titre, children, aide }: { titre: string; children: ReactNode; aide?: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="carte flex min-w-0 flex-col gap-3">
      <div>
        <h2 id={id}>{titre}</h2>
        {aide && <p className="text-sm text-doux">{aide}</p>}
      </div>
      {children}
    </section>
  )
}

function Tableau({ legende, colonnes, lignes }: { legende: string; colonnes: string[]; lignes: { cle: string; cellules: ReactNode[] }[] }) {
  return (
    <div className="overflow-x-auto" role="region" aria-label={legende} tabIndex={0}>
      <table className="w-full text-sm">
        <caption className="sr-only-sm">{legende}</caption>
        <thead>
          <tr>
            {colonnes.map((c, i) => (
              <th key={c} scope="col" className={`border-b border-separateur py-1.5 font-semibold ${i === 0 ? 'pr-3 text-left' : 'px-2 text-right'}`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((l) => (
            <tr key={l.cle}>
              {l.cellules.map((c, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className="border-b border-separateur py-1.5 pr-3 text-left font-normal break-words">
                    {c}
                  </th>
                ) : (
                  <td key={i} className="border-b border-separateur px-2 py-1.5 text-right tabular-nums">
                    {c}
                  </td>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Une seule série à la fois : les quatre mesures diffèrent d'un facteur cent et s'écraseraient sur un même axe. */
function ParJour({ jours }: { jours: MesureDonnees['jours'] }) {
  const [mesure, setMesure] = useState<Mesure>('produits')
  const libelle = MESURES.find((m) => m.id === mesure)!.libelle
  const max = Math.max(1, ...jours.map((j) => j[mesure]))
  return (
    <Carte titre={t('Jour par jour')}>
      <Champ libelle={t('Jetons affichés')}>
        {(c) => (
          <select {...c} className="champ max-w-64" value={mesure} onChange={(e) => setMesure(e.target.value as Mesure)}>
            {MESURES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.libelle}
              </option>
            ))}
          </select>
        )}
      </Champ>
      <div>
        <p className="text-sm text-doux tabular-nums">{t('Maximum : {0}', compact(max))}</p>
        <ul className="flex h-40 items-end gap-0.5 border-b border-separateur" aria-label={t('Jetons {0} par jour', libelle.toLowerCase())}>
          {jours.map((j) => (
            <li key={j.jour} className="flex h-full min-w-0 flex-1 items-end justify-center" title={`${jourCourt(j.jour)} : ${entier(j[mesure])}`}>
              <span className="sr-only-sm">{`${jourCourt(j.jour)} : ${entier(j[mesure])}`}</span>
              {j[mesure] > 0 && <span aria-hidden="true" className="w-full max-w-10 rounded-t bg-accent" style={{ height: `${Math.max(2, (j[mesure] / max) * 100)}%` }} />}
            </li>
          ))}
        </ul>
        <p className="flex justify-between text-sm text-doux" aria-hidden="true">
          <span>{jourCourt(jours[0]!.jour)}</span>
          <span>{jourCourt(jours.at(-1)!.jour)}</span>
        </p>
      </div>
      <details>
        <summary className="cursor-pointer font-semibold">{t('Voir les chiffres')}</summary>
        <Tableau
          legende={t('Jetons par jour')}
          colonnes={[t('Jour'), ...MESURES.map((m) => m.libelle)]}
          lignes={jours.filter((j) => j.requetes > 0).map((j) => ({ cle: j.jour, cellules: [jourCourt(j.jour), ...MESURES.map((m) => entier(j[m.id]))] }))}
        />
      </details>
    </Carte>
  )
}

function Quota({ libelle, part }: { libelle: string; part: number | null }) {
  const id = useId()
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span id={id} className="w-24 font-semibold">
        {libelle}
      </span>
      {part === null ? (
        <span className="text-doux">{t('indisponible : dernier relevé trop ancien')}</span>
      ) : (
        <>
          <span role="meter" aria-labelledby={id} aria-valuemin={0} aria-valuemax={100} aria-valuenow={part} className="h-2.5 max-w-72 min-w-32 flex-1 overflow-hidden rounded-full bg-surface-2">
            <span aria-hidden="true" className="block h-full rounded-full bg-accent" style={{ width: `${part}%` }} />
          </span>
          <span className="tabular-nums">{Math.round(part)} %</span>
        </>
      )}
    </div>
  )
}

function conseil(c: MesureDonnees['conseils'][number]): { texte: ReactNode; action: string; href: string } {
  switch (c.sujet) {
    case 'limite-atteinte':
      return {
        texte: t('La limite de votre abonnement a été atteinte {0} sur la période. Les sessions les plus lourdes, plus bas, montrent où le volume est parti.', pluriel(c.valeur, 'fois', 'fois')),
        action: t('Voir les sessions'),
        href: '#titre-sessions'
      }
    case 'conversations-longues':
      return {
        texte: t('{0} % de ce qui a été relu vient d’échanges où la conversation dépassait 150 000 jetons. Ouvrir une session neuve entre deux tâches réduit ce poids.', c.valeur),
        action: t('Voir les sessions'),
        href: '#titre-sessions'
      }
    case 'consigne-longue':
      return {
        texte: (
          <>
            {t('Le fichier de consignes de «')}{' '}<Donnee>{c.nom}</Donnee>{' '}{t('» compte aujourd’hui {0} lignes (200 conseillées). Il est relu à chaque échange, et ce dossier en compte {1} sur la période.', c.valeur, c.requetes)}
          </>
        ),
        action: t('Voir l’état des lieux'),
        href: lien.etat
      }
    case 'sans-trace':
      return {
        texte: t('{0} aucune trace sur la période. Les mettre en sommeil peut alléger chaque session.', pluriel(c.valeur, t('élément installé n’a laissé'), t('éléments installés n’ont laissé'))),
        action: t('Voir la liste'),
        href: '#titre-dort'
      }
  }
}

/** Fait défiler jusqu'à une rubrique sans changer d'écran : l'adresse sert à la navigation. */
const allerA = (id: string): void => document.getElementById(id)?.scrollIntoView({ block: 'start' })

const DOSSIERS_LISTES = 10

function Contenu({ v, projet }: { v: MesureDonnees; projet: string }) {
  const autres = projet === '' ? v.projets.length - DOSSIERS_LISTES : 0
  const tronque = v.historiqueDepuis !== null && v.historiqueDepuis > v.depuis
  return (
    <div className="flex flex-col gap-4">
      {v.illisibles > 0 && <Alerte ton="attention">{t('{0} : les totaux sont incomplets.', pluriel(v.illisibles, t('journal n’a pas pu être lu'), t('journaux n’ont pas pu être lus')))}</Alerte>}

      {v.totaux.requetes === 0 ? (
        <Carte titre={t('Aucune activité')}>
          <p>{t('Les journaux ne montrent aucun échange avec Claude Code sur cette période.')}</p>
        </Carte>
      ) : (
        <>
          <Carte
            titre={t('Jetons')}
            aide={t('Les jetons sont les morceaux de texte que le modèle lit et écrit. {0}, {1} avec le modèle.', pluriel(v.totaux.sessions, 'session', 'sessions'), pluriel(v.totaux.requetes, t('échange'), t('échanges')))}
          >
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {MESURES.map((m) => (
                <div key={m.id} className="rounded-xl bg-surface-2 p-3">
                  <dt className="font-semibold">{m.libelle}</dt>
                  <dd className="text-2xl font-bold">
                    <Nombre n={v.totaux[m.id]} />
                  </dd>
                  <dd className="text-sm">{m.aide}</dd>
                </div>
              ))}
            </dl>
            <p>
              {v.cout ? (
                <>
                  {t('Coût estimé par Claude Code : au moins')}{' '}<strong>{v.cout.usd.toLocaleString(LOCALE, { style: 'currency', currency: 'USD' })}</strong>{t('{0} {1} sur {2} où il l’a noté. C’est une valeur au tarif public, pas votre facture.', t(', d’après'), pluriel(v.cout.sessions, 'session', 'sessions'), v.totaux.sessions)}
                </>
              ) : (
                t('Coût : indisponible. Claude Code ne l’a noté pour aucune session de la période.')
              )}
            </p>
          </Carte>

          {v.conseils.length > 0 && (
            <Carte titre={t('Conseils')}>
              <ul className="flex flex-col gap-2">
                {v.conseils.map((c) => {
                  const { texte, action, href } = conseil(c)
                  return (
                    <li key={c.sujet} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-2 p-3">
                      <p className="min-w-60 flex-1">{texte}</p>
                      {href.startsWith('#titre-') ? (
                        <Btn petit onClick={() => allerA(href.slice(1))}>
                          {action}
                        </Btn>
                      ) : (
                        <a className="btn btn-petit" href={href}>
                          {action}
                        </a>
                      )}
                    </li>
                  )
                })}
              </ul>
            </Carte>
          )}
        </>
      )}

      <Carte titre={t('Quotas de l’abonnement')} aide={t('Ils valent pour tout votre compte, quel que soit le projet choisi.')}>
        {v.quotas ? (
          <>
            <Quota libelle={t('5 heures')} part={v.quotas.cinqHeures} />
            <Quota libelle={t('7 jours')} part={v.quotas.septJours} />
            <p className="text-sm text-doux">{t('Relevé par l’application Claude le {0} : la situation a pu changer depuis.', dateCourte(v.quotas.releveLe))}</p>
          </>
        ) : (
          <p>{t('Indisponible : l’application Claude n’a enregistré aucun relevé sur cet ordinateur.')}</p>
        )}
        {v.limitesAtteintes > 0 && <p>{t('Limite atteinte {0} sur la période.', pluriel(v.limitesAtteintes, 'fois', 'fois'))}</p>}
      </Carte>

      {v.totaux.requetes > 0 && (
        <>
          {v.periode !== 'jour' && <ParJour jours={v.jours} />}

          <div className="grid gap-4 xl:grid-cols-2">
            <Carte titre={t('Par dossier')}>
              <Tableau
                legende={t('Jetons par dossier')}
                colonnes={[t('Dossier'), t('Sessions'), t('Au total'), t('Produits')]}
                lignes={v.projets
                  .filter((p) => projet === '' || p.cle === projet)
                  .slice(0, DOSSIERS_LISTES)
                  .map((p) => ({
                    cle: p.cle,
                    cellules: [
                      <span key="n" title={p.chemin}>
                        <Donnee>{p.nom}</Donnee>
                      </span>,
                      p.sessions,
                      <Nombre key="t" n={p.total} />,
                      <Nombre key="p" n={p.produits} />
                    ]
                  }))}
              />
              {autres > 0 && <p className="text-sm text-doux">{t('{0} dans la liste « Dossier ».', pluriel(autres, t('autre dossier, plus léger, se choisit'), t('autres dossiers, plus légers, se choisissent')))}</p>}
            </Carte>
            <Carte titre={t('Par modèle')}>
              <Tableau
                legende={t('Jetons par modèle')}
                colonnes={[t('Modèle'), t('Échanges'), t('Au total'), t('Produits')]}
                lignes={v.modeles.map((m) => ({ cle: m.nom, cellules: [<Donnee key="n">{m.nom}</Donnee>, entier(m.requetes), <Nombre key="t" n={m.total} />, <Nombre key="p" n={m.produits} />] }))}
              />
            </Carte>
          </div>

          <section aria-labelledby="titre-sessions" className="carte flex min-w-0 flex-col gap-3">
            <div>
              <h2 id="titre-sessions">{t('Sessions les plus lourdes')}</h2>
              <p className="text-sm text-doux">{t('La taille est celle de la conversation au dernier échange : plus elle grandit, plus chaque échange pèse.')}</p>
            </div>
            <Tableau
              legende={t('Sessions les plus lourdes')}
              colonnes={[t('Session'), t('Échanges'), t('Taille'), t('Au total')]}
              lignes={v.sessionsLourdes.map((s, i) => ({
                cle: `${s.debut}-${i}`,
                cellules: [
                  <span key="s">
                    <Donnee>{s.projet}</Donnee> · {dateJour(s.debut)}
                  </span>,
                  entier(s.requetes),
                  s.taille > 0 ? <Nombre key="c" n={s.taille} /> : '—',
                  <Nombre key="t" n={s.total} />
                ]
              }))}
            />
          </section>

          <div className="grid gap-4 xl:grid-cols-2">
            <Carte titre={t('Ce qui a servi')} aide={t('Skills et connexions dont les journaux gardent la trace sur la période, y compris ceux de l’application Claude elle-même.')}>
              {v.skills.length + v.connexions.length === 0 ? (
                <p>{t('Aucune trace sur la période.')}</p>
              ) : (
                <>
                  {v.skills.length > 0 && (
                    <Tableau legende={t('Skills qui ont servi')} colonnes={[t('Skill'), t('Sessions')]} lignes={v.skills.slice(0, 10).map((s) => ({ cle: s.nom, cellules: [<Donnee key="n">{s.nom}</Donnee>, s.sessions] }))} />
                  )}
                  {v.connexions.length > 0 && (
                    <Tableau
                      legende={t('Connexions qui ont servi')}
                      colonnes={[t('Connexion'), t('Appels')]}
                      lignes={v.connexions.slice(0, 10).map((c) => ({ cle: c.nom, cellules: [<Donnee key="n">{c.nom}</Donnee>, entier(c.appels)] }))}
                    />
                  )}
                </>
              )}
            </Carte>
            <section aria-labelledby="titre-dort" className="carte flex min-w-0 flex-col gap-3">
              <div>
                <h2 id="titre-dort">{t('Ce qui dort')}</h2>
                <p className="text-sm text-doux">{t('Installé pour tous vos projets, sans trace sur la période. Ce qu’apportent les extensions n’est pas compté ici.')}</p>
              </div>
              {projet !== '' ? (
                <p>{t('Affiché seulement pour l’ensemble des projets : ce qui vaut partout peut servir ailleurs.')}</p>
              ) : v.dormants.length === 0 ? (
                <p>{t('Rien : tout ce qui est suivi a laissé une trace.')}</p>
              ) : (
                <>
                  <ul className="flex flex-col divide-y divide-separateur">
                    {v.dormants.map((d) => (
                      <li key={`${d.genre}-${d.nom}`} className="flex justify-between gap-3 py-1.5">
                        <Donnee>{d.nom}</Donnee>
                        <span className="text-sm text-doux">{d.genre === 'skill' ? 'skill' : 'connexion'}</span>
                      </li>
                    ))}
                  </ul>
                  {v.dormants.some((d) => d.genre === 'skill') && (
                    <a className="btn btn-petit self-start" href={lien.etat}>
                      {t('Mettre des skills en sommeil')}
                    </a>
                  )}
                </>
              )}
            </section>
          </div>
        </>
      )}

      <p className="text-sm text-doux">
        {tronque && t('L’historique ne remonte qu’au {0} : la période affichée est incomplète. ', dateJour(v.historiqueDepuis!))}
        {t('La discussion dans l’application Claude n’est pas mesurée. Les petits appels que Claude Code fait pour lui-même (titres, résumés) ne sont pas écrits dans les journaux : ils manquent ici, surtout parmi les jetons nouveaux.')}
      </p>
    </div>
  )
}

function Accord({ onAccepter, occupe }: { onAccepter: () => void; occupe: boolean }) {
  return (
    <Carte titre={t('Activer la mesure')}>
      <p>{t('Claude Code note sur votre ordinateur ce que chaque échange a consommé. L’application peut le lire pour vous le montrer.')}</p>
      <ul className="list-disc pl-5">
        <li>{t('Gardé : des chiffres, des dates, et les noms des modèles, des dossiers, des skills et des connexions.')}</li>
        <li>{t('Jamais gardé ni affiché : le texte de vos conversations.')}</li>
        <li>{t('Rien n’est envoyé ailleurs, et vous pouvez tout effacer à tout moment.')}</li>
      </ul>
      <p className="text-sm text-doux">{t('La première lecture peut prendre une minute.')}</p>
      <div>
        <Btn ton="primaire" occupe={occupe} onClick={onAccepter}>
          {t('J’accepte, lire les journaux')}
        </Btn>
      </div>
    </Carte>
  )
}

export function TableauDeBord() {
  const [periode, setPeriode] = useState<PeriodeMesure>('semaine')
  const [projet, setProjet] = useState('')
  const [occupe, setOccupe] = useState(false)
  const [erreurAction, setErreurAction] = useState<string | null>(null)
  const [confirmer, setConfirmer] = useState(false)
  const mesure = useDonnees('mesure.lire', projet ? { periode, projet } : { periode })
  const vue = mesure.donnees
  const active = vue?.accord === true

  const accorder = async (accord: boolean) => {
    setOccupe(true)
    setErreurAction(null)
    try {
      await appeler('mesure.accorder', { accord })
      setConfirmer(false)
      setProjet('')
      mesure.recharger()
    } catch (e) {
      setErreurAction(messageErreur(e))
    } finally {
      setOccupe(false)
    }
  }

  const erreur = erreurAction ?? mesure.erreur
  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1>{t('Tableau de bord')}</h1>
        <p className="text-doux">{t('Ce que Claude Code a consommé, d’après ce qu’il note sur votre ordinateur.')}</p>
      </header>

      {erreur && (
        <Alerte ton="erreur" annonce>
          {erreur}
        </Alerte>
      )}

      {vue?.accord === false && <Accord occupe={occupe} onAccepter={() => void accorder(true)} />}

      {active && (
        <div className="flex flex-wrap items-end gap-4">
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 font-semibold">{t('Période')}</legend>
            <div className="flex flex-wrap gap-2">
              {PERIODES.map((p) => (
                <Btn key={p.id} petit ton={periode === p.id ? 'primaire' : 'neutre'} aria-pressed={periode === p.id} onClick={() => setPeriode(p.id)}>
                  {p.libelle}
                </Btn>
              ))}
            </div>
          </fieldset>
          <Champ libelle={t('Dossier')}>
            {(c) => (
              <select {...c} className="champ min-w-56" value={projet} onChange={(e) => setProjet(e.target.value)}>
                <option value="">{t('Tous')}</option>
                {vue.projets.map((p) => (
                  <option key={p.cle} value={p.cle}>
                    {p.nom}
                  </option>
                ))}
              </select>
            )}
          </Champ>
          <Btn ton="discret" onClick={mesure.recharger}>
            {t('Relire')}
          </Btn>
        </div>
      )}

      <p role="status" className="text-sm text-doux">
        {active && !mesure.chargement ? t('Relevé du {0}.', dateCourte(vue.luLe)) : ''}
      </p>

      {mesure.chargement ? <Chargement texte={t('Lecture en cours…')} /> : active && <Contenu v={vue} projet={projet} />}

      {active && (
        <div>
          <Btn ton="discret" onClick={() => setConfirmer(true)}>
            {t('Arrêter la mesure et effacer l’historique')}
          </Btn>
        </div>
      )}

      <Dialogue
        ouvert={confirmer}
        titre={t('Arrêter la mesure ?')}
        onFermer={() => setConfirmer(false)}
        pied={
          <>
            <Btn onClick={() => setConfirmer(false)}>{t('Annuler')}</Btn>
            <Btn ton="danger" occupe={occupe} onClick={() => void accorder(false)}>
              {t('Arrêter et effacer')}
            </Btn>
          </>
        }
      >
        <p>{t('L’historique gardé par l’application sera effacé. Les échanges que Claude Code a déjà supprimés de ses journaux ne pourront pas être retrouvés. Vos journaux, eux, ne sont pas touchés.')}</p>
      </Dialogue>
    </div>
  )
}
