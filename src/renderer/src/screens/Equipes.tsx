// Équipes : des lots d'éléments vérifiés un à un pour un même travail. Les programmes d'une équipe se posent en un geste,
// après un aperçu ; les skills s'importent un par un, après analyse ; le reste n'est pas posé d'ici.
// Ce qui est dit « présent » est relu sur l'ordinateur ; ce que l'application ne sait pas relever est dit « non relevé ».
import type { EquipeVue, MembreVue } from '@shared/contrat'
import { useDonnees } from '../api'
import { Alerte, Chargement, Donnee, Pastille, dateJour } from '../ui'
import { t } from '../i18n'
import { ChoixSkillsEquipe } from './ChoixSkillsEquipe'
import { ChoixExtensionEquipe } from './ExtensionMembre'
import { GuideInstallation } from './GuideMembre'
import { InstallerEquipe, RetirerEquipe } from './InstallationEquipe'

const NATURES: Record<MembreVue['nature'], string> = {
  'collection-de-skills': t('Collection de skills'),
  'extension-claude': t('Extension pour Claude Code'),
  'serveur-mcp': t('Connexion à un service'),
  outil: t('Programme'),
  'extension-logiciel-tiers': t('Module d’un logiciel tiers'),
  lecture: t('Liste à lire')
}

const VOIES: Record<MembreVue['voie'], string> = {
  plugin: t('Se pose comme extension de Claude Code, après analyse de tous ses fichiers'),
  skills: t('Se poserait par import de skills depuis GitHub'),
  npm: t('Se poserait avec l’installateur de Node.js'),
  uv: t('Se poserait avec l’installateur Python (uv)'),
  guide: t('À installer par vous, avec un guide'),
  lien: t('Un lien, rien à installer'),
  aucune: t('Aucune voie d’installation')
}

function Statut({ statut }: { statut: MembreVue['statut'] }) {
  if (statut === 'retenu') return <Pastille ton="ok">{t('Retenu')}</Pastille>
  if (statut === 'retenu-guide') return <Pastille ton="info">{t('Retenu, à installer vous-même')}</Pastille>
  if (statut === 'a-decider') return <Pastille ton="attention">{t('Choix en attente')}</Pastille>
  return <Pastille ton="erreur">{t('Écarté')}</Pastille>
}

function Etat({ etat }: { etat: MembreVue['etat'] }) {
  if (etat === 'present') return <Pastille ton="ok">{t('Présent sur cet ordinateur')}</Pastille>
  if (etat === 'absent') return <Pastille>{t('Pas sur cet ordinateur')}</Pastille>
  return <Pastille>{t('Non relevé')}</Pastille>
}

