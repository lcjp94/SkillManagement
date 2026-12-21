import { Sparkles, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { BibliothequeSkill } from '@shared/contrat'
import { appeler, messageErreur, useDonnees } from '../api'
import { useApp } from '../appContexte'
import { aller, lien } from '../routes'
import { Alerte, Analyse, Btn, Chargement, Dialogue, Donnee, Onglets, Pastille, Poids, pluriel, useNotifs } from '../ui'
import { EnLigne } from './EnLigne'
import { NomAvecResume, Origine } from './ResumeSkill'
import { ActionsMiseAJour, BarreMisesAJour, PastilleMiseAJour } from './MisesAJourSkills'
import { DialogueRediger } from './Ia'
import { t } from '../i18n'

function Detail({ slug }: { slug: string }) {
  const { donnees } = useDonnees('catalogue.detail', { slug })
  if (!donnees) return <p className="text-sm text-doux">{t('Chargement…')}</p>
  return (
    <div className="mt-2 flex flex-col gap-2">
      <p className="text-sm text-doux">
        {t('Taille :')}{' '}<Poids tokens={donnees.tokenEstimate} />{' '}{t('(environ {0} tokens)', donnees.tokenEstimate)}
      </p>
      {donnees.provenance && (
        <p className="text-sm text-doux">
          <Origine skill={donnees} /> ·{' '}
          <a href={donnees.provenance.url} target="_blank" rel="noopener noreferrer">
            {t('Voir le fichier d’origine')}
          </a>
        </p>
      )}
      <pre className="texte-brut">{donnees.content}</pre>
    </div>
  )
}

const ORIGINE = { integre: null, genere: t('Rédigé avec une IA'), importe: t('Importé de GitHub') } as const

function LigneSkill({ skill, onAjouter, onSupprimer, onChange }: { skill: BibliothequeSkill; onAjouter: (s: BibliothequeSkill) => void; onSupprimer: (s: BibliothequeSkill) => void; onChange: () => void }) {
  const [detail, setDetail] = useState(false)
  return (
    <li className="carte flex flex-col gap-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="min-w-0 text-base">
          <NomAvecResume skill={skill} />
        </h2>
        <div className="flex flex-wrap items-center gap-1.5">
          {ORIGINE[skill.source] && <Pastille ton="info">{ORIGINE[skill.source]}</Pastille>}
          {skill.installe && <Pastille ton="ok">{t('Installé')}</Pastille>}
          <PastilleMiseAJour skill={skill} />
          {skill.selectionneDans.length > 0 && <Pastille ton="info">{t('Sélectionné')}</Pastille>}
          <Analyse statut={skill.analyse} />
        </div>
      </div>
      <p className="text-doux">
        <Donnee>{skill.description}</Donnee>
      </p>
      <p className="text-sm text-doux">
        <Donnee>{t(skill.category)}</Donnee>
        {skill.selectionneDans.length > 0 && (
          <>
            {' '}
            {t('· dans')}{' '}
            {skill.selectionneDans.map((p, i) => (
              <span key={p.id}>
                {i > 0 && ', '}
                <a href={lien.projet(p.id)}>
                  <Donnee>{p.nom}</Donnee>
                </a>
              </span>
            ))}
          </>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Btn petit onClick={() => onAjouter(skill)}>
          {t('Ajouter à un projet')}
        </Btn>
        <Btn petit ton="discret" aria-expanded={detail} onClick={() => setDetail(!detail)}>
          {detail ? t('Masquer le détail') : t('Voir le détail')}
        </Btn>
        <ActionsMiseAJour skill={skill} onChange={onChange} />
        {skill.source !== 'integre' && (
          <Btn petit ton="discret" onClick={() => onSupprimer(skill)}>
            <Trash2 size={14} aria-hidden="true" />
            {t('Supprimer')}
          </Btn>
        )}
      </div>
      {detail && <Detail slug={skill.slug} />}
    </li>
  )
}

export function Bibliotheque({ enLigne }: { enLigne: string | null }) {
  const { ref } = useApp()
  const { toast } = useNotifs()
  const { donnees, erreur, chargement, recharger } = useDonnees('catalogue.liste')
  const projets = useDonnees('projets.liste', {})
  const ia = useDonnees('ia.etat')
  const misesAJour = useDonnees('skills.misesAJour')
  const rafraichir = () => {
    recharger()
    misesAJour.recharger()
  }
  const [onglet, setOnglet] = useState<'catalogue' | 'en-ligne'>(enLigne !== null ? 'en-ligne' : 'catalogue')
  const [recherche, setRecherche] = useState('')
  const [categorie, setCategorie] = useState('')
  const [ajout, setAjout] = useState<BibliothequeSkill | null>(null)
  const [rediger, setRediger] = useState(false)

  const resultats = useMemo(() => {
    const q = recherche.trim().toLowerCase()
    return (donnees ?? []).filter((s) => (categorie === '' || s.category === categorie) && (q === '' || `${s.name} ${s.description} ${s.tags.join(' ')}`.toLowerCase().includes(q)))
  }, [donnees, recherche, categorie])

  const ajouterA = async (projetId: string, nomProjet: string) => {
    if (!ajout) return
    try {
      await appeler('projets.skills', { id: projetId, retenir: [ajout.slug], ecarter: [] })
      const nom = ajout.name
      setAjout(null)
      // Un skill sélectionné mène toujours à un moyen de l'installer
      toast(t('« {0} » est sélectionné dans « {1} ».', nom, nomProjet), { libelle: t('Installer'), onClick: () => aller(lien.projet(projetId, 'deploiements', true)) })
    } catch (e) {
      toast(messageErreur(e))
    }
  }

  const supprimer = async (s: BibliothequeSkill) => {
    try {
      await appeler('skills.supprimer', { slug: s.slug })
      toast(t('« {0} » est supprimé de vos skills.', s.name))
      recharger()
    } catch (e) {
      toast(messageErreur(e))
    }
  }

  const apresCreation = () => {
    recharger()
    toast(t('Le skill est enregistré dans votre bibliothèque.'))
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1>{t('Bibliothèque')}</h1>
          <p className="mt-1 text-doux">{t('Tous les skills disponibles. « Sélectionné » veut dire retenu dans un projet ; « Installé » veut dire écrit sur votre disque.')}</p>
        </div>
        {ia.donnees?.configure && (
          <Btn onClick={() => setRediger(true)}>
            <Sparkles size={16} aria-hidden="true" />
            {t('Rédiger un skill avec une IA')}
          </Btn>
        )}
      </header>

      <Onglets
        libelle={t('Origine des skills')}
        actif={onglet}
        onChoisir={setOnglet}
        onglets={[
          { id: 'catalogue', libelle: t('Mes skills et le catalogue') },
          { id: 'en-ligne', libelle: t('Chercher en ligne') }
        ]}
      >
        {onglet === 'en-ligne' ? (
          <EnLigne
            requeteInitiale={enLigne ?? ''}
            onImporte={() => {
              recharger()
              toast(t('Le skill est importé dans votre bibliothèque.'))
            }}
          />
        ) : (
          <div className="flex flex-col gap-5">
            {misesAJour.donnees && (donnees ?? []).some((s) => s.provenance) && <BarreMisesAJour etat={misesAJour.donnees} onChange={rafraichir} />}
            <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="recherche" className="font-semibold">
                  {t('Rechercher un skill')}
                </label>
                <input id="recherche" type="search" className="champ" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="categorie" className="font-semibold">
                  {t('Catégorie')}
                </label>
                <select id="categorie" className="champ" value={categorie} onChange={(e) => setCategorie(e.target.value)}>
                  <option value="">{t('Toutes')}</option>
                  {ref.categories.map((c) => (
                    <option key={c} value={c}>
                      {t(c)}
                    </option>
                  ))}
                  {(donnees ?? []).some((s) => s.source !== 'integre') && <option value="importé">{t('importé')}</option>}
                  {(donnees ?? []).some((s) => s.category === 'rédigé avec une IA') && <option value="rédigé avec une IA">{t('rédigé avec une IA')}</option>}
                </select>
              </div>
            </div>
            {erreur && (
              <Alerte ton="erreur" annonce>
                {erreur}
              </Alerte>
            )}
            {chargement && !donnees && <Chargement />}
            {donnees && (
              <p aria-live="polite" className="text-sm text-doux">
                {pluriel(resultats.length, 'skill', 'skills')}
              </p>
            )}
            <ul className="grid gap-3 md:grid-cols-2">
              {resultats.map((s) => (
                <LigneSkill key={s.slug} skill={s} onAjouter={setAjout} onSupprimer={supprimer} onChange={rafraichir} />
              ))}
            </ul>
          </div>
        )}
      </Onglets>

      <DialogueRediger ouvert={rediger} onFermer={() => setRediger(false)} onCree={() => (setRediger(false), apresCreation())} />

      <Dialogue ouvert={ajout !== null} titre={t('Ajouter à un projet')} onFermer={() => setAjout(null)} pied={<Btn onClick={() => setAjout(null)}>{t('Annuler')}</Btn>}>
        {ajout && (
          <div className="flex flex-col gap-3">
            <p>
              {t('Dans quel projet voulez-vous sélectionner «')}{' '}<Donnee>{ajout.name}</Donnee> » ?
            </p>
            {projets.donnees && projets.donnees.length === 0 && (
              <Alerte ton="attention">
                {t('Vous n’avez pas encore de projet.')}{' '}<a href={lien.nouveau}>{t('Créer un projet')}</a>
              </Alerte>
            )}
            <ul className="flex flex-col gap-2">
              {projets.donnees?.map((c) => {
                const deja = c.projet.skills.some((s) => s.slug === ajout.slug && !s.ecarte)
                return (
                  <li key={c.projet.id}>
                    <Btn className="w-full justify-between" onClick={() => ajouterA(c.projet.id, c.projet.nom)} disabled={deja}>
                      <Donnee>{c.projet.nom}</Donnee>
                      {deja && <span className="text-sm font-normal">{t('déjà sélectionné')}</span>}
                    </Btn>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </Dialogue>
    </div>
  )
}
