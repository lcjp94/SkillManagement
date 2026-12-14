# R3 : changer, et pouvoir défaire

Date : 14 décembre 2026. Premières actions de l'application sur la configuration de Claude Code. Chacune est demandée par la personne, notée, et défaisable.

## Ce que l'application sait faire

| Action | Où | Ce qui est écrit |
|---|---|---|
| Mettre un skill en sommeil, le réveiller | État des lieux | `skillOverrides` : `user-invocable-only` (retiré de la liste du modèle, toujours lançable à la main) |
| Désactiver, réactiver une extension | État des lieux | `enabledPlugins` |
| Ajouter une extension, la retirer | État des lieux | `claude plugin install` / `uninstall --keep-data`, jamais de réglage écrit à la main |
| Installer les skills d'un projet pour tous les projets | Fiche projet, Déploiements | `~/.claude/skills`, avec le même manifeste que dans un dossier |

« Où ? » : tous les projets (`~/.claude/settings.json`), ce dossier pour vous seul (`.claude/settings.local.json`) ou, pour une extension, partagé avec l'équipe (`.claude/settings.json`).

## Règles

- **Journal** (`changements.json`) : écrit **avant** de toucher au disque. Il garde la valeur d'avant et la valeur posée, jamais le contenu des fichiers (les réglages peuvent contenir des clés).
- **Défaire** ne rend l'ancienne valeur que si la valeur en place est encore celle que l'application a posée. Sinon rien n'est touché, et c'est dit.
- Une liste, un fichier ou un dossier créés par l'application sont retirés ; ceux qui existaient restent.
- La présentation du fichier est conservée : retraits, fins de ligne, marque d'encodage, ordre des rubriques. Claude Code réordonne les rubriques à l'installation d'une extension ; le retour arrière rétablit l'ordre.
- Des changements superposés sur le même élément se défont du plus récent au plus ancien.
- Un réglage illisible n'est jamais réécrit.
- Mettre en sommeil ne modifie jamais le fichier partagé avec l'équipe : le réglage va dans « ce dossier, pour vous seul ».
- Un skill se désigne par **le nom de son dossier** (constaté avec Claude Code), pas par le nom déclaré dedans.

## Extensions : ce qui est proposé

Seulement la place de marché d'Anthropic (`claude-plugins-official`), sans les extensions dont l'installation exige d'exécuter une commande. Les 20 plus installées pour la recherche en cours. L'installation demande une case « Je fais confiance à l'éditeur » : une extension exécute du code avec les droits de la personne, peut se mettre à jour seule, et **l'application n'analyse pas son contenu**.

## Vérifié

- `npm run essai:claude` (Claude Code 2.1.330, configuration jetable, 50 sur 50) : un skill en sommeil disparaît de la demande envoyée au modèle (interceptée par un faux serveur local, clé factice) ; installation et retrait réels d'une extension locale ; fichiers de réglages revenus **octet pour octet**.
- Parcours de l'application compilée sur un faux dossier personnel : sommeil, réveil, « Tout défaire », installation puis désinstallation pour tous les projets.
- Sur le poste de développement, en lecture seule : 312 extensions proposées.

## Limites

- Pris en compte **à la prochaine session** de Claude Code.
- Claude Code garde les fichiers téléchargés et les données d'une extension retirée.
- L'installation réelle d'une extension depuis la place de marché d'Anthropic n'a pas été essayée.
- Un skill apporté par une extension ne se met pas en sommeil seul : désactiver l'extension.
- `.claude/settings.local.json` est propre à la personne : à ne pas envoyer dans un dépôt partagé. L'application ne modifie pas `.gitignore`.
- Un skill installé « pour tous vos projets » par deux projets est le même fichier : le désinstaller depuis l'un le retire pour les deux. Retiré d'un projet après installation, il reste installé ; le remettre dans le projet pour le désinstaller.
- Les garde-fous (règles de refus) ne sont pas encore proposés.
