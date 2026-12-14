// État des lieux : ce qui est installé pour Claude Code et l'application Claude. Il ne lit que ; les seuls changements
// sont ceux que la personne demande (sommeil, extensions, connexions), et ils se défont.
import { useId, useState, type ReactNode } from 'react'
import type { ChangementVue, DossierInventaire, EtatVerification, InventaireVue } from '@shared/contrat'
import { appeler, messageErreur, useDonnees } from '../api'
import { Alerte, Btn, Champ, Chargement, Donnee, Pastille, dateCourte, pluriel, useNotifs } from '../ui'
import { AjouterConnexion, SuiteVerification, VERIFICATIONS } from './Connexions'
import { AjouterOutil, RetirerOutil } from './Outils'
import { AjouterExtension, DialogueOu, JournalChangements, PRISE_EN_COMPTE, type Ou } from './Changements'

type Portee = InventaireVue['skills'][number]['portee']

const PORTEES: Record<Portee, string> = { partout: 'Tous vos projets', equipe: 'Ce dossier, partagé', ici: 'Ce dossier, vous seul', compte: 'Votre compte claude.ai' }
const SOMMEILS: Record<InventaireVue['skills'][number]['sommeil'], string | null> = {
  actif: null,
  'nom-seul': 'En retrait : seul son nom est lu',
  'sur-demande': 'Seulement à votre demande',
  eteint: 'Désactivé'
}
const ETATS: Record<InventaireVue['connexions'][number]['etat'], { libelle: string; ton: 'ok' | 'attention' | 'neutre' }> = {
  active: { libelle: 'Activée', ton: 'ok' },
  'en-sommeil': { libelle: 'En sommeil dans ce dossier', ton: 'neutre' },
  'a-approuver': { libelle: 'En attente de votre accord', ton: 'attention' },
  refusee: { libelle: 'Refusée', ton: 'neutre' }
}
const OUTILS: Record<string, string> = {
  git: 'Suivi des versions',
  gh: 'GitHub',
  node: 'Exécution de programmes JavaScript',
  npm: 'Installation de programmes JavaScript',
  python: 'Exécution de programmes Python',
  uv: 'Installation de programmes Python',
  winget: 'Installation de logiciels Windows',
  jq: 'Tri de fichiers de données',
  rg: 'Recherche dans les fichiers',
  pandoc: 'Conversion de documents',
  vercel: 'Mise en ligne de sites',
  netlify: 'Mise en ligne de sites',
  docker: 'Conteneurs',
  skillspector: 'Analyse approfondie de skills'
}

function phrase(a: InventaireVue['attention'][number]): ReactNode {
  const nom = <Donnee>{a.nom}</Donnee>
  switch (a.sujet) {
    case 'sans-demande':
      return 'Votre assistant agit sans vous demander la permission. Gardez les demandes tant que vous découvrez l’outil.'
    case 'cle-en-clair':
      return <>La connexion « {nom} » contient une clé écrite en clair dans un fichier de votre ordinateur.</>
    case 'skill-masque':
      return <>Deux skills s’appellent « {nom} » : celui de tous vos projets remplace celui de ce dossier.</>
    case 'consigne-longue':
      return (
        <>
          « {nom} » compte {a.lignes} lignes. Au-delà de 200, l’assistant suit moins bien les consignes et chaque échange pèse plus lourd.
        </>
      )
  }
}

type Connexion = InventaireVue['connexions'][number]

