import { useApp } from '../appContexte'
import { t } from '../i18n'

const AUTEUR = { nom: 'Jean-Pierre Lai-Cheong', linkedin: 'https://www.linkedin.com/in/jeanpierrelaicheong' }

export function APropos() {
  const { info } = useApp()
  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1>{t('À propos')}</h1>
      </header>
      <section aria-labelledby="titre-auteur" className="carte flex flex-col gap-2">
        <h2 id="titre-auteur">{t('Auteur')}</h2>
        <p>{t('SkillManagement est une application créée par {0}.', AUTEUR.nom)}</p>
        <p>
          <a href={AUTEUR.linkedin} target="_blank" rel="noopener noreferrer">
            {t('Voir son profil LinkedIn')}
          </a>
        </p>
        <p className="text-sm text-doux">© 2026 {AUTEUR.nom}</p>
      </section>
      <section aria-labelledby="titre-application" className="carte flex flex-col gap-2">
        <h2 id="titre-application">{t('L’application')}</h2>
        <p>{t('{0} version {1}. Licence MIT.', info.nom, info.version)}</p>
        <p className="text-doux">{t('Vos projets, votre profil et vos réglages restent sur cet ordinateur. L’application ne se connecte à internet que si vous le demandez : pour une rédaction avec le service d’IA que vous avez choisi, ou pour chercher des skills sur GitHub.')}</p>
      </section>
    </div>
  )
}
