import { useState } from 'react'
import type { Reglages as ReglagesVue } from '@shared/contrat'
import type { AssistantId, LevelId } from '@shared/schemas/catalog'
import { appeler, messageErreur, useDonnees } from '../api'
import { useApp } from '../appContexte'
import { Alerte, Btn, CaseCarte, Champ, useNotifs } from '../ui'
import { SectionIa } from './Ia'
import { SectionMiseAJour } from './MiseAJour'
import { t } from '../i18n'

const THEMES: { id: ReglagesVue['theme']; libelle: string }[] = [
  { id: 'auto', libelle: t('Automatique (comme votre ordinateur)') },
  { id: 'clair', libelle: t('Clair') },
  { id: 'sombre', libelle: t('Sombre') }
]

const bascule = <T,>(liste: T[], valeur: T, coche: boolean): T[] => (coche ? [...liste.filter((v) => v !== valeur), valeur] : liste.filter((v) => v !== valeur))

function Profil() {
  const { ref, profil, profilEnregistre } = useApp()
  const { toast } = useNotifs()
  const [prenom, setPrenom] = useState(profil?.prenom ?? '')
  const [metier, setMetier] = useState(profil?.metier ?? '')
  const [aisance, setAisance] = useState<LevelId>(profil?.aisance ?? 'debutant')
  const [assistants, setAssistants] = useState<AssistantId[]>(profil?.assistants ?? [])
  const [erreur, setErreur] = useState<string | null>(null)

  const enregistrer = async (e: React.FormEvent) => {
    e.preventDefault()
    setErreur(null)
    if (assistants.length === 0) return setErreur(t('Choisissez au moins un assistant.'))
    try {
      const suivant = { prenom: prenom.trim() || undefined, metier, aisance, assistants, objectifs: profil?.objectifs ?? [] }
      await appeler('profil.set', suivant)
      profilEnregistre(suivant)
      toast(t('Profil enregistré.'))
    } catch (err) {
      setErreur(messageErreur(err))
    }
  }

  return (
    <section aria-labelledby="titre-profil" className="carte">
      <form onSubmit={enregistrer} className="flex flex-col gap-4">
        <h2 id="titre-profil">{t('Votre profil')}</h2>
        <Champ libelle={t('Prénom')}>{(c) => <input {...c} className="champ max-w-sm" value={prenom} maxLength={80} onChange={(e) => setPrenom(e.target.value)} />}</Champ>
        <Champ libelle={t('Métier')}>
          {(c) => (
            <select {...c} className="champ max-w-sm" value={metier} onChange={(e) => setMetier(e.target.value)}>
              {ref.natures.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
          )}
        </Champ>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-semibold">{t('Aisance avec les assistants IA')}</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {ref.niveaux.map((n) => (
              <CaseCarte key={n.id} type="radio" name="reglage-aisance" checked={aisance === n.id} onChange={() => setAisance(n.id)} titre={n.libelle} />
            ))}
          </div>
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-semibold">{t('Assistants utilisés')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {ref.assistants.map((a) => (
              <CaseCarte key={a.id} type="checkbox" checked={assistants.includes(a.id)} onChange={(c) => setAssistants(bascule(assistants, a.id, c))} titre={a.libelle} />
            ))}
          </div>
        </fieldset>
        {erreur && (
          <Alerte ton="erreur" annonce>
            {erreur}
          </Alerte>
        )}
        <div>
          <Btn type="submit" ton="primaire">
            {t('Enregistrer le profil')}
          </Btn>
        </div>
      </form>
    </section>
  )
}

function Apparence() {
  const { donnees, recharger } = useDonnees('reglages.get')
  const { toast } = useNotifs()
  const [choisi, setChoisi] = useState<ReglagesVue['theme'] | null>(null)
  const actuel = choisi ?? donnees?.theme

  const changer = async (theme: ReglagesVue['theme']) => {
    // Le thème s'applique tout de suite ; l'enregistrement suit
    setChoisi(theme)
    if (theme === 'auto') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', theme)
    try {
      await appeler('reglages.set', { theme })
      recharger()
    } catch (e) {
      toast(messageErreur(e))
    }
  }
  return (
    <section aria-labelledby="titre-apparence" className="carte">
      <fieldset className="flex flex-col gap-3">
        <legend id="titre-apparence" className="mb-2 text-lg font-semibold">
          {t('Apparence')}
        </legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {THEMES.map((choix) => (
            <CaseCarte key={choix.id} type="radio" name="theme" checked={actuel === choix.id} onChange={() => changer(choix.id)} titre={choix.libelle} />
          ))}
        </div>
      </fieldset>
    </section>
  )
}

