// Installeur Windows (NSIS), et image disque macOS (.dmg, expérimentale : voir docs/DISTRIBUTION.md).
// La version Windows est la seule testée sur ce poste (décision du 26 octobre 2026) ; la version macOS se construit
// uniquement sur un Mac (le workflow GitHub « macOS » le fait), jamais depuis Windows.
//
// Signature de code : FACULTATIVE. Sans certificat, l'installeur n'est pas signé et Windows affiche une alerte
// SmartScreen que la personne gère. Pour signer plus tard : variables CSC_LINK et CSC_KEY_PASSWORD (docs/DISTRIBUTION.md).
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
  // macOS : ni compte Apple Developer ni notarisation. La signature « ad hoc » ("-") est indispensable sur Apple Silicon
  // (sans elle, l'application ne se lance pas) ; elle ne remplace pas une signature d'éditeur : Gatekeeper bloque encore
  // le premier lancement. Le mode « runtime renforcé » est coupé, car il rejette les bibliothèques d'Electron en ad hoc.
  mac: {
    target: [{ target: 'dmg', arch: ['arm64', 'x64'] }],
    icon: 'build/icon.png',
    category: 'public.app-category.developer-tools',
    identity: '-',
    hardenedRuntime: false,
    gatekeeperAssess: false,
    notarize: false,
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
