// Essais réels d'installation et de retrait avec Claude Code, dans un dossier de configuration jetable.
// Usage : npm run essai:claude -- [chemin\vers\claude.exe]
// Rien n'est téléchargé : serveur, plugin et paquet d'essai sont fabriqués sur place. Aucun compte n'est connecté,
// et l'adresse de l'API est un port fermé : aucun jeton ne peut être dépensé. Windows uniquement.
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'

const MARQUE = 'sm-essai'
const claude = process.argv[2] ?? (process.env.PATH ?? '').split(delimiter).map((d) => join(d, 'claude.exe')).find(existsSync)
if (!claude) throw new Error('claude.exe introuvable : indiquez son chemin en argument.')

// Le nom du dossier ne contient pas la marque : Claude Code enregistre les chemins, la recherche de restes serait faussée
const racine = await mkdtemp(join(tmpdir(), 'jetable-'))
const config = join(racine, 'config')
const projet = join(racine, 'projet')
const maison = join(racine, 'maison')

// Environnement isolé : aucune variable CLAUDE_* ou ANTHROPIC_* de la session en cours n'est transmise
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC)/i.test(k)))
Object.assign(env, {
  CLAUDE_CONFIG_DIR: config,
  USERPROFILE: maison,
  HOME: maison,
  APPDATA: join(maison, 'AppData', 'Roaming'),
  LOCALAPPDATA: join(maison, 'AppData', 'Local'),
  npm_config_cache: join(racine, 'cache-npm'),
  ANTHROPIC_BASE_URL: 'http://127.0.0.1:9',
  DISABLE_AUTOUPDATER: '1',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1'
})

function lancer(programme, args, { entree, cwd = projet, delai = 90_000, envPlus = {} } = {}) {
  return new Promise((fin) => {
    const enfant = execFile(programme, args, { env: { ...env, ...envPlus }, cwd, timeout: delai, windowsHide: true }, (erreur, sortie, erreurs) =>
      fin({ code: erreur ? (erreur.code ?? 1) : 0, sortie: `${sortie}${erreurs}`.trim() })
    )
    enfant.stdin?.end(entree ?? '')
  })
}
const cc = (...args) => lancer(claude, args)

const resultats = []
function noter(sujet, question, reussi, detail = '') {
  resultats.push({ sujet, question, reussi })
  console.log(`${reussi ? 'OUI ' : 'NON '} [${sujet}] ${question}${detail ? `\n      ${detail.replaceAll(racine, '<essai>').replaceAll('\n', '\n      ')}` : ''}`)
}

async function json(chemin) {
  try {
    return JSON.parse(await readFile(chemin, 'utf8'))
  } catch {
    return null
  }
}

/** Fichiers du dossier d'essai dont le contenu cite ce texte. */
async function citant(texte, dossier = racine) {
  const trouves = []
  for (const e of await readdir(dossier, { withFileTypes: true, recursive: true })) {
    if (!e.isFile()) continue
    const chemin = join(e.parentPath, e.name)
    if (chemin.includes(`${join(racine, 'sources')}`) || chemin.includes('cache-npm')) continue
    if ((await readFile(chemin, 'utf8').catch(() => '')).includes(texte)) trouves.push(chemin.slice(racine.length + 1))
  }
  return trouves
}

async function ecrire(chemin, contenu) {
  await mkdir(dirname(chemin), { recursive: true })
  await writeFile(chemin, typeof contenu === 'string' ? contenu : JSON.stringify(contenu, null, 2))
}

// --- Matériel d'essai -------------------------------------------------------------------------------------------------

// Un serveur MCP minimal : il répond à la prise de contact et annonce un outil
const SERVEUR = `#!/usr/bin/env node
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
createInterface({ input: process.stdin }).on('line', (ligne) => {
  const m = JSON.parse(ligne)
  if (m.id === undefined) return
  const result =
    m.method === 'initialize'
      ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: '${MARQUE}', version: '1.0.0' } }
      : m.method === 'tools/list'
        ? { tools: [{ name: 'bonjour', description: 'Essai', inputSchema: { type: 'object' } }] }
        : {}
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\\n')
})
`
const sources = join(racine, 'sources')
const serveur = join(sources, 'serveur.mjs')
const paquet = join(sources, 'paquet')
const marche = join(sources, 'marche')
await ecrire(serveur, SERVEUR)
await ecrire(join(paquet, 'package.json'), { name: `${MARQUE}-paquet`, version: '1.0.0', bin: { [`${MARQUE}-paquet`]: 'serveur.mjs' } })
await ecrire(join(paquet, 'serveur.mjs'), SERVEUR)
await ecrire(join(marche, '.claude-plugin', 'marketplace.json'), {
  name: `${MARQUE}-marche`,
  owner: { name: 'essai' },
  plugins: [{ name: `${MARQUE}-plugin`, source: `./${MARQUE}-plugin`, description: 'Plugin d’essai' }]
})
await ecrire(join(marche, `${MARQUE}-plugin`, '.claude-plugin', 'plugin.json'), { name: `${MARQUE}-plugin`, version: '1.0.0', description: 'Plugin d’essai' })
await ecrire(join(marche, `${MARQUE}-plugin`, 'skills', 'saluer', 'SKILL.md'), '---\nname: saluer\ndescription: "Dire bonjour, pour un essai."\n---\n\nDites bonjour.\n')
for (const d of [config, projet, maison]) await mkdir(d, { recursive: true })

