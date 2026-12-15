// Menu de l'application sous macOS. La barre de menus y est globale : sans « Édition », Cmd+C et Cmd+V ne marchent pas
// dans les champs de saisie. Seuls des rôles du système sont utilisés : leurs libellés suivent la langue du système.
// Pas de menu « Présentation » : il ouvrirait les outils de développement dans l'application installée.
import { app, Menu, type MenuItemConstructorOptions } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export function installerMenu(): void {
  if (process.platform !== 'darwin') return
  const modele: MenuItemConstructorOptions[] = [{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]
  Menu.setApplicationMenu(Menu.buildFromTemplate(modele))
  // Une application non empaquetée n'a pas l'icône de son paquet : le Dock montrerait celle d'Electron
  const icone = join(app.getAppPath(), 'build', 'icon.png')
  if (!app.isPackaged && existsSync(icone)) app.dock?.setIcon(icone)
}
