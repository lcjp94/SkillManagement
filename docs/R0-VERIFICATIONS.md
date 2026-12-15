# R0 : vérifications avant la refonte

Date : 14 décembre 2026. Poste : Windows 11, Claude Code **2.1.330** (commande installée) et **2.1.345** (embarquée dans l'application Claude).

Reproduire : `npm run essai:claude -- [chemin\vers\claude.exe]`. Tout se passe dans un dossier temporaire (`CLAUDE_CONFIG_DIR`, profil et `AppData` remplacés), avec un serveur, un plugin et un paquet fabriqués sur place. Rien n'est téléchargé, aucun compte n'est connecté, aucun jeton n'est dépensé. Résultat à cette date : **40 sur 40** avec les deux versions (R0 et [état des lieux](ETAT-DES-LIEUX.md)), puis **50 sur 50** avec la 2.1.330 après l'ajout des [changements](CHANGEMENTS.md), **63 sur 63** avec les [connexions](CONNEXIONS.md), et **77 sur 77** avec les [outils](OUTILS.md). Un « NON » signale un changement de comportement de Claude Code : à relancer après chaque mise à jour.

## Élément par élément

| Élément | Installer | Vérifier | Retirer | Éprouvé |
|---|---|---|---|---|
| Serveur MCP (partout, ce projet, équipe) | `claude mcp add` ou `add-json -` | `claude mcp list` | `claude mcp remove --scope` | oui |
| Mise en sommeil d'un serveur dans un projet | liste `disabledMcpServers` de `.claude.json` (aucune commande) | `mcp list` annonce « Disabled for this project » | retirer l'entrée | oui |
| Plugin | `plugin marketplace add` puis `plugin install` | `plugin list --json`, `plugin details` | `plugin uninstall` puis `marketplace remove` | oui, place de marché locale |
| Skill | écriture du fichier | liste chargée au démarrage | suppression du fichier | oui |
| Mise en sommeil d'un skill | `skillOverrides`, clé = **nom du dossier** du skill | absent de la demande envoyée au modèle | rétablir la valeur d'avant | oui |
| Outil par `npm` | `npm install -g` | la commande existe | `npm uninstall -g` | oui, dans un préfixe jetable |
| Outil par `winget` | `winget install --id` | `winget list --id` (code 0x8A150014 si absent) | `winget uninstall --id` | oui, avec `jq` ; l'entrée que `winget` laisse dans le `PATH` est retirée par l'application |
| Garde-fou (règle de refus) | | | | **non** (demande une session connectée, R3) |
| Barre d'état | | | | **non** (R2) ; terminal seulement, voir plus bas |
| Serveur pour l'application Claude (chat) | édition de la configuration | | | emplacement trouvé ; écriture et retrait essayés sur un faux dossier personnel seulement (R7), **jamais sur l'application réelle** |

## Ce que les essais imposent au code

1. **Trouver Claude Code** : la commande du `PATH`, sinon celle embarquée dans l'application (dossier versionné, non documenté). Les deux peuvent coexister avec des versions différentes : noter laquelle a servi.
2. **« Not checked (folder not trusted) »** : la 2.1.345 ne démarre pas les serveurs « partout » ni les annonce connectés dans un dossier non approuvé. Ce n'est ni une panne ni un succès : afficher « non vérifié » et dire comment approuver le dossier. L'application n'approuve jamais à la place de la personne.
3. **`claude mcp list` démarre les serveurs.** L'état des lieux lit les fichiers ; « vérifier que les serveurs répondent » est une action demandée par la personne.
4. **`claude -p … --output-format stream-json`** donne la liste de ce qui est chargé (skills, plugins). Réservé aux essais : sur le vrai poste, ce serait une vraie session.
5. **Le retrait laisse des traces vides** : `{"mcpServers":{}}` dans `.mcp.json`, `{"enabledPlugins":{}}` dans les réglages du projet, `enabledPlugins` et `extraKnownMarketplaces` vides dans les réglages personnels. Les nettoyer seulement si elles n'existaient pas avant.
6. **Le cache d'un plugin retiré reste**, marqué `.orphaned_at`. Le rapport de retrait dit « conservé par Claude Code ».
7. **`npx` fonctionne sans `cmd /c`** sur ce poste (essai avec un paquet local, sans réseau).
8. **La mise en sommeil d'un serveur écrit dans `.claude.json`**, que Claude Code réécrit lui-même : ne le faire qu'application et sessions fermées, ou relire après écriture.

## Application Claude (chat) sur ce poste

- Installée en paquet MSIX. Ses données ne sont **pas** dans `%APPDATA%\Claude` (chemin de la documentation) mais dans `%LOCALAPPDATA%\Claude-Data\<NomDeFamilleDuPaquet>\`. Un fichier `.user-data-left.*` dans `%APPDATA%\Claude` signale le déplacement. Vérifié aussi depuis un terminal hors de l'application.
- Ordre de recherche à coder : `Claude-Data`, puis `%APPDATA%\Claude`.
- `plan-usage-history.json` contient un historique des quotas (39 relevés sur 29,5 jours ; champs `t`, `org`, `u.fh`, `u.sd`, `u.xu`). Format **non documenté** ; lire `fh` comme « 5 heures » et `sd` comme « 7 jours » est une **hypothèse** à confirmer en R2.

## Barre d’état

Elle **ne s’affiche pas** dans l’onglet Code de l’application de bureau (constaté par le porteur du projet, 14 décembre 2026), qui a son propre panneau « Environnement / Contexte ». La mesure en direct par la barre d’état ne vaut donc que pour le terminal ; pour l’application, R2 doit partir des journaux.

## Toujours non vérifié

- Budget de contexte de la liste des skills (1 % de la fenêtre, 1 536 caractères par description) : lu dans un résumé, non mesuré.
- Partage des serveurs de `claude_desktop_config.json` avec l'onglet Code : lu dans un résumé, non essayé.
- Place de marché hébergée en ligne, serveur distant avec connexion par compte, paquet `npx` téléchargé.
- Priorité du skill personnel sur celui du projet à nom égal : documentée, non essayée.