/** Chaque connexion : la vérifier à la demande, et la retirer si c'est l'application qui l'a ajoutée. */
function RubriqueConnexions({ v, dossier, ajouts, onChange }: { v: InventaireVue; dossier: DossierInventaire; ajouts: ChangementVue[]; onChange: () => void }) {
  const { toast } = useNotifs()
  const [occupe, setOccupe] = useState<string | null>(null)
  const [verifiees, setVerifiees] = useState<Record<string, EtatVerification>>({})
  const cle = (c: Connexion) => `${c.portee}-${c.nom}`
  const ajoutDe = (c: Connexion) =>
    ajouts.find((a) => a.nature === 'connexion' && (a.etat === 'fait' || a.etat === 'en-cours') && a.nom === c.nom && a.portee === c.portee && (c.portee === 'partout' || a.dossier === v.dossier))

  const verifier = async (c: Connexion) => {
    setOccupe(`v-${cle(c)}`)
    try {
      const { etat } = await appeler('connexions.verifier', { dossier, nom: c.nom, portee: c.portee })
      setVerifiees((x) => ({ ...x, [cle(c)]: etat }))
    } catch (e) {
      toast(messageErreur(e))
    } finally {
      setOccupe(null)
    }
  }
  const retirer = async (c: Connexion, id: string) => {
    setOccupe(`r-${cle(c)}`)
    try {
      const bilan = await appeler('changements.defaire', { id })
      toast(bilan.laisses[0]?.raison ?? `Connexion retirée. ${PRISE_EN_COMPTE}`)
      setVerifiees((x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== cle(c))))
    } catch (e) {
      toast(messageErreur(e))
    } finally {
      setOccupe(null)
      onChange()
    }
  }

  return (
    <Rubrique
      titre="Connexions à des services"
      nombre={v.connexions.length}
      aide="Elles permettent à l’assistant d’agir dans d’autres outils. « Vérifier » démarre la connexion pour voir si elle répond. Celles apportées par une extension sont comptées avec elle ; celles de votre compte claude.ai n’apparaissent pas ici."
      pied={v.claudeCode.length > 0 && <AjouterConnexion dossier={dossier} onChange={onChange} />}
    >
      {v.connexions.map((c) => {
        const ajout = ajoutDe(c)
        const etat = verifiees[cle(c)]
        return (
          <Ligne
            key={cle(c)}
            nom={<Donnee>{c.nom}</Donnee>}
            detail={
              <>
                {c.genre === 'en-ligne' ? 'Service en ligne : ' : 'Programme de l’ordinateur : '}
                <Donnee>{c.cible}</Donnee>
              </>
            }
            suite={etat && etat !== 'repond' && <SuiteVerification etat={etat} nom={c.nom} />}
          >
            <Pastille>{PORTEES[c.portee]}</Pastille>
            {c.remplacee ? <Pastille>Remplacée dans ce dossier</Pastille> : <Pastille ton={ETATS[c.etat].ton}>{ETATS[c.etat].libelle}</Pastille>}
            {etat && <Pastille ton={VERIFICATIONS[etat].ton}>{VERIFICATIONS[etat].libelle}</Pastille>}
            {ajout && <Pastille ton="info">Ajoutée par SkillManagement</Pastille>}
            {!c.remplacee && c.etat === 'active' && v.claudeCode.length > 0 && (
              <Btn petit occupe={occupe === `v-${cle(c)}`} onClick={() => void verifier(c)} aria-label={`Vérifier : ${c.nom}`}>
                Vérifier
              </Btn>
            )}
            {ajout && (
              <Btn petit occupe={occupe === `r-${cle(c)}`} onClick={() => void retirer(c, ajout.id)} aria-label={`Retirer la connexion : ${c.nom}`}>
                Retirer
              </Btn>
            )}
          </Ligne>
        )
      })}
    </Rubrique>
  )
}