function Membre({ m, avertissement, onChange }: { m: MembreVue; avertissement: string | null; onChange: () => void }) {
  return (
    <li className="carte flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-1">
          <Donnee>{m.nom}</Donnee>
        </h3>
        <Statut statut={m.statut} />
        <Etat etat={m.etat} />
      </div>
      <p className="text-sm text-doux">
        {NATURES[m.nature]} · {m.licence === 'aucune' ? t('Aucune licence publiée') : t('Licence {0}', m.licence)}
        {m.version !== null && ` · ${t('version {0}', m.version)}`}
      </p>
      <p className="text-sm text-doux">{VOIES[m.voie]}</p>
      {m.voie === 'skills' && m.statut === 'retenu' && (
        <div>
          <ChoixSkillsEquipe membre={m.id} nom={m.nom} />
        </div>
      )}
      {m.voie === 'plugin' && m.statut === 'retenu' && (
        <div>
          <ChoixExtensionEquipe membre={m.id} nom={m.nom} avertissement={avertissement} onChange={onChange} />
        </div>
      )}
      {m.aUnGuide && (
        <div>
          <GuideInstallation membre={m.id} nom={m.nom} />
        </div>
      )}
      <details className="text-sm">
        <summary>{t('Voir le détail')}</summary>
        <div className="mt-2 flex flex-col gap-2">
          <p>{m.remarque}</p>
          <p>
            {t('Dépôt :')}{' '}
            <a className="underline" href={m.depot} target="_blank" rel="noopener noreferrer">
              {m.depot.replace('https://github.com/', '')}
            </a>{' '}
            · {t('relevé au commit {0}', m.commit.slice(0, 7))}
          </p>
          {m.paquet !== null && (
            <p>
              {t('Paquet :')} <Donnee>{m.paquet}</Donnee>
            </p>
          )}
          {m.prerequis.length > 0 && (
            <div>
              <p className="font-semibold">{t('À prévoir avant :')}</p>
              <ul className="ml-5 list-disc">
                {m.prerequis.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          {m.cles.length > 0 && (
            <div>
              <p className="font-semibold">{t('Clés à définir sur votre ordinateur (elles ne sont jamais saisies ni lues ici) :')}</p>
              <ul className="ml-5 list-disc">
                {m.cles.map((c) => (
                  <li key={c}>
                    <Donnee>{c}</Donnee>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {m.analyse !== null && (
            <p>
              {t('Analyse à blanc de ses skills : {0} vérifiés, {1} à examiner, {2} refusés, {3} illisibles.', m.analyse.propres, m.analyse.aExaminer, m.analyse.refuses, m.analyse.illisibles)}
              {m.compagnons !== null && ` ${t('Les {0} fichiers qui accompagnent ses skills ne sont pas analysés.', m.compagnons)}`}
            </p>
          )}
        </div>
      </details>
    </li>
  )
}

function Equipe({ e, onChange }: { e: EquipeVue; onChange: () => void }) {
  const titre = `titre-equipe-${e.id}`
  const retenus = e.membres.filter((m) => m.statut === 'retenu' || m.statut === 'retenu-guide').length
  const attente = e.membres.filter((m) => m.statut === 'a-decider').length
  const ecartes = e.membres.filter((m) => m.statut === 'ecarte').length
  return (
    <section aria-labelledby={titre} className="flex flex-col gap-3">
      <div>
        <h2 id={titre}>{e.nom}</h2>
        <p className="text-doux">{e.mission}</p>
        <p className="mt-1 text-sm text-doux">{t('Retenus : {0} · Choix en attente : {1} · Écartés : {2}', retenus, attente, ecartes)}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <InstallerEquipe equipe={e.id} nom={e.nom} onChange={onChange} />
        {e.retirables > 0 && <RetirerEquipe equipe={e.id} nom={e.nom} retirables={e.retirables} onChange={onChange} />}
      </div>
      {e.avertissement !== null && (
        <Alerte ton="attention">
          <p className="font-semibold">{t('À lire avant de vous en servir')}</p>
          <p>{e.avertissement}</p>
        </Alerte>
      )}
      <ul className="flex flex-col gap-3">
        {e.membres.map((m) => (
          <Membre key={m.id} m={m} avertissement={e.avertissement} onChange={onChange} />
        ))}
      </ul>
    </section>
  )
}

export function Equipes() {
  const r = useDonnees('equipes.liste')
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1>{t('Équipes')}</h1>
        <p className="mt-1 text-doux">
          {t('Des lots d’éléments choisis pour un même travail. Chacun est lié à une version précise de son dépôt et a été vérifié le {0}.', r.donnees ? dateJour(r.donnees.verifieLe) : '…')}
        </p>
      </header>
      <Alerte ton="info">
        <p>{t('« Installer l’équipe » montre d’abord tout ce qui serait posé et ne pose que les programmes et les connexions à des services, après votre accord. Les skills s’ajoutent un par un à la bibliothèque, après analyse. Les logiciels tiers (IDA, Ghidra, Burp…) ont un guide pas à pas : l’application relève ce qui est déjà là et ne pose rien. Les extensions se posent depuis leur fiche, après l’analyse de tous leurs fichiers.')}</p>
      </Alerte>
      {r.erreur && <Alerte ton="erreur">{r.erreur}</Alerte>}
      {!r.donnees && !r.erreur && <Chargement texte={t('Lecture des équipes…')} />}
      {r.donnees?.equipes.map((e) => <Equipe key={e.id} e={e} onChange={r.recharger} />)}
    </div>
  )
}
