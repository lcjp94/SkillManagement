// État des lieux : ce qui est installé pour Claude Code et l'application Claude. Il ne lit que ; les seuls changements
// sont ceux que la personne demande (sommeil, extensions, connexions), et ils se défont.
import { useState, type ReactNode } from 'react'
import type { ChangementVue, DossierInventaire, EtatVerification, InventaireVue } from '@shared/contrat'
import { appeler, messageErreur, useDonnees } from '../api'
import { Alerte, Btn, Champ, Chargement, Donnee, Pastille, dateCourte, pluriel, useNotifs } from '../ui'
import { useGeste } from '../geste'
import { RubriquesApplication } from './ApplicationClaude'
import { AjouterConnexion, SuiteVerification, VERIFICATIONS } from './Connexions'
import { AjouterOutil, RetirerOutil } from './Outils'
import { Ligne, Rubrique } from './Rubrique'
import { AjouterExtension, DialogueOu, JournalChangements, PRISE_EN_COMPTE, type Ou } from './Changements'
import { t } from '../i18n'

type Portee = InventaireVue['skills'][number]['portee']

const PORTEES: Record<Portee, string> = { partout: t('Tous vos projets'), equipe: t('Ce dossier, partagé'), ici: t('Ce dossier, vous seul'), compte: t('Votre compte claude.ai') }
const SOMMEILS: Record<InventaireVue['skills'][number]['sommeil'], string | null> = {
  actif: null,
  'nom-seul': t('En retrait : seul son nom est lu'),
  'sur-demande': t('Seulement à votre demande'),
  eteint: t('Désactivé')
}
const ETATS: Record<InventaireVue['connexions'][number]['etat'], { libelle: string; ton: 'ok' | 'attention' | 'neutre' }> = {
  active: { libelle: t('Activée'), ton: 'ok' },
  'en-sommeil': { libelle: t('En sommeil dans ce dossier'), ton: 'neutre' },
  'a-approuver': { libelle: t('En attente de votre accord'), ton: 'attention' },
  refusee: { libelle: t('Refusée'), ton: 'neutre' }
}
const OUTILS: Record<string, string> = {
  git: t('Suivi des versions'),
  gh: 'GitHub',
  node: t('Exécution de programmes JavaScript'),
  npm: t('Installation de programmes JavaScript'),
  python: t('Exécution de programmes Python'),
  uv: t('Installation de programmes Python'),
  winget: t('Installation de logiciels Windows'),
  brew: t('Installation de logiciels macOS'),
  jq: t('Tri de fichiers de données'),
  rg: t('Recherche dans les fichiers'),
  pandoc: t('Conversion de documents'),
  vercel: t('Mise en ligne de sites'),
  netlify: t('Mise en ligne de sites'),
  docker: t('Conteneurs'),
  skillspector: t('Analyse approfondie de skills')
}