/** Les outils trouvés ; ceux que l'application a installés peuvent être retirés. */
function RubriqueOutils({ v, ajouts, onChange }: { v: InventaireVue; ajouts: ChangementVue[]; onChange: () => void }) {
  const { toast } = useNotifs()
  const [occupe, setOccupe] = useState<string | null>(null)
  const presents = v.outils.filter((o) => o.present)

  const retirer = async (nom: string, id: string) => {
    setOccupe(nom)
    try {
      const bilan = await appeler('changements.defaire', { id })
      toast(bilan.laisses[0]?.raison ?? 'Outil retiré.')
    } catch (e) {
      toast(messageErreur(e))
    } finally {
      setOccupe(null)
      onChange()
    }
  }

  return (
    <Rubrique titre="Outils de l’ordinateur" nombre={presents.length} aide="Ceux que l’application sait reconnaître, parmi les plus courants avec un assistant." pied={<AjouterOutil onChange={onChange} />}>
      {presents.map((o) => {
        const ajout = ajouts.find((a) => a.nature === 'outil' && a.etat === 'fait' && a.nom === o.nom)
        return (
          <Ligne key={o.nom} nom={<Donnee>{o.nom}</Donnee>} detail={OUTILS[o.nom]}>
            {ajout && (
              <>
                <Pastille ton="info">Ajouté par SkillManagement</Pastille>
                <RetirerOutil nom={o.nom} libelle={`Retirer l’outil : ${o.nom}`} occupe={occupe === o.nom} onConfirmer={() => void retirer(o.nom, ajout.id)} />
              </>
            )}
          </Ligne>
        )
      })}
    </Rubrique>
  )
}

type Skill = InventaireVue['skills'][number]
type Extension = InventaireVue['extensions'][number]
type Demande = { genre: 'skill'; skill: Skill } | { genre: 'extension'; extension: Extension }

/** Les gestes « sommeil » et « désactiver », avec la question « où ? » quand les deux réponses ont un sens. */
function useGestes(dossier: DossierInventaire, onChange: () => void) {
  const { toast } = useNotifs()
  const [occupe, setOccupe] = useState<string | null>(null)
  const [aSituer, setASituer] = useState<Demande | null>(null)

  const agir = async (cle: string, action: () => Promise<{ message: string | null }>) => {
    setOccupe(cle)
    try {
      const { message } = await action()
      toast(message ?? `C’est fait. ${PRISE_EN_COMPTE}`)
    } catch (e) {
      toast(messageErreur(e))
    } finally {
      setOccupe(null)
      onChange()
    }
  }

  const endormir = (skill: Skill, ou: Ou) => void agir(`skill-${skill.nom}`, () => appeler('changements.skill', { dossier, nom: skill.nom, action: 'sommeil', ou }))
  const desactiver = (x: Extension, ou: Ou) => void agir(`ext-${x.nom}@${x.marche}`, () => appeler('changements.extension', { dossier, id: `${x.nom}@${x.marche}`, action: 'desactiver', ou }))
  // « Partout ou ici ? » ne se demande que pour un élément commun à tous les projets, un dossier étant examiné
  const situer = (d: Demande) => {
    const commun = (d.genre === 'skill' ? d.skill.portee : d.extension.portee) === 'partout'
    if (commun && dossier !== 'aucun') return setASituer(d)
    const ou: Ou = commun ? 'partout' : 'ici'
    if (d.genre === 'skill') endormir(d.skill, ou)
    else desactiver(d.extension, ou)
  }

  return {
    occupe,
    aSituer,
    fermer: () => setASituer(null),
    repondre: (ou: Ou) => {
      const d = aSituer
      setASituer(null)
      if (d?.genre === 'skill') endormir(d.skill, ou)
      else if (d) desactiver(d.extension, ou)
    },
    endormir: (skill: Skill) => situer({ genre: 'skill', skill }),
    reveiller: (skill: Skill) => void agir(`skill-${skill.nom}`, () => appeler('changements.skill', { dossier, nom: skill.nom, action: 'reveil', ou: 'partout' })),
    desactiver: (extension: Extension) => situer({ genre: 'extension', extension }),
    reactiver: (x: Extension) => void agir(`ext-${x.nom}@${x.marche}`, () => appeler('changements.extension', { dossier, id: `${x.nom}@${x.marche}`, action: 'activer', ou: 'partout' }))
  }
}

