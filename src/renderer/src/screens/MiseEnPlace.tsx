// Mise en place d'un projet : skills, outils puis connexions, un par un, chacun vérifié ; ensuite la première demande.
// Rien n'est mémorisé ici : à chaque retour, ce qui est installé est relu sur le disque et l'ordinateur.
import { Check, Copy, Download } from 'lucide-react'
import { useState } from 'react'
import type { DeploiementVue, EtatVerification, Sortie } from '@shared/contrat'
import { appeler, messageErreur, useDonnees } from '../api'
import { lien } from '../routes'
import { Alerte, Btn, CaseCarte, Champ, Chargement, Donnee, Pastille, pluriel, useNotifs } from '../ui'
import { PRISE_EN_COMPTE } from './Changements'
import { SuiteVerification, type Portee } from './Connexions'
import { DetailElement } from './Equipement'
import { t } from '../i18n'

type Element = Sortie<'assistant.etat'>['elements'][number]

interface Suivi {
  enCours?: boolean
  /** Ce qui est en cours, si ce n'est pas une installation. */
  texte?: string
  erreur?: string
  /** Ce qui reste à faire après une installation réussie. */
  note?: string
  verification?: EtatVerification
}

const cleElement = (e: Element): string => `${e.genre}:${e.id}`

/** Les skills d'un assistant : ce qui sera écrit est montré avant de l'être. */
function Skills({ projetId, d, suivi, onDossier }: { projetId: string; d: DeploiementVue; suivi: Suivi | undefined; onDossier: () => void }) {
  const apercu = useDonnees('deploiement.apercu', { projetId, assistant: d.assistant }, d.dossier !== null && d.aInstaller.length > 0)
  const fichiers = apercu.donnees?.apercu.lignes.filter((l) => l.action !== 'unchanged') ?? []
  return (
    <li className="carte flex flex-col gap-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-semibold">
          {t('Skills pour')}{' '}<Donnee>{d.libelle}</Donnee>
        </h3>
        {d.dossier !== null && d.aInstaller.length === 0 ? (
          <Pastille ton="ok">{pluriel(d.installes.length, t('installé'), t('installés'))}</Pastille>
        ) : (
          <Pastille ton="attention">{pluriel(d.aInstaller.length, t('à installer'), t('à installer'))}</Pastille>
        )}
      </div>
      {d.dossier === null ? (
        <div>
          <Btn petit onClick={onDossier}>
            {t('Choisir le dossier')}
          </Btn>
        </div>
      ) : (
        <p className="text-sm break-words text-doux">
          {d.partout ? t('Pour tous vos projets') : <Donnee>{d.dossier}</Donnee>}
        </p>
      )}
      {apercu.erreur && <Alerte ton="erreur">{apercu.erreur}</Alerte>}
      {d.aInstaller.length > 0 && fichiers.length > 0 && (
        <details className="text-sm">
          <summary>{pluriel(fichiers.length, t('fichier sera écrit'), t('fichiers seront écrits'))}</summary>
          <ul className="mt-1 text-doux">
            {fichiers.map((l) => (
              <li key={l.chemin}>
                <Donnee>{l.chemin}</Donnee>
              </li>
            ))}
          </ul>
        </details>
      )}
      {suivi?.enCours && <Chargement texte={t('Installation des skills…')} />}
      {suivi?.erreur && (
        <Alerte ton="erreur" annonce>
          {suivi.erreur}
        </Alerte>
      )}
      {suivi?.note && (
        <Alerte ton="attention">
          {suivi.note} <a className="underline" href={lien.projet(projetId, 'deploiements')}>{t('Ouvrir « Déploiements »')}</a>
        </Alerte>
      )}
    </li>
  )
}

function Ligne({ e, suivi, onVerifier }: { e: Element; suivi: Suivi | undefined; onVerifier?: () => void }) {
  return (
    <li className="carte flex flex-col gap-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="font-semibold">
          {e.genre === 'outil' ? t('Outil') : t('Connexion')} : <Donnee>{e.nom}</Donnee>
        </h3>
        {e.present ? <Pastille ton="ok">{e.parNous ? t('Ajouté') : t('Déjà là')}</Pastille> : <Pastille ton="attention">{t('À installer')}</Pastille>}
      </div>
      {!e.present && <DetailElement element={e} />}
      {suivi?.enCours && <Chargement texte={suivi.texte ?? t('Installation en cours, cela peut prendre plusieurs minutes. Laissez l’application ouverte.')} />}
      {suivi?.erreur && (
        <Alerte ton="erreur" annonce>
          {suivi.erreur}
        </Alerte>
      )}
      {suivi?.verification && <SuiteVerification etat={suivi.verification} nom={e.id} />}
      {suivi?.note && <Alerte ton="attention">{suivi.note}</Alerte>}
      {onVerifier && !suivi?.enCours && (
        <div>
          <Btn petit onClick={onVerifier} aria-label={t('Vérifier : {0}', e.nom)}>
            {t('Vérifier')}
          </Btn>
        </div>
      )}
      {e.present && e.commandeCompte && (
        <p className="text-sm">
          {t('Pour le relier à votre compte, ouvrez l’« Invite de commandes » de Windows et tapez')}{' '}<Donnee>{e.commandeCompte}</Donnee>.
        </p>
      )}
    </li>
  )
}

