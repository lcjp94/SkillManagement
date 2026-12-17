import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron'
import log from 'electron-log/main'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { CANAUX } from '@shared/channels'
import { traducteurEn } from '@shared/dictionnaire-en'
import { langueEffective } from '@shared/i18n'
import { getCatalogue } from '@shared/data'
import { CoffreCles } from './ai/coffre'
import { Redactions } from './ai/redactions'
import { creerScanner } from './core/scan'
import { creerDialogues } from './dialogues'
import { installerMenu } from './menu'
import { creerMiseAJour } from './mises-a-jour'
import { environnementReel } from './fs/perimetre'
import { posteReel } from './fs/claude-code'
import { lancerReel } from './fs/processus'
import { creerStoreChangements } from './store/changements-store'
import { creerStoreMesure } from './store/mesure-store'
import { reprendreInterrompus } from './fs/retrait'
import { isTrustedSender } from './ipc/guard'
import type { Logger } from './log'
import { ReglagesStockesSchema, type ReglagesStockes } from '@shared/schemas/reglages'
import { SkillSpector } from './securite/skillspector'
import { CONFIG_PAR_DEFAUT, Sources } from './sources/github'
import { identifiant, type Services } from './services/contexte'
import { MARQUE_MESSAGE, appeler } from './services/registre'
import { verifierAuDemarrage } from './services/misesajour'
import { VersionFutureError, JsonStore } from './store/json-store'
import { creerStoreEtat } from './store/state-store'

log.initialize()
const journal: Logger = {
  info: (message, meta) => (meta ? log.info(message, meta) : log.info(message)),
  warn: (message, meta) => (meta ? log.warn(message, meta) : log.warn(message)),
  error: (message, meta) => (meta ? log.error(message, meta) : log.error(message))
}

const rendererFile = pathToFileURL(join(__dirname, '../renderer/index.html')).href
const devOrigin = process.env['ELECTRON_RENDERER_URL']

function creerFenetre(): void {
  const fenetre = new BrowserWindow({
    width: 1080,
    height: 720,
    minWidth: 820,
    minHeight: 560,
    show: false,
    title: 'SkillManagement',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  fenetre.once('ready-to-show', () => fenetre.show())

  // L'interface n'a besoin d'aucune autorisation du système (caméra, micro, notifications, position…) : tout est refusé
  fenetre.webContents.session.setPermissionRequestHandler((_contenu, _permission, repondre) => repondre(false))
  fenetre.webContents.session.setPermissionCheckHandler(() => false)

  // Aucune navigation hors de l'application ; liens externes en https uniquement
  fenetre.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedSender(url, { devOrigin, rendererFile })) event.preventDefault()
  })
  fenetre.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (devOrigin) void fenetre.loadURL(devOrigin)
  else void fenetre.loadFile(join(__dirname, '../renderer/index.html'))
}

function enregistrerIpc(services: Services): void {
  const trusted = (url: string): boolean => isTrustedSender(url, { devOrigin, rendererFile })
  // Langue de l'interface, demandée par le preload au chargement de chaque page
  ipcMain.on('sm:langue', (event) => {
    event.returnValue = trusted(event.senderFrame?.url ?? '') ? services.langue() : 'fr'
  })
  for (const canal of CANAUX) {
    ipcMain.handle(canal, (event, raw) => {
      if (!trusted(event.senderFrame?.url ?? '')) throw new Error(`${MARQUE_MESSAGE}Appel refusé.`)
      return appeler(services, canal, raw)
    })
  }
}

