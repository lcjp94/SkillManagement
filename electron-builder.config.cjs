// Installeur Windows (NSIS, x64) et disque macOS (.dmg + .zip, Apple Silicon seulement : décision du 15 décembre 2026).
//
// Signature de code : FACULTATIVE. Sans certificat, l'installeur n'est pas signé et Windows affiche une alerte
// SmartScreen que la personne gère. Pour signer plus tard : variables CSC_LINK et CSC_KEY_PASSWORD (docs/DISTRIBUTION.md).
//
// Signature macOS : FACULTATIVE. Sans certificat « Developer ID Application » dans le trousseau (ou CSC_LINK et
// CSC_KEY_PASSWORD), l'application n'est pas signée et Gatekeeper la bloque au premier lancement. Notarisation seulement si
// APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD et APPLE_TEAM_ID sont définis (docs/DISTRIBUTION.md).
//
// Source des mises à jour, selon l'environnement de construction. Sans source, aucun fichier de mise à jour n'est
// embarqué et la vérification dit honnêtement qu'aucune source n'est configurée :
//   SM_GITHUB_OWNER + SM_GITHUB_REPO : « releases » d'un dépôt GitHub ;
//   SM_UPDATE_URL : serveur de fichiers (utilisé par le test de mise à jour, jamais pour la diffusion).
const { env } = process

function publication() {
  if (env.SM_GITHUB_OWNER && env.SM_GITHUB_REPO) return [{ provider: 'github', owner: env.SM_GITHUB_OWNER, repo: env.SM_GITHUB_REPO }]
  if (env.SM_UPDATE_URL) return [{ provider: 'generic', url: env.SM_UPDATE_URL }]
  return null
}

// Sans certificat, signature « ad hoc » ("-") : sans elle, la signature d'Electron devient invalide une fois l'application
// renommée et macOS annonce un programme « endommagé » (non contournable) au lieu d'un éditeur « non identifié ».
// SM_SIGNER=1 force la recherche d'un certificat dans le trousseau.
const signature = env.CSC_LINK || env.CSC_NAME || env.SM_SIGNER ? undefined : '-'
const notariser = Boolean(env.APPLE_ID && env.APPLE_APP_SPECIFIC_PASSWORD && env.APPLE_TEAM_ID)

module.exports = {
  appId: 'fr.skillmanagement.app',
  productName: 'SkillManagement',
  copyright: 'Copyright © 2026 Jean-Pierre Lai-Cheong, licence MIT',
  directories: { output: env.SM_SORTIE || 'release', buildResources: 'build' },
  files: ['out/**/*', 'package.json', 'LICENSE'],
  asar: true,
  // Aucun module natif : rien à reconstruire
  npmRebuild: false,
  win: { target: [{ target: 'nsis', arch: ['x64'] }], icon: 'build/icon.png' },
  mac: {
    // Le .zip sert aux mises à jour automatiques (electron-updater ne met pas à jour depuis un .dmg)
    target: [
      { target: 'dmg', arch: ['arm64'] },
      { target: 'zip', arch: ['arm64'] }
    ],
    icon: 'build/icon.png',
    category: 'public.app-category.productivity',
    identity: signature,
    // Environnement renforcé seulement avec un vrai certificat : en « ad hoc », il bloquerait le chargement des bibliothèques d'Electron
    hardenedRuntime: signature !== '-',
    gatekeeperAssess: false,
    entitlements: 'build/entitlements.mac.plist',
    entitlementsInherit: 'build/entitlements.mac.plist',
    notarize: notariser,
    // Langues du système connues de l'application : les menus (Édition, Fenêtre…) s'écrivent dans la langue de la personne
    extendInfo: { CFBundleDevelopmentRegion: 'fr', CFBundleLocalizations: ['fr', 'en'] },
    artifactName: 'SkillManagement-${version}-${arch}.${ext}'
  },
  dmg: { title: 'SkillManagement ${version}' },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    deleteAppDataOnUninstall: false,
    // Installeur en français (identifiant de langue Windows 1036)
    language: '1036',
    installerLanguages: ['fr_FR'],
    artifactName: 'SkillManagement-Setup-${version}.${ext}',
    shortcutName: 'SkillManagement',
    uninstallDisplayName: 'SkillManagement'
  },
  publish: publication()
}
