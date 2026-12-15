// Un geste de la personne (un clic qui change quelque chose) : occupé pendant l'action, un message à la fin ou à la
// place une erreur dite en clair, puis l'écran se recharge. Écrit une fois, pour que chaque écran fasse de même.
import { useState } from 'react'
import { messageErreur } from './api'
import { useNotifs } from './ui'

/**
 * `agir(cle, tache)` : `cle` repère quel bouton est occupé ; `tache` renvoie le message à afficher (ou rien).
 * `quandFini` s'exécute toujours après, réussite ou échec, pour recharger ce que l'écran montre.
 */
export function useGeste(quandFini: () => void): { occupe: string | null; agir: (cle: string, tache: () => Promise<string | void>) => Promise<void> } {
  const { toast } = useNotifs()
  const [occupe, setOccupe] = useState<string | null>(null)
  const agir = async (cle: string, tache: () => Promise<string | void>): Promise<void> => {
    setOccupe(cle)
    try {
      const message = await tache()
      if (message) toast(message)
    } catch (e) {
      toast(messageErreur(e))
    } finally {
      setOccupe(null)
      quandFini()
    }
  }
  return { occupe, agir }
}