export function MiseEnPlace({ id }: { id: string }) {
  const fiche = useDonnees('projets.fiche', { id })
  const etat = useDonnees('assistant.etat', { projetId: id })
  const { toast, annoncer } = useNotifs()
  const [suivis, setSuivis] = useState<Record<string, Suivi>>({})
  const [accord, setAccord] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [porteeChoisie, setPortee] = useState<Portee | null>(null)

  const erreur = fiche.erreur ?? etat.erreur
  if (!fiche.donnees || !etat.donnees) {
    return (
      <div className="flex flex-col gap-4">
        <a href={lien.projets}>{t('← Projets')}</a>
        <h1>{t('Mise en place')}</h1>
        {erreur ? (
          <Alerte ton="erreur" annonce>
            {erreur}
          </Alerte>
        ) : (
          <Chargement texte={t('Lecture de ce qui est déjà là…')} />
        )}
      </div>
    )
  }

  const { projet, deploiements } = fiche.donnees
  const { elements, demande } = etat.donnees
  const dossierClaude = deploiements.find((d) => d.assistant === 'claude-code')?.partout ? undefined : projet.dossiers['claude-code']
  const portee: Portee = porteeChoisie ?? (dossierClaude ? 'ici' : 'partout')
  const aInstaller = elements.filter((e) => !e.present)
  const skillsAInstaller = deploiements.filter((d) => d.dossier !== null && d.aInstaller.length > 0)
  const connexions = aInstaller.filter((e) => e.genre === 'connexion')
  const rienAFaire = aInstaller.length === 0 && deploiements.every((d) => d.dossier !== null && d.aInstaller.length === 0)

  const recharger = () => {
    fiche.recharger()
    etat.recharger()
  }
  const suivre = (cle: string, suivi: Suivi) => setSuivis((s) => ({ ...s, [cle]: suivi }))

  const choisirDossier = async (assistant: DeploiementVue['assistant']) => {
    try {
      const racine = await appeler('dossier.choisir')
      if (racine) await appeler('deploiement.apercu', { projetId: id, assistant, racine })
      recharger()
    } catch (e) {
      toast(messageErreur(e))
    }
  }

  const installerElement = async (e: Element): Promise<void> => {
    if (e.genre === 'outil') {
      const r = await appeler('outils.ajouter', { id: e.id, accord: true, projetId: id })
      suivre(cleElement(e), r.lancee === false ? { note: t('Il ne se lance pas encore depuis l’application : fermez votre session Windows, rouvrez-la, puis revenez ici.') } : {})
      return
    }
    const dossier = portee === 'partout' ? ('aucun' as const) : { projetId: id }
    const { nom } = await appeler('connexions.ajouter', { dossier, portee, projetId: id, choix: { id: e.id } })
    const { etat: verification } = await appeler('connexions.verifier', { dossier, nom, portee })
    suivre(cleElement(e), { verification })
  }

  const verifier = async (e: Element & { branchement: NonNullable<Element['branchement']> }) => {
    const cle = cleElement(e)
    suivre(cle, { enCours: true, texte: t('Vérification…') })
    try {
      const { nom, portee } = e.branchement
      const r = await appeler('connexions.verifier', { dossier: portee === 'partout' ? 'aucun' : { projetId: id }, nom, portee })
      suivre(cle, { verification: r.etat })
    } catch (x) {
      suivre(cle, { erreur: messageErreur(x) })
    }
  }

  const toutInstaller = async () => {
    setOccupe(true)
    for (const d of skillsAInstaller) {
      const cle = `skills:${d.assistant}`
      suivre(cle, { enCours: true })
      try {
        const r = await appeler('deploiement.appliquer', { projetId: id, assistant: d.assistant })
        suivre(cle, r.statut === 'confirmation-requise' ? { note: t('Certains skills ou fichiers demandent votre confirmation : rien n’a été écrit.') } : {})
      } catch (e) {
        suivre(cle, { erreur: messageErreur(e) })
      }
      recharger()
    }
    // Les outils passent avant les connexions, et Node.js avant ce qui en a besoin
    for (const e of [...aInstaller].sort((a, b) => Number(b.genre === 'outil') - Number(a.genre === 'outil'))) {
      suivre(cleElement(e), { enCours: true })
      annoncer(t('Installation de {0}', e.nom))
      try {
        await installerElement(e)
      } catch (x) {
        suivre(cleElement(e), { erreur: messageErreur(x) })
      }
      recharger()
    }
    setAccord(false)
    setOccupe(false)
    annoncer(t('Mise en place terminée. Vérifiez l’état de chaque élément.'))
  }

  const copier = async () => {
    try {
      await navigator.clipboard.writeText(demande)
      toast(t('Demande copiée.'))
    } catch {
      toast(t('La copie n’a pas marché : sélectionnez le texte et copiez-le à la main.'))
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <a href={lien.projet(id)} className="text-sm">
          {t('← Fiche du projet')}
        </a>
        <h1 className="break-words">
          {t('Mise en place de «')}{' '}<Donnee>{projet.nom}</Donnee> »
        </h1>
        <p className="text-doux">{t('Chaque élément est installé puis vérifié. Vous pouvez fermer et revenir plus tard : l’état est relu à chaque fois.')}</p>
      </header>

      <section className="flex flex-col gap-3" aria-labelledby="installer">
        <h2 id="installer">{t('Installer')}</h2>
        {!etat.donnees.claudeCode && <Alerte ton="attention">{t('Claude Code n’a pas été trouvé sur cet ordinateur. Les skills peuvent être installés ; les connexions demandent Claude Code.')}</Alerte>}
        <ul className="flex flex-col gap-3">
          {deploiements.map((d) => (
            <Skills key={d.assistant} projetId={id} d={d} suivi={suivis[`skills:${d.assistant}`]} onDossier={() => void choisirDossier(d.assistant)} />
          ))}
          {elements.map((e) => (
            <Ligne
              key={cleElement(e)}
              e={e}
              suivi={suivis[cleElement(e)]}
              onVerifier={e.branchement && etat.donnees!.claudeCode ? () => void verifier({ ...e, branchement: e.branchement! }) : undefined}
            />
          ))}
        </ul>

        {connexions.length > 0 && dossierClaude && (
          <Champ libelle={t('Où ajouter les connexions ?')}>
            {(c) => (
              <select {...c} className="champ max-w-md" value={portee} onChange={(e) => setPortee(e.target.value as Portee)}>
                <option value="ici">{t('Dans ce dossier, pour vous seul')}</option>
                <option value="equipe">{t('Dans ce dossier, partagé avec l’équipe')}</option>
                <option value="partout">{t('Dans tous vos projets')}</option>
              </select>
            )}
          </Champ>
        )}

        {rienAFaire ? (
          <Alerte ton="ok">
            {t('Tout est en place. {0}', PRISE_EN_COMPTE)}
          </Alerte>
        ) : (
          <>
            {aInstaller.length > 0 && (
              <>
                <ul className="flex flex-wrap gap-x-4 text-sm">
                  {aInstaller.map(
                    (e) =>
                      e.licenceUrl && (
                        <li key={cleElement(e)}>
                          <a href={e.licenceUrl} target="_blank" rel="noopener noreferrer">
                            {t('Licence de')}{' '}<Donnee>{e.nom}</Donnee> (<Donnee>{e.licence}</Donnee>)
                          </a>
                        </li>
                      )
                  )}
                </ul>
                <CaseCarte type="checkbox" checked={accord} onChange={setAccord} titre={t('J’accepte ces licences, l’installation de ces éléments, et je fais confiance à leurs éditeurs')} />
              </>
            )}
            <div>
              <Btn ton="primaire" onClick={() => void toutInstaller()} occupe={occupe} disabled={(aInstaller.length > 0 && !accord) || (aInstaller.length === 0 && skillsAInstaller.length === 0)}>
                <Download size={16} aria-hidden="true" />
                {t('Tout installer')}
              </Btn>
            </div>
          </>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="demande">
        <h2 id="demande">{t('Votre première demande')}</h2>
        <p className="text-doux">{t('Ouvrez Claude Code dans votre dossier et collez ce texte. Vous pouvez le modifier avant de l’envoyer.')}</p>
        <Champ libelle={t('Texte à copier')}>{(c) => <textarea {...c} className="champ" rows={9} data-donnee="" readOnly value={demande} />}</Champ>
        <div>
          <Btn onClick={() => void copier()}>
            <Copy size={16} aria-hidden="true" />
            {t('Copier')}
          </Btn>
        </div>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="ensuite">
        <h2 id="ensuite">{t('Ensuite')}</h2>
        <ul className="flex flex-col gap-1.5">
          <li className="flex gap-2">
            <Check size={16} aria-hidden="true" className="mt-1 flex-none" />
            <span>
              {t('Une tâche, une conversation : entre deux sujets, tapez')}{' '}<Donnee>/clear</Donnee>{' '}{t('dans Claude Code.')}
            </span>
          </li>
          <li className="flex gap-2">
            <Check size={16} aria-hidden="true" className="mt-1 flex-none" />
            <span>
              {t('Le')}{' '}<a className="underline" href={lien.mesure}>{t('tableau de bord')}</a>{' '}{t('montre ce que vos conversations consomment réellement, avec au plus trois conseils.')}
            </span>
          </li>
          <li className="flex gap-2">
            <Check size={16} aria-hidden="true" className="mt-1 flex-none" />
            <span>{t('Quand le projet est fini, « Tout retirer » sur sa fiche enlève ce qui a été posé pour lui.')}</span>
          </li>
        </ul>
      </section>
    </div>
  )
}