function phrase(a: InventaireVue['attention'][number]): ReactNode {
  const nom = <Donnee>{a.nom}</Donnee>
  switch (a.sujet) {
    case 'sans-demande':
      return t('Votre assistant agit sans vous demander la permission. Gardez les demandes tant que vous découvrez l’outil.')
    case 'cle-en-clair':
      return <>{t('La connexion « {0} » contient une clé écrite en clair dans un fichier de votre ordinateur.', nom)}</>
    case 'skill-masque':
      return <>{t('Deux skills s’appellent « {0} » : celui de tous vos projets remplace celui de ce dossier.', nom)}</>
    case 'consigne-longue':
      return (
        <>
          {t('« {0} » compte {1} lignes. Au-delà de 200, l’assistant suit moins bien les consignes et chaque échange pèse plus lourd.', nom, a.lignes)}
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
      toast(bilan.laisses[0]?.raison ?? t('Connexion retirée. {0}', PRISE_EN_COMPTE))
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
      titre={t('Connexions à des services')}
      nombre={v.connexions.length}
      aide={t('Elles permettent à l’assistant d’agir dans d’autres outils. « Vérifier » démarre la connexion pour voir si elle répond. Celles apportées par une extension sont comptées avec elle ; celles de votre compte claude.ai n’apparaissent pas ici.')}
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
                {c.genre === 'en-ligne' ? t('Service en ligne : ') : t('Programme de l’ordinateur : ')}
                <Donnee>{c.cible}</Donnee>
              </>
            }
            suite={etat && etat !== 'repond' && <SuiteVerification etat={etat} nom={c.nom} />}
          >
            <Pastille>{PORTEES[c.portee]}</Pastille>
            {c.remplacee ? <Pastille>{t('Remplacée dans ce dossier')}</Pastille> : <Pastille ton={ETATS[c.etat].ton}>{ETATS[c.etat].libelle}</Pastille>}
            {etat && <Pastille ton={VERIFICATIONS[etat].ton}>{VERIFICATIONS[etat].libelle}</Pastille>}
            {ajout && <Pastille ton="info">{t('Ajoutée par SkillManagement')}</Pastille>}
            {!c.remplacee && c.etat === 'active' && v.claudeCode.length > 0 && (
              <Btn petit occupe={occupe === `v-${cle(c)}`} onClick={() => void verifier(c)} aria-label={t('Vérifier : {0}', c.nom)}>
                {t('Vérifier')}
              </Btn>
            )}
            {ajout && (
              <Btn petit occupe={occupe === `r-${cle(c)}`} onClick={() => void retirer(c, ajout.id)} aria-label={t('Retirer la connexion : {0}', c.nom)}>
                {t('Retirer')}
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
      toast(bilan.laisses[0]?.raison ?? t('Outil retiré.'))
    } catch (e) {
      toast(messageErreur(e))
    } finally {
      setOccupe(null)
      onChange()
    }
  }

  return (
    <Rubrique titre={t('Outils de l’ordinateur')} nombre={presents.length} aide={t('Ceux que l’application sait reconnaître, parmi les plus courants avec un assistant.')} pied={<AjouterOutil onChange={onChange} />}>
      {presents.map((o) => {
        const ajout = ajouts.find((a) => a.nature === 'outil' && a.etat === 'fait' && a.nom === o.nom)
        return (
          <Ligne key={o.nom} nom={<Donnee>{o.nom}</Donnee>} detail={OUTILS[o.nom]}>
            {ajout && (
              <>
                <Pastille ton="info">{t('Ajouté par SkillManagement')}</Pastille>
                <RetirerOutil nom={o.nom} libelle={t('Retirer l’outil : {0}', o.nom)} occupe={occupe === o.nom} onConfirmer={() => void retirer(o.nom, ajout.id)} />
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
  const { occupe, agir: geste } = useGeste(onChange)
  const [aSituer, setASituer] = useState<Demande | null>(null)

  const agir = (cle: string, action: () => Promise<{ message: string | null }>) => geste(cle, async () => (await action()).message ?? t('C’est fait. {0}', PRISE_EN_COMPTE))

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
function Releve({ v, dossier, ajouts, onChange }: { v: InventaireVue; dossier: DossierInventaire; ajouts: ChangementVue[]; onChange: () => void }) {
  const gestes = useGestes(dossier, onChange)
  const origines = { commande: 'en terminal', application: t('dans l’application Claude') }
  return (
    <div className="flex flex-col gap-4">
      {v.claudeCode.length === 0 ? (
        <Alerte ton="attention">{t('Claude Code n’a pas été trouvé sur cet ordinateur.')}</Alerte>
      ) : (
        <p>
          {t('Claude Code :')}{' '}
          {v.claudeCode.map((c, i) => (
            <span key={c.origine}>
              {i > 0 && t(' et ')}
              {t('version')}{' '}<Donnee>{c.version ?? t('inconnue')}</Donnee> {origines[c.origine]}
            </span>
          ))}
          .
        </p>
      )}

      {v.illisibles.length > 0 && (
        <Alerte ton="attention">
          <p className="font-semibold">{t('Certains fichiers n’ont pas pu être lus : leur contenu manque ci-dessous.')}</p>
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
        <h2 id="titre-attention">{t('Points d’attention')}</h2>
        {v.attention.length === 0 ? (
          <p>{t('Aucun dans ce que l’application a pu lire.')}</p>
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

      <Rubrique titre={t('Skills')} nombre={v.skills.length} aide={t('Des savoir-faire que l’assistant charge quand il en a besoin. En sommeil, un skill ne lui est plus proposé, mais vous pouvez toujours le lancer. Ceux qu’apporte une extension sont comptés avec elle.')}>
        {v.skills.map((s) => (
          <Ligne key={`${s.portee}-${s.nom}`} nom={<Donnee>{s.nom}</Donnee>} detail={s.description && <Donnee>{s.description}</Donnee>}>
            <Pastille>{PORTEES[s.portee]}</Pastille>
            {s.pose && <Pastille ton="info">{t('Installé par SkillManagement')}</Pastille>}
            {s.masque && <Pastille ton="attention">{t('Remplacé par un autre')}</Pastille>}
            {SOMMEILS[s.sommeil] && <Pastille>{SOMMEILS[s.sommeil]}</Pastille>}
            {s.portee !== 'compte' && s.sommeil === 'actif' && (
              <Btn petit occupe={gestes.occupe === `skill-${s.nom}`} onClick={() => gestes.endormir(s)} aria-label={t('Mettre en sommeil : {0}', s.nom)}>
                {t('Mettre en sommeil')}
              </Btn>
            )}
            {s.portee !== 'compte' && s.sommeilRegle && (
              <Btn petit occupe={gestes.occupe === `skill-${s.nom}`} onClick={() => gestes.reveiller(s)} aria-label={t('Réveiller : {0}', s.nom)}>
                {t('Réveiller')}
              </Btn>
            )}
          </Ligne>
        ))}
      </Rubrique>

      <Rubrique
        titre={t('Extensions')}
        nombre={v.extensions.length}
        aide={t('Des ensembles prêts à l’emploi : skills, connexions et automatismes.{0}', v.extensionsPartielles ? t(' Liste partielle : les extensions de votre compte claude.ai n’ont pas pu être lues.') : '')}
        pied={v.claudeCode.length > 0 && <AjouterExtension dossier={dossier} onChange={onChange} />}
      >
        {v.extensions.map((e) => (
          <Ligne
            key={`${e.nom}@${e.marche}`}
            nom={<Donnee>{e.nom}</Donnee>}
            detail={[e.marche === 'builtin' ? t('Fournie avec Claude Code') : null, e.skills > 0 ? pluriel(e.skills, 'skill', 'skills') : null, e.connexions > 0 ? pluriel(e.connexions, 'connexion', 'connexions') : null].filter(Boolean).join(', ')}
          >
            <Pastille>{PORTEES[e.portee]}</Pastille>
            <Pastille ton={e.active ? 'ok' : 'neutre'}>{e.active ? t('Activée') : t('Désactivée')}</Pastille>
            {e.portee !== 'compte' && e.marche !== 'builtin' && (
              <Btn
                petit
                occupe={gestes.occupe === `ext-${e.nom}@${e.marche}`}
                onClick={() => (e.active ? gestes.desactiver(e) : gestes.reactiver(e))}
                aria-label={`${e.active ? t('Désactiver') : t('Réactiver')} : ${e.nom}`}
              >
                {e.active ? t('Désactiver') : t('Réactiver')}
              </Btn>
            )}
          </Ligne>
        ))}
      </Rubrique>

      <RubriqueConnexions v={v} dossier={dossier} ajouts={ajouts} onChange={onChange} />

      <Rubrique titre={t('Consignes')} nombre={v.consignes.length} aide={t('Des textes que l’assistant relit à chaque session.')}>
        {v.consignes.map((c) => (
          <Ligne key={`${c.portee}-${c.chemin}`} nom={<Donnee>{c.chemin}</Donnee>} detail={pluriel(c.lignes, 'ligne', 'lignes')}>
            <Pastille>{PORTEES[c.portee]}</Pastille>
          </Ligne>
        ))}
      </Rubrique>

      <Rubrique titre={t('Protections')} nombre={v.protections.length} aide={t('Ce que l’assistant n’a pas le droit de faire. Actions autorisées d’avance : {0}.', v.autorisations)}>
        {v.protections.map((p, i) => (
          <Ligne key={i} nom={<Donnee>{p.regle}</Donnee>}>
            <Pastille>{PORTEES[p.portee]}</Pastille>
          </Ligne>
        ))}
      </Rubrique>

      <Rubrique
        titre={t('Automatismes')}
        nombre={v.automatismes.reduce((n, a) => n + a.nombre, 0)}
        aide={t('Des programmes lancés tout seuls à certains moments. Ceux qu’apporte une extension ne sont pas détaillés ici.{0}', v.barreEtat ? t(' Une barre d’état personnalisée est aussi réglée (visible en terminal seulement).') : '')}
      >
        {v.automatismes.map((a) => (
          <Ligne key={`${a.portee}-${a.evenement}`} nom={<Donnee>{a.evenement}</Donnee>} detail={pluriel(a.nombre, 'programme', 'programmes')}>
            <Pastille>{PORTEES[a.portee]}</Pastille>
          </Ligne>
        ))}
      </Rubrique>

      <RubriqueOutils v={v} ajouts={ajouts} onChange={onChange} />

      <RubriquesApplication v={v} onChange={onChange} />

      <DialogueOu
        key={gestes.aSituer ? 'ouvert' : 'ferme'}
        titre={gestes.aSituer === null ? null : gestes.aSituer.genre === 'skill' ? 'Mettre en sommeil' : t('Désactiver l’extension')}
        verbe={gestes.aSituer?.genre === 'extension' ? t('Désactiver') : 'Mettre en sommeil'}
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
        <h1>{t('État des lieux')}</h1>
        <p className="text-doux">{t('Ce qui est installé pour votre assistant. Rien ne change sans votre demande, et ce que l’application change ici peut être défait.')}</p>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <Champ libelle={t('Dossier examiné')}>
          {(c) => (
            <select
              {...c}
              className="champ min-w-72"
              value={valeur}
              onChange={(e) => setDossier(e.target.value === 'aucun' || e.target.value === 'choisi' ? e.target.value : { projetId: e.target.value })}
            >
              <option value="aucun">{t('Aucun : seulement ce qui vaut pour tous vos projets')}</option>
              {choisi && <option value="choisi">{t('Le dossier que vous avez choisi')}</option>}
              {avecDossier.map((p) => (
                <option key={p.projet.id} value={p.projet.id}>
                  {p.projet.nom}
                </option>
              ))}
            </select>
          )}
        </Champ>
        <Btn onClick={() => void choisirDossier()}>{t('Choisir un dossier…')}</Btn>
        <Btn ton="discret" onClick={relire}>
          {t('Relire')}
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
            {t('Relevé du {0}', dateCourte(releve.donnees.luLe))}
            {releve.donnees.dossier && (
              <>
                {' '}
                {t('pour')}{' '}<Donnee>{releve.donnees.dossier}</Donnee>
              </>
            )}
            .
          </>
        ) : (
          ''
        )}
      </p>

      {changements.donnees && <JournalChangements liste={changements.donnees} onChange={relire} />}

      {releve.chargement ? <Chargement texte={t('Lecture en cours…')} /> : releve.donnees && !releve.erreur && <Releve v={releve.donnees} dossier={dossier} ajouts={changements.donnees ?? []} onChange={relire} />}
    </div>
  )
}