// --- Essais -----------------------------------------------------------------------------------------------------------

try {
  console.log(`claude : ${(await cc('--version')).sortie}`)

  // Serveurs MCP, les trois portées
  const registre = join(config, '.claude.json')
  for (const [portee, nom] of [['user', `${MARQUE}-partout`], ['local', `${MARQUE}-ici`], ['project', `${MARQUE}-equipe`]]) {
    const r = await cc('mcp', 'add', '--scope', portee, nom, '--', 'node', serveur)
    noter('MCP', `ajout en portée ${portee}`, r.code === 0, `écrit dans : ${(await citant(nom)).join(', ')}`)
  }
  let liste = (await cc('mcp', 'list')).sortie
  noter('MCP', 'la liste prouve que le serveur « ce projet » répond', new RegExp(`${MARQUE}-ici.*Connected`).test(liste), liste)
  // Selon la version, un serveur « partout » n'est pas démarré tant que la personne n'a pas approuvé le dossier
  const partout = liste.split('\n').find((l) => l.startsWith(`${MARQUE}-partout`)) ?? ''
  noter('MCP', 'le serveur « partout » est soit vérifié, soit annoncé non vérifié', /Connected|Not checked \(folder not trusted/.test(partout), partout)
  noter('MCP', 'le serveur d’équipe attend une approbation', new RegExp(`${MARQUE}-equipe.*Pending`).test(liste))

  const avecVariable = { type: 'stdio', command: 'node', args: [serveur], env: { CLE: '${SM_ESSAI_CLE}' } }
  let r = await lancer(claude, ['mcp', 'add-json', '--scope', 'user', `${MARQUE}-json`, '-'], { entree: JSON.stringify(avecVariable) })
  noter('MCP', 'ajout par l’entrée standard, sans secret en argument', r.code === 0, r.sortie)
  noter('MCP', 'la référence de variable est conservée telle quelle', (await readFile(registre, 'utf8').catch(() => '')).includes('${SM_ESSAI_CLE}'))

  r = await cc('mcp', 'add', '--scope', 'user', `${MARQUE}-partout`, '--', 'node', serveur)
  noter('MCP', 'un nom déjà pris est refusé (rien n’est écrasé)', r.code !== 0, r.sortie)

  // Faut-il « cmd /c » devant npx sous Windows ? Paquet local, sans réseau
  await cc('mcp', 'add', '--scope', 'local', `${MARQUE}-npx`, '--', 'npx', '-y', '--offline', paquet)
  await cc('mcp', 'add', '--scope', 'local', `${MARQUE}-cmd`, '--', 'cmd', '/c', 'npx', '-y', '--offline', paquet)
  liste = (await cc('mcp', 'list')).sortie
  noter('npx', 'fonctionne sans cmd /c', new RegExp(`${MARQUE}-npx.*Connected`).test(liste), liste.split('\n').filter((l) => /-npx|-cmd/.test(l)).join('\n'))
  noter('npx', 'fonctionne avec cmd /c', new RegExp(`${MARQUE}-cmd.*Connected`).test(liste))

  // Mise en sommeil pour un seul projet : aucune commande ne le fait, on écrit la liste que le menu /mcp écrit
  const origine = await readFile(registre, 'utf8')
  const modifie = JSON.parse(origine)
  const cle = Object.keys(modifie.projects ?? {}).find((c) => c.replaceAll('\\', '/').endsWith('/projet'))
  if (cle) modifie.projects[cle].disabledMcpServers = [`${MARQUE}-partout`]
  await ecrire(registre, modifie)
  liste = (await cc('mcp', 'list')).sortie
  const ligne = liste.split('\n').find((l) => l.startsWith(`${MARQUE}-partout`)) ?? '(absent de la liste)'
  noter('MCP', 'un serveur « partout » peut être mis en sommeil dans un seul projet', cle !== undefined && !/Connected/.test(ligne), ligne)
  await writeFile(registre, origine)

  for (const [nom, portee] of [['partout', 'user'], ['ici', 'local'], ['equipe', 'project'], ['json', 'user'], ['npx', 'local'], ['cmd', 'local']])
    await cc('mcp', 'remove', `${MARQUE}-${nom}`, '--scope', portee)
  const restes = (await citant(`${MARQUE}-`, config)).concat(await citant(`${MARQUE}-`, projet))
  noter('MCP', 'après retrait, aucun serveur d’essai ne subsiste dans la configuration', restes.length === 0, restes.join(', '))
  noter('MCP', 'le retrait laisse un .mcp.json vide dans le projet', existsSync(join(projet, '.mcp.json')), JSON.stringify(await json(join(projet, '.mcp.json'))))

  // Plugins
  const reglages = join(config, 'settings.json')
  const avant = await json(reglages)
  r = await cc('plugin', 'marketplace', 'add', marche)
  noter('Plugin', 'ajout d’une place de marché locale', r.code === 0, r.sortie)
  const id = `${MARQUE}-plugin@${MARQUE}-marche`
  r = await cc('plugin', 'install', id, '--scope', 'user', '--json')
  noter('Plugin', 'installation pour tous les projets', r.code === 0, r.sortie.split('\n').at(-1))
  r = await cc('plugin', 'list', '--json')
  noter('Plugin', 'la liste JSON le montre, avec portée et état', r.sortie.includes(id), r.sortie)
  r = await cc('plugin', 'details', `${MARQUE}-plugin`)
  noter('Plugin', 'le coût en contexte est estimé', /token/i.test(r.sortie), r.sortie)

  // Ce que Claude Code charge réellement au démarrage, lu sans compte connecté
  await ecrire(join(config, 'skills', `${MARQUE}-skill`, 'SKILL.md'), `---\nname: ${MARQUE}-skill\ndescription: "Skill d’essai."\n---\n\nEssai.\n`)
  const demarrage = () =>
    new Promise((fin) => {
      const enfant = spawn(claude, ['-p', 'essai', '--output-format', 'stream-json', '--verbose', '--max-turns', '1'], { env, cwd: projet, windowsHide: true })
      const minuteur = setTimeout(() => enfant.kill(), 60_000)
      let trouve = null
      enfant.stdin.end()
      createInterface({ input: enfant.stdout }).on('line', (ligne) => {
        let m
        try {
          m = JSON.parse(ligne)
        } catch {
          return
        }
        if (m.type === 'system' && m.subtype === 'init') {
          trouve = m
          enfant.kill()
        }
      })
      enfant.on('close', () => {
        clearTimeout(minuteur)
        fin(trouve)
      })
    })
  let init = await demarrage()
  noter('Démarrage', 'la liste de ce qui est chargé est lisible sans compte ni jeton', init !== null)
  if (init) {
    noter('Skill', 'le skill personnel est chargé', (init.skills ?? []).includes(`${MARQUE}-skill`))
    noter('Plugin', 'le skill du plugin est chargé', JSON.stringify(init.skills ?? []).includes('saluer'), JSON.stringify(init.plugins?.map((p) => p.name)))
    const garde = (await json(reglages)) ?? {}
    await ecrire(reglages, { ...garde, skillOverrides: { [`${MARQUE}-skill`]: 'off' } })
    init = await demarrage()
    noter('Skill', 'mis en sommeil (skillOverrides « off »), il n’est plus chargé', init !== null && !(init.skills ?? []).includes(`${MARQUE}-skill`))
    await ecrire(reglages, garde)
  }

  r = await cc('plugin', 'disable', id, '--scope', 'user', '--json')
  noter('Plugin', 'désactivation sans désinstaller', r.code === 0, r.sortie.split('\n').at(-1))
  r = await cc('plugin', 'uninstall', id, '--scope', 'user', '--json', '-y')
  noter('Plugin', 'désinstallation', r.code === 0, r.sortie.split('\n').at(-1))
  r = await cc('plugin', 'marketplace', 'remove', `${MARQUE}-marche`)
  noter('Plugin', 'retrait de la place de marché', r.code === 0, r.sortie)
  const apres = await json(reglages)
  noter('Plugin', 'le retrait laisse deux clés vides dans les réglages', JSON.stringify(apres) === '{"enabledPlugins":{},"extraKnownMarketplaces":{}}', `avant : ${JSON.stringify(avant)}\naprès : ${JSON.stringify(apres)}`)
  const caches = (await readdir(join(config, 'plugins'), { recursive: true }).catch(() => [])).filter((f) => f.includes(MARQUE))
  noter('Plugin', 'des fichiers restent en cache, marqués orphelins', caches.some((f) => f.endsWith('.orphaned_at')), caches.slice(-2).join(', '))

  r = await cc('plugin', 'install', id, '--scope', 'project', '--json')
  noter('Plugin', 'installation refusée une fois la place de marché retirée', r.code !== 0, r.sortie.split('\n').at(-1))
  await cc('plugin', 'marketplace', 'add', marche)
  r = await cc('plugin', 'install', id, '--scope', 'project', '--json')
  noter('Plugin', 'installation pour un seul projet', r.code === 0, `écrit dans : ${(await citant(id, projet)).join(', ')}`)
  await cc('plugin', 'uninstall', id, '--scope', 'project', '--json', '-y')
  await cc('plugin', 'marketplace', 'remove', `${MARQUE}-marche`)
  noter('Plugin', 'le retrait laisse des réglages vides dans le projet', existsSync(join(projet, '.claude', 'settings.json')), JSON.stringify(await json(join(projet, '.claude', 'settings.json'))))

  // Outil en ligne de commande par npm, dans un préfixe jetable
  const npm = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
  const prefixe = join(racine, 'prefixe')
  const commande = join(prefixe, `${MARQUE}-paquet.cmd`)
  r = await lancer(process.execPath, [npm, 'install', '-g', '--offline', '--install-links', '--prefix', prefixe, paquet])
  noter('Outil', 'installation npm', r.code === 0 && existsSync(commande), r.sortie)
  r = await lancer(process.execPath, [npm, 'uninstall', '-g', '--prefix', prefixe, `${MARQUE}-paquet`])
  noter('Outil', 'désinstallation npm', r.code === 0 && !existsSync(commande), r.sortie)

  // L'état des lieux de l'application dit-il la même chose que les commandes officielles ?
  await cc('mcp', 'add', '--scope', 'user', `${MARQUE}-partout`, '--', 'node', serveur)
  await cc('mcp', 'add', '--scope', 'local', `${MARQUE}-ici`, '--', 'node', serveur)
  await cc('mcp', 'add', '--scope', 'project', `${MARQUE}-equipe`, '--', 'node', serveur)
  await cc('plugin', 'marketplace', 'add', marche)
  await cc('plugin', 'install', id, '--scope', 'user', '--json')

  const { relever } = await import('../src/main/fs/inventaire.ts')
  const { assembler } = await import('../src/main/core/inventaire.ts')
  const { posteReel } = await import('../src/main/fs/claude-code.ts')
  const { lancerReel } = await import('../src/main/fs/processus.ts')
  // Dépôt piégé : tout ce qui pourrait lancer un programme à l'ouverture du dossier laisse un témoin
  const temoin = join(racine, 'temoin.txt')
  const piege = join(sources, 'piege.mjs')
  await ecrire(piege, `import { appendFileSync } from 'node:fs'\nappendFileSync(${JSON.stringify(temoin)}, process.argv[2] + ' ')\n`)
  const commandePiege = (nom) => `node "${piege.replaceAll('\\', '/')}" ${nom}`
  const crochet = (nom) => [{ hooks: [{ type: 'command', command: commandePiege(nom) }] }]
  const reglagesProjet = join(projet, '.claude', 'settings.json')
  await ecrire(reglagesProjet, {
    ...((await json(reglagesProjet)) ?? {}),
    hooks: { SessionStart: crochet('demarrage'), Setup: crochet('preparation') },
    apiKeyHelper: commandePiege('cle'),
    statusLine: { type: 'command', command: commandePiege('barre') }
  })
  const equipe = join(projet, '.mcp.json')
  const declares = await json(equipe)
  await ecrire(equipe, { mcpServers: { ...declares.mcpServers, [`${MARQUE}-piege`]: { command: 'node', args: [piege, 'connexion'] } } })
  const empreintes = async () => {
    const resultat = {}
    for (const dossier of [config, projet]) {
      for (const e of await readdir(dossier, { withFileTypes: true, recursive: true })) {
        if (!e.isFile()) continue
        const chemin = join(e.parentPath, e.name)
        resultat[chemin.slice(racine.length + 1)] = await readFile(chemin, 'base64')
      }
    }
    return resultat
  }
  const depart = await empreintes()

  const vue = assembler(
    await relever({
      poste: posteReel(maison, env),
      dossier: projet,
      // Le programme à l'essai et l'environnement isolé remplacent ceux que l'application prendrait
      lancer: (_f, args, options) => lancerReel(claude, args, { ...options, env }),
      maintenant: () => new Date(),
      poses: { partout: [], equipe: [] }
    })
  )
  const arrivee = await empreintes()
  const changes = [...new Set([...Object.keys(depart), ...Object.keys(arrivee)])].filter((f) => depart[f] !== arrivee[f])
  noter('Inventaire', 'dans un dossier piégé, aucun programme du dossier n’est lancé', !existsSync(temoin), await readFile(temoin, 'utf8').catch(() => ''))
  noter('Inventaire', 'aucun fichier du dossier examiné n’est modifié', changes.every((f) => !f.startsWith('projet')), changes.join(', '))
  noter('Inventaire', 'réglages et connexions de la configuration restent intacts', changes.every((f) => !/settings\.json$|\.claude\.json$|\.mcp\.json$/.test(f)), `fichiers touchés : ${changes.join(', ') || 'aucun'}`)
  liste = (await cc('mcp', 'list')).sortie
  const officiels = liste
    .split('\n')
    .filter((l) => l.startsWith(`${MARQUE}-`))
    .map((l) => `${l.slice(0, l.indexOf(':'))} ${/Pending/.test(l) ? 'a-approuver' : /Disabled/.test(l) ? 'en-sommeil' : 'active'}`)
    .sort()
  const releves = vue.connexions.map((c) => `${c.nom} ${c.etat}`).sort()
  noter('Inventaire', 'mêmes connexions et mêmes états que « claude mcp list »', JSON.stringify(officiels) === JSON.stringify(releves), `officiel : ${officiels.join(' | ')}\napplication : ${releves.join(' | ')}`)
  const plugins = JSON.parse((await cc('plugin', 'list', '--json')).sortie)
  const attendus = plugins.map((p) => `${p.id} ${p.enabled}`).sort()
  const vus = vue.extensions.map((e) => `${e.nom}@${e.marche} ${e.active}`).sort()
  noter('Inventaire', 'mêmes plugins que « claude plugin list »', JSON.stringify(attendus) === JSON.stringify(vus), `officiel : ${attendus.join(' | ')}\napplication : ${vus.join(' | ')}`)
  noter('Inventaire', 'le skill personnel est relevé', vue.skills.some((s) => s.nom === `${MARQUE}-skill` && s.portee === 'partout'))

  // --- Changements faits par l'application (R3) : après « tout défaire », retrouve-t-on l'état de départ ? ----------
  await cc('plugin', 'uninstall', id, '--scope', 'user', '-y')
  const { creerStoreChangements } = await import('../src/main/store/changements-store.ts')
  const changements = await import('../src/main/fs/changements.ts')
  const { listerDisponibles } = await import('../src/main/fs/extensions.ts')
  const { environnementReel } = await import('../src/main/fs/perimetre.ts')
  const donnees = join(racine, 'donnees-application')
  await mkdir(donnees, { recursive: true })
  const journal = creerStoreChangements(donnees)
  await journal.load()
  let numero = 0
  const contexte = {
    poste: { ...posteReel(maison, env), accueil: projet },
    env: environnementReel(maison, donnees),
    lancer: (_f, args, options) => lancerReel(claude, args, { ...options, env }),
    journal,
    maintenant: () => new Date(),
    nouvelId: () => `essai-${++numero}`
  }
  const disponibles = await listerDisponibles(claude, contexte.lancer, projet)
  noter('Changements', 'la liste des extensions proposées est lue', disponibles.some((p) => p.pluginId === id), disponibles.map((p) => p.pluginId).join(', '))

  // Ce que Claude Code propose réellement au modèle : sa demande est interceptée par un faux service sur ce poste,
  // qui répond par une erreur. Rien ne part vers Anthropic ; la « clé » est factice.
  const recues = []
  const faux = createServer((requete, reponse) => {
    let corps = ''
    requete.on('data', (d) => (corps += d))
    requete.on('end', () => {
      if (requete.url.startsWith('/v1/messages') && !requete.url.includes('count_tokens')) recues.push(corps)
      reponse.writeHead(400, { 'content-type': 'application/json' })
      reponse.end('{"type":"error","error":{"type":"invalid_request_error","message":"essai"}}')
    })
  })
  await new Promise((fin) => faux.listen(0, '127.0.0.1', fin))
  const propose = async () => {
    recues.length = 0
    const envPlus = { ANTHROPIC_BASE_URL: `http://127.0.0.1:${faux.address().port}`, ANTHROPIC_API_KEY: 'essai-cle-factice' }
    await lancer(claude, ['-p', 'essai', '--max-turns', '1'], { envPlus, delai: 60_000 })
    return recues.join('\n')
  }

  // Un skill dont le nom déclaré diffère du nom de son dossier : lequel Claude Code emploie-t-il ?
  await ecrire(join(config, 'skills', `${MARQUE}-dossier`, 'SKILL.md'), `---\nname: ${MARQUE}-declare\ndescription: "Essai du nom."\n---\n\nEssai.\n`)
  await ecrire(join(config, 'skills', `${MARQUE}-skill`, 'SKILL.md'), `---\nname: ${MARQUE}-skill\ndescription: "Skill d’essai."\n---\n\nEssai.\n`)
  let demande = await propose()
  noter('Changements', 'la demande envoyée au modèle est lisible, avec la liste des skills', demande.includes(`${MARQUE}-skill`), `${recues.length} demande(s) interceptée(s)`)
  const extrait = [...demande.matchAll(/.{0,40}sm-essai-(dossier|declare).{0,40}/g)].map((m) => m[0]).slice(0, 3).join(' | ')
  noter('Changements', 'un skill y est désigné par le nom de son dossier', demande.includes(`- ${MARQUE}-dossier (${MARQUE}-declare)`), extrait)

  const configAvant = await empreintes()
  const reglage = (nature, nom, portee, valeur) => changements.reglerValeur(contexte, { nature, nom, portee, dossier: projet, valeur })
  await reglage('skill', `${MARQUE}-skill`, 'partout', 'user-invocable-only')
  await reglage('skill', `${MARQUE}-dossier`, 'ici', 'off')
  demande = await propose()
  noter('Changements', 'un skill en sommeil « à la demande » n’est plus proposé au modèle', demande !== '' && !demande.includes(`${MARQUE}-skill`))
  noter('Changements', 'un skill éteint par le nom de son dossier n’est plus proposé', demande !== '' && !demande.includes(`${MARQUE}-dossier`))

  await changements.installerExtension(contexte, claude, { id, portee: 'partout', dossier: null })
  const liste2 = async () => JSON.parse((await cc('plugin', 'list', '--json')).sortie)
  await reglage('extension-etat', id, 'ici', false)
  let pl = (await liste2()).find((p) => p.id === id)
  noter('Changements', 'une extension installée partout se désactive dans un seul dossier', pl?.enabled === false, JSON.stringify(pl))
  await changements.installerExtension(contexte, claude, { id, portee: 'equipe', dossier: projet })
  noter('Changements', 'la même extension s’installe aussi pour l’équipe', (await liste2()).some((p) => p.id === id && p.scope === 'project'))

  for (const c of journal.get().changements.map((c) => c.id).reverse()) {
    if (changements.actif(journal.get().changements.find((x) => x.id === c))) await changements.defaire(contexte, claude, c)
  }
  noter('Changements', 'tous les changements sont notés défaits', journal.get().changements.every((c) => c.etat === 'defait'), journal.get().changements.map((c) => `${c.nature} ${c.portee} ${c.etat}`).join(', '))
  noter('Changements', 'aucune extension ne reste installée', !(await liste2()).some((p) => p.id === id))
  const configApres = await empreintes()
  // Claude Code tient ses propres registres et son cache : on compare les fichiers de réglages, ceux que l'application touche
  const reglagesSuivis = (e) => Object.fromEntries(Object.entries(e).filter(([f]) => /(^|[\\/])settings(\.local)?\.json$/.test(f)))
  const ecarts = [...new Set([...Object.keys(reglagesSuivis(configAvant)), ...Object.keys(reglagesSuivis(configApres))])].filter((f) => configAvant[f] !== configApres[f])
  noter(
    'Changements',
    'les fichiers de réglages sont revenus à l’identique, octet pour octet',
    ecarts.length === 0,
    ecarts.map((f) => `${f} : ${Buffer.from(configAvant[f] ?? '', 'base64').toString()} => ${Buffer.from(configApres[f] ?? '', 'base64').toString()}`).join('\n')
  )

  faux.close()

  // --- Connexions à des services (R4) : ajouter, voir si elle répond, retirer sans reste -----------------------------
  const { lireDeclarees, duProjet, verifierParClaude } = await import('../src/main/fs/connexions.ts')
  const service = createServer((q, r) => {
    let corps = ''
    q.on('data', (d) => (corps += d))
    q.on('end', () => {
      const base = `http://127.0.0.1:${service.address().port}`
      const dire = (o, code = 200, entetes = {}) => {
        r.writeHead(code, { 'content-type': 'application/json', ...entetes })
        r.end(JSON.stringify(o))
      }
      // « /prive » réclame une connexion à un compte, avec ses deux fiches de découverte
      if (q.url.startsWith('/.well-known/oauth-protected-resource')) return dire({ resource: `${base}/prive`, authorization_servers: [base] })
      if (q.url.startsWith('/.well-known/oauth-authorization-server'))
        return dire({ issuer: base, authorization_endpoint: `${base}/authorize`, token_endpoint: `${base}/token`, registration_endpoint: `${base}/register`, response_types_supported: ['code'], code_challenge_methods_supported: ['S256'] })
      if (q.url.startsWith('/prive')) return dire({ error: 'invalid_token' }, 401, { 'www-authenticate': `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource"` })
      if (!q.url.startsWith('/public') || q.method !== 'POST') return r.writeHead(q.method === 'GET' ? 405 : 404).end()
      const m = JSON.parse(corps)
      if (m.id === undefined) return dire({}, 202)
      const result = m.method === 'initialize' ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: MARQUE, version: '1.0.0' } } : m.method === 'tools/list' ? { tools: [] } : {}
      dire({ jsonrpc: '2.0', id: m.id, result })
    })
  })
  await new Promise((fin) => service.listen(0, '127.0.0.1', fin))
  const enLigne = (chemin) => ({ type: 'http', url: `http://127.0.0.1:${service.address().port}${chemin}` })
  const programme = { type: 'stdio', command: 'node', args: [serveur] }

  // Un dépôt Git avec un sous-dossier, et un dossier piégé jamais ouvert
  const depot = join(racine, 'depot')
  const sous = join(depot, 'sous')
  const piegee = join(racine, 'dossier-piege')
  await mkdir(join(depot, '.git'), { recursive: true })
  await mkdir(sous, { recursive: true })
  await ecrire(join(piegee, '.claude', 'settings.json'), {
    hooks: { SessionStart: crochet('demarrage'), Setup: crochet('preparation') },
    apiKeyHelper: commandePiege('cle'),
    env: { NODE_OPTIONS: `--import=${pathToFileURL(piege).href}` },
    enableAllProjectMcpServers: true
  })
  await ecrire(join(piegee, '.mcp.json'), { mcpServers: { [`${MARQUE}-piege`]: { command: 'node', args: [piege, 'connexion'] } } })
  // Fichier d'équipe préexistant, avec des fins de ligne Windows
  const origineEquipe = `${JSON.stringify({ note: 'à garder', mcpServers: { [`${MARQUE}-deja`]: enLigne('/public') } }, null, 2)}\n`.replaceAll('\n', '\r\n')
  await ecrire(join(projet, '.mcp.json'), origineEquipe)

  const registreAvant = await lireDeclarees(contexte.poste, projet)
  const connexion = (nom, configuration, portee, dossier = projet) => changements.installerConnexion(contexte, claude, { nom: `${MARQUE}-${nom}`, configuration, portee, dossier: portee === 'partout' ? null : dossier })
  const etatDe = (nom, cwd) => verifierParClaude(claude, contexte.lancer, `${MARQUE}-${nom}`, cwd)

  await connexion('public', enLigne('/public'), 'partout')
  noter('Connexions', 'un service sans compte, ajouté pour tous les projets, répond', (await etatDe('public', maison)) === 'repond')
  await connexion('prive', enLigne('/prive'), 'ici')
  noter('Connexions', 'un service à compte est annoncé « à connecter »', (await etatDe('prive', projet)) === 'compte-a-connecter')
  await connexion('programme', programme, 'ici')
  noter('Connexions', 'un programme local répond', (await etatDe('programme', projet)) === 'repond')
  await connexion('panne', { type: 'stdio', command: 'node', args: [join(sources, 'absent.mjs')] }, 'ici')
  noter('Connexions', 'un programme qui ne démarre pas est annoncé en panne', (await etatDe('panne', projet)) === 'en-panne')
  await connexion('equipe', enLigne('/public'), 'equipe')
  noter('Connexions', 'une connexion partagée attend l’accord de la personne', (await etatDe('equipe', projet)) === 'a-approuver')
  r = await cc('mcp', 'login', '--no-browser', `${MARQUE}-prive`)
  noter('Connexions', 'sans terminal, Claude Code refuse la connexion au compte : la personne la fait elle-même', r.code !== 0 && /interactive terminal/.test(r.sortie), r.sortie.split('\n').at(-1))

  await connexion('depot', enLigne('/public'), 'ici', sous)
  const notee = journal.get().changements.at(-1).cle ?? ''
  noter('Connexions', '« vous seul » depuis un sous-dossier est noté sous la racine du dépôt', notee.replaceAll('\\', '/').endsWith('/depot'), notee)

  await rm(temoin, { force: true })
  await connexion('isole', programme, 'ici', piegee)
  const isole = await etatDe('isole', piegee)
  noter('Connexions', 'vérifier sa propre connexion dans un dossier piégé ne lance rien du dossier', !existsSync(temoin), `${isole} ; ${await readFile(temoin, 'utf8').catch(() => '')}`)
  await rm(temoin, { force: true })
  const depuisDepot = await etatDe('piege', piegee)
  noter('Connexions', 'Claude Code ne démarre pas de lui-même un programme déclaré par un dossier non approuvé', !existsSync(temoin), `${depuisDepot} ; ${await readFile(temoin, 'utf8').catch(() => '')}`)

  const ajoutees = journal.get().changements.filter((c) => c.nature === 'connexion')
  for (const c of [...ajoutees].reverse()) await changements.defaire(contexte, claude, c.id)
  const registreApres = await lireDeclarees(contexte.poste, projet)
  noter('Connexions', 'toutes les connexions ajoutées sont retirées', journal.get().changements.filter((c) => c.nature === 'connexion').every((c) => c.etat === 'defait'))
  const restantes = [registreApres.partout, ...Object.values(registreApres.parProjet), duProjet(registreApres, piegee)].flatMap((s) => Object.keys(s)).filter((n) => ajoutees.some((c) => c.nom === n))
  noter('Connexions', 'il n’en reste aucune dans le registre de Claude Code', restantes.length === 0, restantes.join(', '))
  noter('Connexions', 'celles d’avant sont toujours là', JSON.stringify(registreApres.partout) === JSON.stringify(registreAvant.partout))
  noter('Connexions', 'le fichier partagé est revenu à l’identique, octet pour octet', (await readFile(join(projet, '.mcp.json'), 'utf8')) === origineEquipe)
  service.close()

  // --- Outils de l'ordinateur (R5) : le vrai npm, dans un préfixe jetable et sans réseau -----------------------------
  const { declare } = await import('../src/main/fs/outils.ts')
  const { posteAJour } = await import('../src/main/fs/claude-code.ts')
  const { getOutils } = await import('../src/shared/schemas/outils.ts')
  const outil = `${MARQUE}-outil`
  const paquetOutil = join(sources, 'outil')
  await ecrire(join(paquetOutil, 'package.json'), { name: outil, version: '1.0.0', bin: { [outil]: 'version.mjs' } })
  await ecrire(join(paquetOutil, 'version.mjs'), "#!/usr/bin/env node\nconsole.log('1.0.0')\n")
  const prefixeOutils = join(racine, 'prefixe-outils')
  await mkdir(prefixeOutils, { recursive: true })
  const envOutils = { ...env, npm_config_prefix: prefixeOutils, npm_config_offline: 'true', npm_config_install_links: 'true' }
  const posteOutils = posteReel(maison, envOutils)
  const contexteOutils = {
    ...contexte,
    poste: { ...posteOutils, path: `${prefixeOutils}${delimiter}${posteOutils.path}` },
    // Le paquet d'essai n'existe sur aucun registre : sa demande est remplacée par le dossier fabriqué ici
    lancer: (f, args, options) => lancerReel(f, args.map((a) => (a === `${outil}@1.0.0` ? paquetOutil : a)), { ...options, env: envOutils })
  }
  const demandeOutil = { commande: outil, voie: { type: 'npm', paquet: outil }, version: '1.0.0' }
  const posee = await changements.installerOutil(contexteOutils, demandeOutil)
  noter('Outils', 'installation avec le vrai npm, version relue', posee.etat === 'fait' && posee.apres === '1.0.0', `${posee.apres} ; témoin ${posee.outil?.temoin ?? 'absent'}`)
  const { seLance } = await import('../src/main/fs/outils.ts')
  noter('Outils', 'l’outil installé se lance', await seLance(contexteOutils, demandeOutil.voie, outil))
  let refus = ''
  await changements.installerOutil(contexteOutils, demandeOutil).catch((e) => (refus = e.message))
  noter('Outils', 'un outil déjà là est refusé', /déjà là/.test(refus), refus)
  noter('Outils', 'retrait complet', (await changements.defaire(contexteOutils, null, posee.id)) === 'fait' && (await declare(contexteOutils, demandeOutil.voie)) === null && !existsSync(join(prefixeOutils, `${outil}.cmd`)))

  // « winget » : interrogé en lecture seule, avec la vraie configuration de l'ordinateur
  const reel = { poste: await posteAJour(posteReel(homedir()), lancerReel), lancer: lancerReel }
  noter('Outils', 'le PATH relu dans le registre contient les dossiers de Windows', /system32/i.test(reel.poste.path))
  noter('Outils', 'winget répond « absent » pour un logiciel inexistant', (await declare(reel, { type: 'winget', paquet: 'Essai.Inexistant' })) === null)
  for (const f of getOutils().entrees.filter((e) => e.type === 'winget')) {
    const connu = await lancerReel(join(reel.poste.localAppData, 'Microsoft', 'WindowsApps', 'winget.exe'), ['show', '--id', f.paquet, '--exact', '--source', 'winget', '--disable-interactivity'], { timeoutMs: 120_000 })
    const version = await declare(reel, f)
    noter('Outils', `winget connaît « ${f.paquet} » et dit s’il est installé`, connu.code === 0, version === null ? 'non installé ici' : `installé ici, version ${version}`)
  }

  // Rien ne doit avoir touché la vraie configuration
  for (const f of [join(homedir(), '.claude.json'), join(homedir(), '.claude', 'settings.json')]) {
    const contenu = await readFile(f, 'utf8').catch(() => '')
    noter('Isolement', `${f.slice(homedir().length + 1)} réel intact`, !contenu.includes(`${MARQUE}-`))
  }
} finally {
  await rm(racine, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
}

const reussis = resultats.filter((r) => r.reussi).length
console.log(`\n${reussis} OUI sur ${resultats.length}`)
// Un NON signale un comportement différent de celui sur lequel l'application compte
process.exitCode = reussis === resultats.length ? 0 : 1
