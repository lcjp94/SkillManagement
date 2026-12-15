// Une rubrique de l'état des lieux (titre, nombre, aide, liste repliable) et une ligne de cette liste.
import { useId, type ReactNode } from 'react'
import { t } from '../i18n'

export function Rubrique({ titre, nombre, aide, pied, children }: { titre: string; nombre: number; aide: string; pied?: ReactNode; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="carte flex flex-col gap-2">
      <h2 id={id}>
        {titre} <span className="text-doux">({nombre})</span>
      </h2>
      <p className="text-sm text-doux">{aide}</p>
      {nombre === 0 ? (
        <p>{t('Rien à signaler ici.')}</p>
      ) : (
        <details open={nombre <= 8}>
          <summary className="cursor-pointer font-semibold">{t('Voir la liste')}</summary>
          <ul className="mt-2 flex flex-col divide-y divide-separateur">{children}</ul>
        </details>
      )}
      {pied}
    </section>
  )
}

export function Ligne({ nom, detail, suite, children }: { nom: ReactNode; detail?: ReactNode; suite?: ReactNode; children?: ReactNode }) {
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