// Instance unique : une seconde ouverture remet la fenêtre existante au premier plan
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const [fenetre] = BrowserWindow.getAllWindows()
    if (fenetre) {
      if (fenetre.isMinimized()) fenetre.restore()
      fenetre.focus()
    }
  })
  let services: Services
  void app.whenReady().then(async () => {
    try {
      const catalogue = getCatalogue() // échoue au démarrage si une donnée embarquée est invalide
      const dossierDonnees = app.getPath('userData')
      const etat = creerStoreEtat(dossierDonnees, journal)
      const { avis } = await etat.load()
      if (avis) journal.info('Chargement des données', { avis })
      const reglages = new JsonStore<ReglagesStockes>({
        fichier: join(dossierDonnees, 'settings.json'),
        versionCourante: 1,
        schema: ReglagesStockesSchema,
        creer: () => ({ version: 1 as const, theme: 'auto' as const }),
        journal,
        mode: 0o600
      })
      await reglages.load()
      const mesure = creerStoreMesure(dossierDonnees, journal)
      await mesure.load()
      const changements = creerStoreChangements(dossierDonnees, journal)
      await changements.load()
      // Crochet de test, lu seulement par une application non empaquetée : ce faux dossier personnel remplace le vrai,
      // pour la lecture comme pour l'écriture
      const accueilDeTest = app.isPackaged ? undefined : process.env['SKILLMANAGEMENT_TEST_ACCUEIL']
      const ctx = {
        dossierDonnees,
        env: environnementReel(accueilDeTest ?? homedir(), dossierDonnees),
        scanner: creerScanner(catalogue.scanRules),
        journal
      }
      // Une installation coupée par un arrêt brutal est remise en ordre avant d'ouvrir la fenêtre
      const reprises = (await reprendreInterrompus(ctx)).length
      // Les clés d'API sont chiffrées par le système (DPAPI sous Windows, trousseau sous macOS) ; sans lui, aucune clé n'est enregistrée
      const coffre = new CoffreCles(join(dossierDonnees, 'secrets.bin'), {
        disponible: () => safeStorage.isAsyncEncryptionAvailable(),
        chiffrer: (texte) => safeStorage.encryptStringAsync(texte),
        dechiffrer: async (octets) => (await safeStorage.decryptStringAsync(octets)).result
      })
      // Crochets de test, lus seulement par une application non empaquetée
      const testBase = app.isPackaged ? undefined : process.env['SKILLMANAGEMENT_TEST_GITHUB']
      const sansOutil = !app.isPackaged && process.env['SKILLMANAGEMENT_TEST_SKILLSPECTOR'] === 'aucun'
      // Un faux dossier personnel remplace tout le poste : les parcours de test ne lisent jamais la vraie configuration
      const poste = accueilDeTest ? posteReel(accueilDeTest, { PATH: join(accueilDeTest, 'bin') }) : posteReel(homedir())
      const skillspector = new SkillSpector(sansOutil ? { executable: null } : {})
      const analyseApprofondie = await skillspector.info()
      // Crochet de test, lu seulement par une application non empaquetée : remplace la langue du système (un choix fait dans les Réglages passe avant)
      const langueDeTest = app.isPackaged ? undefined : process.env['SKILLMANAGEMENT_TEST_LANGUE']
      services = {
        langue: () => langueEffective(reglages.get().langue, langueDeTest ?? app.getLocale()),
        etat,
        reglages,
        ctx,
        catalogue,
        info: { nom: app.getName(), version: app.getVersion(), plateforme: process.platform, reprises, analyseApprofondie },
        dialogues: creerDialogues((fr) => (services.langue() === 'fr' ? fr : traducteurEn.texte(fr))),
        nouvelId: identifiant,
        maintenant: () => new Date(),
        imports: new Map(),
        coffre,
        coffreDisponible: await safeStorage.isAsyncEncryptionAvailable(),
        redactions: new Redactions(),
        reseau: {},
        skillspector,
        miseAJour: creerMiseAJour(journal),
        poste,
        lancer: lancerReel,
        dossierInventaire: { chemin: null },
        mesure,
        changements,
        catalogueExtensions: null,
        sources: new Sources(testBase ? { apiBase: `${testBase}/api`, rawBase: `${testBase}/raw` } : CONFIG_PAR_DEFAUT)
      }
    } catch (erreur) {
      journal.error('Démarrage impossible', { type: erreur instanceof Error ? erreur.name : 'inconnu' })
      dialog.showErrorBox(
        'SkillManagement',
        erreur instanceof VersionFutureError
          ? erreur.message
          : "Les données de l'application n'ont pas pu être ouvertes. Fermez l'application puis relancez-la ; si le problème continue, joignez le fichier journal à votre demande d'aide."
      )
      app.quit()
      return
    }
    enregistrerIpc(services)
    installerMenu()
    creerFenetre()
    // Seulement si la personne l'a demandé dans les Réglages ; ne fait que relever ce qui a changé, jamais de remplacement
    void verifierAuDemarrage(services)
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) creerFenetre()
    })
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
