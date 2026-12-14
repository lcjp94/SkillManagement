// Essai réel avec « winget » : installe « jq » sur cet ordinateur, le retire, et vérifie que rien d'autre n'a changé.
// Il modifie l'ordinateur et télécharge environ 1 Mo depuis GitHub : ne le lancer qu'avec l'accord de la personne.
// Usage : npm run essai:winget -- --installer
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

if (!process.argv.includes('--installer')) {
  console.log('Rien n’a été fait. Cet essai installe puis désinstalle « jq » sur cet ordinateur : ajoutez --installer pour l’accepter.')
  process.exit(2)
}

const { posteAJour, posteReel } = await import('../src/main/fs/claude-code.ts')
const { lirePathInscrit } = await import('../src/main/fs/path-windows.ts')
const { lancerReel } = await import('../src/main/fs/processus.ts')
const { environnementReel } = await import('../src/main/fs/perimetre.ts')
const { creerStoreChangements } = await import('../src/main/store/changements-store.ts')
const { declare, seLance, trouverCommande } = await import('../src/main/fs/outils.ts')
const changements = await import('../src/main/fs/changements.ts')

const donnees = await mkdtemp(join(tmpdir(), 'jetable-'))
const journal = creerStoreChangements(donnees)
await journal.load()
const contexte = {
  poste: posteReel(homedir()),
  env: environnementReel(homedir(), donnees),
  lancer: lancerReel,
  journal,
  maintenant: () => new Date(),
  nouvelId: () => `essai-winget-${journal.get().changements.length + 1}`
}
const moyens = async () => ({ poste: await posteAJour(contexte.poste, lancerReel), lancer: lancerReel })
const voie = { type: 'winget', paquet: 'jqlang.jq' }

let echecs = 0
const noter = (question, reussi, detail = '') => {
  if (!reussi) echecs++
  console.log(`${reussi ? 'OUI ' : 'NON '} ${question}${detail ? ` : ${detail}` : ''}`)
}

/** Les logiciels que winget reconnaît, avec leur version. */
async function logiciels(nom) {
  const fichier = join(donnees, `${nom}.json`)
  const { poste } = await moyens()
  await lancerReel(join(poste.localAppData, 'Microsoft', 'WindowsApps', 'winget.exe'), ['export', '--output', fichier, '--source', 'winget', '--include-versions', '--disable-interactivity'], { timeoutMs: 180_000 })
  const contenu = JSON.parse(await readFile(fichier, 'utf8'))
  return contenu.Sources.flatMap((s) => s.Packages.map((p) => `${p.PackageIdentifier} ${p.Version}`)).sort()
}

async function pathPersonnel() {
  const inscrit = await lirePathInscrit(contexte.poste.registre, lancerReel)
  if (inscrit === null) throw new Error('Le PATH n’a pas pu être lu : la comparaison serait fausse.')
  return inscrit.personnel
}

try {
  const depart = await moyens()
  if ((await declare(depart, voie)) !== null || (await trouverCommande(depart.poste, lancerReel, 'jq')) !== null) {
    throw new Error('« jq » est déjà sur cet ordinateur : l’essai s’arrête sans rien faire.')
  }
  const avant = await logiciels('avant')
  const pathAvant = await pathPersonnel()
  const pose = await changements.installerOutil(contexte, { commande: 'jq', voie })
  noter('installation', pose.etat === 'fait', `version ${pose.apres}`)
  noter('jq se lance', await seLance(await moyens(), voie, 'jq'))
  noter('retrait', (await changements.defaire(contexte, null, pose.id)) === 'fait')
  noter('jq n’est plus là', (await declare(await moyens(), voie)) === null && (await trouverCommande((await moyens()).poste, lancerReel, 'jq')) === null)
  const apres = await logiciels('apres')
  const perdus = avant.filter((l) => !apres.includes(l))
  const ajoutes = apres.filter((l) => !avant.includes(l))
  noter('aucun logiciel d’avant n’a disparu ni changé', perdus.length === 0, perdus.join(', '))
  noter('aucun logiciel n’est resté en plus', ajoutes.length === 0, ajoutes.join(', '))
  const pathApres = await pathPersonnel()
  const restes = pathApres.filter((d) => !pathAvant.includes(d))
  noter('aucun dossier d’avant n’a quitté le PATH', pathAvant.every((d) => pathApres.includes(d)))
  noter('aucun dossier n’est resté en plus dans le PATH', restes.length === 0, restes.join(', '))
} finally {
  await rm(donnees, { recursive: true, force: true })
}
process.exitCode = echecs === 0 ? 0 : 1