/** Une rubrique repliable : dépliée tant que la liste reste courte. */
function Rubrique({ titre, nombre, aide, pied, children }: { titre: string; nombre: number; aide: string; pied?: ReactNode; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="carte flex flex-col gap-2">
      <h2 id={id}>
        {titre} <span className="text-doux">({nombre})</span>
      </h2>
      <p className="text-sm text-doux">{aide}</p>
      {nombre === 0 ? (
        <p>Rien à signaler ici.</p>
      ) : (
        <details open={nombre <= 8}>
          <summary className="cursor-pointer font-semibold">Voir la liste</summary>
          <ul className="mt-2 flex flex-col divide-y divide-separateur">{children}</ul>
        </details>
      )}
      {pied}
    </section>
  )
}

function Ligne({ nom, detail, suite, children }: { nom: ReactNode; detail?: ReactNode; suite?: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
      <span className="min-w-0 flex-1">
        <span className="font-semibold break-words">{nom}</span>
        {detail && <span className="block text-sm break-words text-doux">{detail}</span>}
      </span>
      <span className="flex flex-wrap gap-1.5">{children}</span>
      {suite && <div className="w-full">{suite}</div>}
    </li>
  )
}

function Releve({ v, dossier, ajouts, onChange }: { v: InventaireVue; dossier: DossierInventaire; ajouts: ChangementVue[]; onChange: () => void }) {
  const gestes = useGestes(dossier, onChange)
  const origines = { commande: 'en terminal', application: 'dans l’application Claude' }
  return (
    <div className="flex flex-col gap-4">
      {v.claudeCode.length === 0 ? (
        <Alerte ton="attention">Claude Code n’a pas été trouvé sur cet ordinateur.</Alerte>
      ) : (
        <p>
          Claude Code :{' '}
          {v.claudeCode.map((c, i) => (
            <span key={c.origine}>
              {i > 0 && ' et '}
              version <Donnee>{c.version ?? 'inconnue'}</Donnee> {origines[c.origine]}
            </span>
          ))}
          .
        </p>
      )}

      {v.illisibles.length > 0 && (
        <Alerte ton="attention">
          <p className="font-semibold">Certains fichiers n’ont pas pu être lus : leur contenu manque ci-dessous.</p>
          <ul>
            {v.illisibles.map((f) => (
              <li key={f}>
                <Donnee>{f}</Donnee>
              </li>
            ))}
          </ul>
        </Alerte>
      )}

      <section aria-labelledby="titre-attention" className="carte flex flex-col gap-2">
        <h2 id="titre-attention">Points d’attention</h2>
        {v.attention.length === 0 ? (
          <p>Aucun dans ce que l’application a pu lire.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {v.attention.map((a, i) => (
              <li key={i}>
                <Alerte ton="attention">{phrase(a)}</Alerte>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Rubrique titre="Skills" nombre={v.skills.length} aide="Des savoir-faire que l’assistant charge quand il en a besoin. En sommeil, un skill ne lui est plus proposé, mais vous pouvez toujours le lancer. Ceux qu’apporte une extension sont comptés avec elle.">
        {v.skills.map((s) => (
          <Ligne key={`${s.portee}-${s.nom}`} nom={<Donnee>{s.nom}</Donnee>} detail={s.description && <Donnee>{s.description}</Donnee>}>
            <Pastille>{PORTEES[s.portee]}</Pastille>
            {s.pose && <Pastille ton="info">Installé par SkillManagement</Pastille>}
            {s.masque && <Pastille ton="attention">Remplacé par un autre</Pastille>}
            {SOMMEILS[s.sommeil] && <Pastille>{SOMMEILS[s.sommeil]}</Pastille>}
            {s.portee !== 'compte' && s.sommeil === 'actif' && (
              <Btn petit occupe={gestes.occupe === `skill-${s.nom}`} onClick={() => gestes.endormir(s)} aria-label={`Mettre en sommeil : ${s.nom}`}>
                Mettre en sommeil
              </Btn>
            )}
            {s.portee !== 'compte' && s.sommeilRegle && (
              <Btn petit occupe={gestes.occupe === `skill-${s.nom}`} onClick={() => gestes.reveiller(s)} aria-label={`Réveiller : ${s.nom}`}>
                Réveiller
              </Btn>
            )}
          </Ligne>
        ))}
      </Rubrique>

      <Rubrique
        titre="Extensions"
        nombre={v.extensions.length}
        aide={`Des ensembles prêts à l’emploi : skills, connexions et automatismes.${v.extensionsPartielles ? ' Liste partielle : les extensions de votre compte claude.ai n’ont pas pu être lues.' : ''}`}
        pied={v.claudeCode.length > 0 && <AjouterExtension dossier={dossier} onChange={onChange} />}
      >
        {v.extensions.map((e) => (
          <Ligne
            key={`${e.nom}@${e.marche}`}
            nom={<Donnee>{e.nom}</Donnee>}
            detail={[e.marche === 'builtin' ? 'Fournie avec Claude Code' : null, e.skills > 0 ? pluriel(e.skills, 'skill', 'skills') : null, e.connexions > 0 ? pluriel(e.connexions, 'connexion', 'connexions') : null].filter(Boolean).join(', ')}
          >
            <Pastille>{PORTEES[e.portee]}</Pastille>
            <Pastille ton={e.active ? 'ok' : 'neutre'}>{e.active ? 'Activée' : 'Désactivée'}</Pastille>
            {e.portee !== 'compte' && e.marche !== 'builtin' && (
              <Btn
                petit
                occupe={gestes.occupe === `ext-${e.nom}@${e.marche}`}
                onClick={() => (e.active ? gestes.desactiver(e) : gestes.reactiver(e))}
                aria-label={`${e.active ? 'Désactiver' : 'Réactiver'} : ${e.nom}`}
              >
                {e.active ? 'Désactiver' : 'Réactiver'}
              </Btn>
            )}
          </Ligne>
        ))}
      </Rubrique>

      <RubriqueConnexions v={v} dossier={dossier} ajouts={ajouts} onChange={onChange} />

      <Rubrique titre="Consignes" nombre={v.consignes.length} aide="Des textes que l’assistant relit à chaque session.">
        {v.consignes.map((c) => (
          <Ligne key={`${c.portee}-${c.chemin}`} nom={<Donnee>{c.chemin}</Donnee>} detail={pluriel(c.lignes, 'ligne', 'lignes')}>
            <Pastille>{PORTEES[c.portee]}</Pastille>
          </Ligne>
        ))}
      </Rubrique>

      <Rubrique titre="Protections" nombre={v.protections.length} aide={`Ce que l’assistant n’a pas le droit de faire. Actions autorisées d’avance : ${v.autorisations}.`}>
        {v.protections.map((p, i) => (
          <Ligne key={i} nom={<Donnee>{p.regle}</Donnee>}>
            <Pastille>{PORTEES[p.portee]}</Pastille>
          </Ligne>
        ))}
      </Rubrique>

      <Rubrique
        titre="Automatismes"
        nombre={v.automatismes.reduce((n, a) => n + a.nombre, 0)}
        aide={`Des programmes lancés tout seuls à certains moments. Ceux qu’apporte une extension ne sont pas détaillés ici.${v.barreEtat ? ' Une barre d’état personnalisée est aussi réglée (visible en terminal seulement).' : ''}`}
      >
        {v.automatismes.map((a) => (
          <Ligne key={`${a.portee}-${a.evenement}`} nom={<Donnee>{a.evenement}</Donnee>} detail={pluriel(a.nombre, 'programme', 'programmes')}>
            <Pastille>{PORTEES[a.portee]}</Pastille>
          </Ligne>
        ))}
      </Rubrique>

      <RubriqueOutils v={v} ajouts={ajouts} onChange={onChange} />

      {v.application.presente && (
        <Rubrique titre="Application Claude (discussion)" nombre={v.application.connexions.length} aide="Les connexions réglées pour la discussion dans l’application Claude.">
          {v.application.connexions.map((c) => (
            <Ligne key={c.nom} nom={<Donnee>{c.nom}</Donnee>} detail={<Donnee>{c.cible}</Donnee>}>
              {c.cleEnClair && <Pastille ton="attention">Clé écrite en clair</Pastille>}
            </Ligne>
          ))}
        </Rubrique>
      )}

      <DialogueOu
        key={gestes.aSituer ? 'ouvert' : 'ferme'}
        titre={gestes.aSituer === null ? null : gestes.aSituer.genre === 'skill' ? 'Mettre en sommeil' : 'Désactiver l’extension'}
        verbe={gestes.aSituer?.genre === 'extension' ? 'Désactiver' : 'Mettre en sommeil'}
        onChoisir={gestes.repondre}
        onFermer={gestes.fermer}
      />
    </div>
  )
}

export function EtatDesLieux() {
  const [dossier, setDossier] = useState<DossierInventaire>('aucun')
  const [choisi, setChoisi] = useState(false)
  const [erreurChoix, setErreurChoix] = useState<string | null>(null)
  const projets = useDonnees('projets.liste', {})
  const releve = useDonnees('inventaire.lire', { dossier })
  const changements = useDonnees('changements.liste')
  const relire = () => {
    releve.recharger()
    changements.recharger()
  }

  const avecDossier = (projets.donnees ?? []).filter((c) => c.projet.dossiers['claude-code'])
  const valeur = typeof dossier === 'string' ? dossier : dossier.projetId

  const choisirDossier = async () => {
    setErreurChoix(null)
    try {
      if (!(await appeler('inventaire.choisirDossier'))) return
      setChoisi(true)
      setDossier('choisi')
      // Le même choix « dossier choisi » peut désigner un autre dossier : on relit dans tous les cas
      releve.recharger()
    } catch (e) {
      setErreurChoix(messageErreur(e))
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1>État des lieux</h1>
        <p className="text-doux">Ce qui est installé pour votre assistant. Rien ne change sans votre demande, et ce que l’application change ici peut être défait.</p>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <Champ libelle="Dossier examiné">
          {(c) => (
            <select
              {...c}
              className="champ min-w-72"
              value={valeur}
              onChange={(e) => setDossier(e.target.value === 'aucun' || e.target.value === 'choisi' ? e.target.value : { projetId: e.target.value })}
            >
              <option value="aucun">Aucun : seulement ce qui vaut pour tous vos projets</option>
              {choisi && <option value="choisi">Le dossier que vous avez choisi</option>}
              {avecDossier.map((p) => (
                <option key={p.projet.id} value={p.projet.id}>
                  {p.projet.nom}
                </option>
              ))}
            </select>
          )}
        </Champ>
        <Btn onClick={() => void choisirDossier()}>Choisir un dossier…</Btn>
        <Btn ton="discret" onClick={relire}>
          Relire
        </Btn>
      </div>

      {(erreurChoix ?? releve.erreur) && (
        <Alerte ton="erreur" annonce>
          {erreurChoix ?? releve.erreur}
        </Alerte>
      )}

      <p role="status" className="text-sm text-doux">
        {releve.donnees && !releve.chargement ? (
          <>
            Relevé du {dateCourte(releve.donnees.luLe)}
            {releve.donnees.dossier && (
              <>
                {' '}
                pour <Donnee>{releve.donnees.dossier}</Donnee>
              </>
            )}
            .
          </>
        ) : (
          ''
        )}
      </p>

      {changements.donnees && <JournalChangements liste={changements.donnees} onChange={relire} />}

      {releve.chargement ? <Chargement texte="Lecture en cours…" /> : releve.donnees && !releve.erreur && <Releve v={releve.donnees} dossier={dossier} ajouts={changements.donnees ?? []} onChange={relire} />}
    </div>
  )
}
