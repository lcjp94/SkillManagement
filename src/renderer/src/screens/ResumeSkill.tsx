// Contenu de l'info-bulle d'un skill : de quoi décider sans ouvrir le détail. Tout est calculé, rien ne vient d'une IA.
import type { SkillDistantVue, SkillVue } from '@shared/contrat'
import { Analyse, dateJour, Donnee, InfoBulle, Poids } from '../ui'
import { t } from '../i18n'

/** Coupe à la fin d'un mot, jamais au milieu. */
function raccourcir(texte: string, max: number): string {
  return texte.length <= max ? texte : `${texte.slice(0, max).replace(/\s+\S*$/, '')}…`
}

/** Où le skill a été pris et à quelle version : de quoi le retrouver, le comparer, le mettre à jour. */
export function Origine({ skill }: { skill: SkillVue }) {
  const p = skill.provenance
  if (!p) return <>{skill.source === 'genere' ? t('Rédigé avec une IA') : t('Intégré à l’application')}</>
  const licence = p.licence === undefined ? null : p.licence === null ? t('aucune licence déclarée') : t('licence {0}', p.licence)
  const quand = p.misAJourLe ? t('mis à jour le {0}', dateJour(p.misAJourLe)) : p.importeLe ? t('importé le {0}', dateJour(p.importeLe)) : null
  return (
    <>
      {t('Source :')} <Donnee>{p.repo}</Donnee>
      {' · '}
      {p.commit ? t('version du dépôt {0}', p.commit.slice(0, 7)) : t('version du dépôt inconnue')}
      {p.version && ` · v${p.version}`}
      {licence && ` · ${licence}`}
      {quand && ` · ${quand}`}
    </>
  )
}

export function ResumeSkill({ skill }: { skill: SkillVue }) {
  return (
    <span className="flex flex-col gap-1.5">
      <span>
        <Donnee>{raccourcir(skill.description, 220)}</Donnee>
      </span>
      {skill.sections.length > 0 && (
        <span className="text-doux">
          {t('Contient :')} <Donnee>{skill.sections.join(' · ')}</Donnee>
        </span>
      )}
      <span className="text-doux">
        <Origine skill={skill} />
      </span>
      <span className="flex flex-wrap items-center gap-2 text-doux">
        <Analyse statut={skill.analyse} />
        <span>
          {t('Taille :')} <Poids tokens={skill.tokenEstimate} />
        </span>
      </span>
    </span>
  )
}

/** Le nom d'un skill, avec son résumé au survol. */
export function NomAvecResume({ skill }: { skill: SkillVue }) {
  return (
    <InfoBulle contenu={<ResumeSkill skill={skill} />}>
      <Donnee>{skill.name}</Donnee>
    </InfoBulle>
  )
}

/** Un résultat de recherche en ligne : rien n'est encore lu ni analysé, et l'info-bulle le dit. */
export function NomDistantAvecResume({ skill }: { skill: SkillDistantVue }) {
  return (
    <InfoBulle
      libelle={t('Résumé du skill')}
      contenu={
        <span className="flex flex-col gap-1.5">
          <span>
            <Donnee>{raccourcir(skill.description, 220)}</Donnee>
          </span>
          <span className="text-doux">
            {t('Source :')} <Donnee>{skill.repo}</Donnee>
            {' · '}
            <Donnee>{skill.path}</Donnee>
          </span>
          <span className="text-doux">{t('Le contenu est lu et analysé quand vous cliquez sur « Voir et importer ».')}</span>
        </span>
      }
    >
      <Donnee>{skill.name}</Donnee>
    </InfoBulle>
  )
}
