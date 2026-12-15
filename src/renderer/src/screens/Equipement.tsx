// Ce qu'on dit d'un élément proposé par l'assistant guidé : coût, risque, retrait. Et ce qui a été écarté.
import type { ElementEquipement } from '@shared/contrat'
import { Donnee } from '../ui'
import { t } from '../i18n'

function explications(e: ElementEquipement): { cout: string; risque: string; retrait: string } {
  if (e.genre === 'outil') {
    return {
      cout: t('Logiciel gratuit à installer. Il n’ajoute rien à vos conversations tant qu’il ne sert pas.{0}', e.compte ? t(' Le service auquel il se relie peut être payant selon votre abonnement.') : ''),
      risque: t('Un programme est exécuté sur votre ordinateur ; SkillManagement ne vérifie pas ce qu’il fait.'),
      retrait: t('Désinstallé avec « Tout retirer », sauf s’il a été mis à jour ou réinstallé depuis.')
    }
  }
  return {
    cout: t('La liste de ses actions n’est chargée qu’à la demande.{0}', e.compte ? t(' Le service peut être payant selon votre abonnement.') : ''),
    risque: e.enLigne ? t('Le service reçoit ce que votre assistant lui envoie, et ses réponses guident l’assistant.') : t('Un programme s’exécute sur votre ordinateur avec vos droits.'),
    retrait: t('Retirée avec « Tout retirer », et déconnectée de Claude Code.')
  }
}

export function DetailElement({ element: e }: { element: ElementEquipement }) {
  const x = explications(e)
  return (
    <details className="ml-9 text-sm">
      <summary>{t('Coût, risque et retrait')}</summary>
      <dl className="mt-1 flex flex-col gap-1 text-doux">
        <div>
          <dt className="inline font-semibold">{t('Coût :')}</dt>
          <dd className="inline">{x.cout}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">{t('Risque :')}</dt>
          <dd className="inline">
            {x.risque}
            {e.remarque && ` ${e.remarque}`}
          </dd>
        </div>
        <div>
          <dt className="inline font-semibold">{t('Retrait :')}</dt>
          <dd className="inline">{x.retrait}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">{t('Éditeur :')}</dt>
          <dd className="inline">
            <Donnee>{e.editeur}</Donnee> ·{' '}
            <a className="underline" href={e.documentation} target="_blank" rel="noopener noreferrer">
              {t('sa page')}
            </a>
          </dd>
        </div>
      </dl>
    </details>
  )
}

export function Ecartes({ entrees }: { entrees: { name?: string; nom?: string; raison: string }[] }) {
  if (entrees.length === 0) return null
  return (
    <details>
      <summary className="font-semibold">{t('Écartés, et pourquoi ({0})', entrees.length)}</summary>
      <ul className="mt-2 flex flex-col gap-1.5 text-sm">
        {entrees.map((e, i) => (
          <li key={i}>
            <Donnee>{e.nom ?? e.name}</Donnee> : <span className="text-doux">{e.raison}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}
