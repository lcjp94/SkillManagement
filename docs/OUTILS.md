# R5 : les outils de l'ordinateur

Date : 14 décembre 2026. Dans « État des lieux » : ajouter un outil, et retirer ceux que l'application a installés.

## Comment

| Action | Voie `winget` (source de Microsoft) | Voie `npm` | Voie `uv` (programmes Python) |
|---|---|---|---|
| Présence | la commande existe **ou** `winget list --id` le connaît | la commande existe **ou** `npm ls --global` le connaît | la commande existe **ou** `uv tool list` le connaît (le dossier de uv n'est pas forcément dans le `PATH`) |
| Installer | `winget install --id … --exact --source winget` | `npm install --global paquet@version` | `uv tool install [--python 3.13] paquet==version` |
| Vérifier | version relue, puis `outil --version` | version relue, puis le programme lancé par Node | version relue, puis le programme lancé là où uv le pose |
| Retirer | `winget uninstall --id …` | `npm uninstall --global` | `uv tool uninstall paquet` |

Chaque fiche peut dire comment vérifier que l'outil se lance (`essai`) : `version` (par défaut), `aide` (MCP Scanner n'a pas d'option de version) ou `aucun` (Promptfoo crée un dossier `.promptfoo` chez la personne dès qu'on le lance : l'application ne le lance pas et le dit, au lieu de dire « ne se lance pas »).

## La liste

`src/shared/data/outils.json` : Git, GitHub (`gh`), Node.js, Python 3.14, uv, jq, ripgrep, Pandoc (par `winget`) ; Netlify, Vercel et Promptfoo (par `npm`, à la version exacte) ; SkillSpector, garak, MCP Scanner et Semgrep (par `uv`, E4 des équipes). Les identifiants ont été confrontés à la source de Microsoft et à npm le 14 décembre 2026.

Les outils `winget` ne sont pas épinglés à une version : figer Git ou Node.js ferait installer des versions sans leurs correctifs de sécurité.

À revoir avant chaque version : versions de Netlify et Vercel, identifiant de Python.

## Rien de préexistant n'est retiré

- Un outil déjà là, par l'un des deux contrôles, n'est ni installé ni noté : il n'aura jamais de bouton « Retirer ».
- Si la présence ne peut pas être vérifiée, rien n'est installé ni retiré.
- N'est retiré que ce qui a la version installée par l'application et le même programme sur le disque. Mis à jour ou réinstallé depuis : laissé, avec la façon de le retirer depuis Windows.
- Installation interrompue (application fermée au milieu) : l'outil n'est jamais retiré.
- Node.js posé par l'application ne se retire qu'après les outils posés avec lui.
- Le retrait demande une confirmation.

Le `PATH` est relu dans le registre à chaque relevé : un outil installé pendant que l'application est ouverte est vu. La lecture passe par PowerShell (`src/main/fs/path-windows.ts`) : `reg.exe` abîme les accents (constaté).

## Vérifié

- `npm run essai:claude` (77 sur 77) : installation, lancement, refus d'un déjà présent et retrait avec le vrai `npm`, dans un préfixe jetable et sans réseau ; `winget` interrogé **en lecture seule** pour chaque fiche.
- Parcours de l'application compilée avec un faux `winget` : accord, installation, confirmation, retrait, accessibilité.
- Avec le vrai `winget`, le 14 décembre 2026, avec l'accord de la personne (`npm run essai:winget -- --installer`) : `jq` 1.8.2 installé, lancé, retiré ; aucun logiciel d'avant disparu ni changé, aucun resté en plus.

## La trace dans le `PATH`

À l'installation de `jq` (programme « portable »), `winget` 1.30 a ajouté le dossier du programme au `PATH` personnel, et l'y a laissé au retrait (constaté le 14 décembre 2026 ; non vérifié pour les autres outils).

L'application note donc les dossiers ajoutés au `PATH` personnel pendant son installation, et les retire avec l'outil, à deux conditions : l'entrée figure parmi ces ajouts, et le dossier n'existe plus. Au moindre doute (PATH illisible, variable inconnue, accès refusé), l'entrée reste. Les autres entrées, leur ordre et le type de la valeur ne changent pas. Le `PATH` de l'ordinateur entier n'est jamais modifié.

Éprouvé avec les vrais scripts sur une clé de registre jetable (`tests/outils.test.ts`), puis sur le `PATH` réel pour enlever la trace de l'essai, avec l'accord de la personne. L'enchaînement complet installation puis retrait avec le vrai `winget` n'a pas été rejoué depuis.

## Voie `uv` (20 décembre 2026)

- **Épinglé** : le programme, à sa version exacte. Ses dépendances (de 50 à plus de 100 paquets pour garak) sont **résolues à l'installation** par uv : elles ne sont pas figées par l'application.
- **Python** : SkillSpector et MCP Scanner demandent Python 3.12 ou 3.13 ; la fiche demande `--python 3.13` et uv **télécharge sa propre copie de Python** s'il n'en a pas une (rangée dans le dossier de uv, retirée avec `uv python uninstall` par la personne : l'application ne retire que le programme).
- **`PATH`** : uv ne le modifie pas. Si son dossier de programmes n'y est pas, l'écran dit de taper `uv tool update-shell` ; l'application ne le fait pas à la place de la personne.
- **uv absent** : l'outil est proposé avec « Il demande uv » et l'installation est refusée sans rien lancer.
- **Déjà présent, jamais retiré** : `uv tool list` est lu avant d'installer ; un programme déjà posé par uv, même hors du `PATH`, est reconnu et jamais retiré.
- **Agent Scan** (Snyk) n'est pas dans la liste : sa place reste « à décider ».

## Non vérifié

- Par `winget`, seul `jq` a été installé ; aucune autre fiche.
- Un installateur qui demande une autorisation de Windows (Git, `gh`, Node.js, Pandoc).
- Netlify et Vercel n'ont jamais été téléchargés ni lancés.
- **Essai réel de la voie `uv` et de Promptfoo** (20 décembre 2026, avec l'accord de la personne, dans des dossiers jetables : `UV_TOOL_DIR`, `UV_TOOL_BIN_DIR`, `UV_PYTHON_INSTALL_DIR`, `UV_CACHE_DIR` et préfixe npm dans un dossier temporaire, `PATH` réduit à uv et Node.js pour ne pas voir les outils du poste) : MCP Scanner 4.8.9 (24 s, Python 3.13 téléchargé), Semgrep 1.190.0 (17 s), SkillSpector 2.14.0 (5 s), garak 0.18.0 (16 s) et Promptfoo 0.128.0 (29 s) installés, comptés « déjà là », retirés (journal `défaits: 1`), puis plus détectés. Semgrep, SkillSpector et garak se lancent (`--version`) ; MCP Scanner se lance avec `--help`.
- **Pas essayé** : le travail réel de ces outils (une analyse, un test de modèle), qui demande souvent une clé ou un compte ; Semgrep, SkillSpector et garak lancés sur un vrai projet ; un uv absent du poste ; la mise à jour d'un de ces programmes ; Windows sans accès au réseau.
- Lors du premier essai, le poste de la personne avait déjà Semgrep et SkillSpector : l'application a refusé de les « installer » (« déjà là ») et n'y a pas touché.
- Un essai a laissé un dossier `.promptfoo` dans le dossier personnel (Promptfoo l'écrit dès qu'on le lance, sans option pour l'éviter) ; il a été supprimé, ce qui n'est possible que parce que l'essai l'avait créé : c'est la raison de `essai: aucun`.

## Limites

- Les composants qu'un installateur ajoute de son côté (par exemple les bibliothèques Visual C++) restent après le retrait.
- Les réglages d'un outil et la liaison avec un compte restent aussi ; la liaison se fait et se défait par la personne.
- Retirer Node.js n'enlève pas les paquets que vous avez installés vous-même avec lui.
