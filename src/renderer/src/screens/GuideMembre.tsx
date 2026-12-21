// Le guide d'un élément que l'application ne pose pas (module d'un logiciel tiers, serveur à copier) : ce qui est déjà
// sur l'ordinateur, les étapes à suivre soi-même, ce qu'il faut savoir avant. Rien n'est écrit ni lancé depuis cette fenêtre.
import { useState } from 'react'
import type { GuideMembre } from '@shared/contrat'
import { useDonnees } from '../api'
import { Alerte, Btn, Chargement, Dialogue, Donnee, Pastille } from '../ui'
import { t } from '../i18n'

function Logiciel({ l }: { l: GuideMembre['logiciels'][number] }) {
  return (
    <li className="flex flex-wrap items-center gap-2">
      <Donnee>{l.nom}</Donnee>
      {l.payant && <Pastille>{t('Payant')}</Pastille>}
      {l.etat === 'present' && <Pastille ton="ok">{t('Présent sur cet ordinateur')}</Pastille>}
      {l.etat === 'non-trouve' && <Pastille ton="attention">{t('Non trouvé aux emplacements habituels')}</Pastille>}
      {l.etat === 'non-releve' && <Pastille>{t('Non relevé')}</Pastille>}
    </li>
  )
}

function Contenu({ g }: { g: GuideMembre }) {
  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-lg">
        <Donnee>{g.nom}</Donnee>
      </h3>
      <p>{t('L’application n’installe rien ici : elle relève ce qui est déjà sur votre ordinateur et vous explique les étapes, celles du guide d’origine à la version relevée.')}</p>
      {g.avertissements.map((a) => (
        <Alerte key={a} ton="attention">
          <p>{a}</p>
        </Alerte>
      ))}
      {g.logiciels.length > 0 && (
        <div>
          <h3 className="mb-1 font-semibold">{t('Ce dont cet élément a besoin')}</h3>
          <ul className="flex flex-col gap-1">
            {g.logiciels.map((l) => (
              <Logiciel key={l.nom} l={l} />
            ))}
          </ul>
          <p className="mt-1 text-sm text-doux">{t('Un logiciel installé ailleurs que dans les emplacements habituels n’est pas vu : « non trouvé » ne veut pas dire « absent ».')}</p>
        </div>
      )}
      {g.cles.length > 0 && (
        <div>
          <h3 className="mb-1 font-semibold">{t('Clés à définir sur votre ordinateur')}</h3>
          <ul className="flex flex-col gap-1">
            {g.cles.map((c) => (
              <li key={c.nom} className="flex flex-wrap items-center gap-2">
                <Donnee>{c.nom}</Donnee>
                <Pastille ton={c.definie ? 'ok' : 'attention'}>{c.definie ? t('Définie') : t('À définir')}</Pastille>
              </li>
            ))}
          </ul>
          <details className="mt-1 text-sm">
            <summary>{t('Comment définir une clé')}</summary>
            <p className="mt-1">{t('Dans Windows, cherchez « variables d’environnement », ouvrez « Modifier les variables d’environnement pour votre compte », ajoutez une variable à ce nom avec votre clé comme valeur, puis relancez cette application. La clé n’est jamais saisie ni lue ici : seule sa présence est vérifiée.')}</p>
          </details>
        </div>
      )}
      <div>
        <h3 className="mb-1 font-semibold">{t('Les étapes')}</h3>
        {/* Focalisable : la fenêtre défile, et un défilement doit pouvoir se faire au clavier */}
        <ol className="ml-5 flex list-decimal flex-col gap-2" tabIndex={0} aria-label={t('Étapes d’installation')}>
          {g.etapes.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ol>
      </div>
      {g.commandes.length > 0 && (
        <details className="text-sm">
          <summary>{t('Commandes du guide d’origine')}</summary>
          <p className="mt-1">{t('À lancer vous-même : l’application ne les lance pas. Elles sont fixées à ce qui a été vérifié.')}</p>
          <ul className="mt-1 flex flex-col gap-1">
            {g.commandes.map((c) => (
              <li key={c} className="break-all">
                <Donnee>{c}</Donnee>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p>
        <a className="underline" href={g.lien} target="_blank" rel="noopener noreferrer">
          {t('Ouvrir le guide d’origine')}
        </a>
      </p>
    </div>
  )
}

export function GuideInstallation({ membre, nom }: { membre: string; nom: string }) {
  const [ouvert, setOuvert] = useState(false)
  const r = useDonnees('equipes.guide', { membre }, ouvert)
  return (
    <>
      <Btn petit onClick={() => setOuvert(true)} aria-label={t('Voir le guide d’installation de {0}', nom)}>
        {t('Voir le guide d’installation…')}
      </Btn>
      <Dialogue
        ouvert={ouvert}
        titre={t('Installer vous-même')}
        onFermer={() => setOuvert(false)}
        pied={
          <Btn ton="primaire" onClick={() => setOuvert(false)}>
            {t('Fermer')}
          </Btn>
        }
      >
        {r.erreur && <Alerte ton="erreur">{r.erreur}</Alerte>}
        {!r.donnees && !r.erreur && <Chargement texte={t('Lecture de ce qui est déjà sur votre ordinateur…')} />}
        {r.donnees && <Contenu g={r.donnees} />}
      </Dialogue>
    </>
  )
}