const LANGUES: { id: ReglagesVue['langue']; libelle: string }[] = [
  { id: 'auto', libelle: t('Automatique (comme votre ordinateur)') },
  { id: 'fr', libelle: 'Français' },
  { id: 'en', libelle: 'English' }
]

function LangueDeLInterface() {
  const { donnees } = useDonnees('reglages.get')
  const { toast } = useNotifs()
  const [choisie, setChoisie] = useState<ReglagesVue['langue'] | null>(null)
  const actuelle = choisie ?? donnees?.langue

  const changer = async (langue: ReglagesVue['langue']) => {
    if (!donnees) return
    setChoisie(langue)
    try {
      await appeler('reglages.set', { theme: donnees.theme, langue })
      // La langue est lue au chargement de la page : on la recharge pour que tous les textes changent d'un coup
      window.location.reload()
    } catch (e) {
      setChoisie(null)
      toast(messageErreur(e))
    }
  }
  return (
    <section aria-labelledby="titre-langue" className="carte">
      <fieldset className="flex flex-col gap-3">
        <legend id="titre-langue" className="mb-2 text-lg font-semibold">
          {t('Langue')}
        </legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {LANGUES.map((choix) => (
            <CaseCarte key={choix.id} type="radio" name="langue" checked={actuelle === choix.id} onChange={() => changer(choix.id)} titre={choix.libelle} disabled={!donnees} />
          ))}
        </div>
      </fieldset>
    </section>
  )
}

export function Reglages() {
  const { info } = useApp()
  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1>{t('Réglages')}</h1>
      </header>
      <Profil />
      <Apparence />
      <LangueDeLInterface />
      <section aria-labelledby="titre-redaction" className="carte flex flex-col gap-3">
        <h2 id="titre-redaction">{t('Rédaction de skills avec une IA')}</h2>
        <SectionIa />
      </section>
      <section aria-labelledby="titre-approfondie" className="carte flex flex-col gap-2">
        <h2 id="titre-approfondie">{t('Analyse approfondie')}</h2>
        {info.analyseApprofondie.disponible ? (
          <p>{t('Une analyse approfondie est disponible sur cet ordinateur : elle complète l’analyse de sécurité habituelle, et vous pouvez la lancer avant chaque installation. Elle fonctionne sans internet et n’envoie rien.')}</p>
        ) : (
          <p className="text-doux">{t('L’analyse de sécurité habituelle est toujours active. Une analyse approfondie facultative devient disponible si l’outil qui la fait est installé sur cet ordinateur.')}</p>
        )}
        <details>
          <summary>{t('Voir le détail')}</summary>
          <p className="mt-1 text-sm text-doux">
            {info.analyseApprofondie.disponible
              ? t('Outil détecté : SkillSpector{0}. Il est lancé sans service d\'IA distant (option --no-llm), dans un dossier temporaire supprimé ensuite.', info.analyseApprofondie.version ? ` (${info.analyseApprofondie.version})` : '')
              : t('Outil non détecté : SkillSpector (NVIDIA), à installer par vous-même.')}{' '}
            <a href="https://github.com/NVIDIA/SkillSpector" target="_blank" rel="noopener noreferrer">
              {t('Page du projet')}
            </a>
          </p>
        </details>
      </section>
      <section aria-labelledby="titre-maj" className="carte flex flex-col gap-2">
        <h2 id="titre-maj">{t('Mises à jour')}</h2>
        <SectionMiseAJour />
      </section>
      <section aria-labelledby="titre-apropos" className="carte flex flex-col gap-2">
        <h2 id="titre-apropos">{t('À propos')}</h2>
        <p>
          {t('{0} version {1}. Licence MIT.', info.nom, info.version)}
        </p>
        <p className="text-doux">{t('Vos projets, votre profil et vos réglages restent sur cet ordinateur. L’application ne se connecte à internet que si vous le demandez : pour une rédaction avec le service d’IA que vous avez choisi, ou pour chercher des skills sur GitHub.')}</p>
      </section>
    </div>
  )
}
