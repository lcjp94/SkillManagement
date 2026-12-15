import { contextBridge, ipcRenderer } from 'electron'
import { CANAUX } from '@shared/channels'
import type { SkillManagementApi } from '@shared/contrat'

const autorises = new Set<string>(CANAUX)

// Seule surface entre l'interface et le processus principal : un appel, restreint aux canaux du contrat
// La langue est demandée tout de suite, de façon synchrone : les textes de l'interface en ont besoin dès le chargement
// des modules, avant tout premier affichage. Ce n'est pas un canal du contrat : il ne renvoie que « fr » ou « en ».
const langue = ipcRenderer.sendSync('sm:langue') === 'en' ? 'en' : 'fr'

const api = {
  invoke: (canal: string, entree?: unknown) =>
    autorises.has(canal) ? ipcRenderer.invoke(canal, entree) : Promise.reject(new Error('Canal inconnu.')),
  langue
} as SkillManagementApi

contextBridge.exposeInMainWorld('skillmanagement', api)
