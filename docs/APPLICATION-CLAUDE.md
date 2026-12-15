# L'application Claude (discussion) — jalon R7

Deux gestes seulement, parce que ce sont les deux que l'application Claude permet depuis l'extérieur. Écran : « État des lieux », rubriques « Application Claude (discussion) » et « Skills pour la discussion (fichiers ZIP) ».

Sources consultées le 15 décembre 2026 : les pages d'aide « Use skills in Claude » et « How to create custom skills » (support.claude.com), « Connect to local MCP servers » (modelcontextprotocol.io) et « Getting Started with Local MCP Servers on Claude Desktop » (support.claude.com).

## 1. Une connexion locale

L'application Claude lit ses connexions locales dans `claude_desktop_config.json`, rubrique `mcpServers`, et ne les relit qu'à son démarrage. L'application SkillManagement y ajoute, pour un programme de la liste vérifiée, l'entrée de la documentation : `{ "command": "npx", "args": ["-y", "<paquet>@<version exacte>"] }`.

- **Emplacement.** Celui de l'aide est `%APPDATA%\Claude`. Sur ce poste (paquet Windows), c'est `%LOCALAPPDATA%\Claude-Data\<paquet>\` ; les deux sont cherchés, dans cet ordre.
- **Application fermée.** Elle réécrit son fichier ; ajouter ou retirer pendant qu'elle tourne risquerait de perdre l'un ou l'autre. L'application SkillManagement repère le programme de l'application (`...\app\Claude.exe`, à ne pas confondre avec le `claude.exe` de Claude Code) et refuse en disant comment la quitter. Si la détection est impossible, elle n'empêche rien.
- **Node.js.** Le programme se lance avec le Node.js de l'ordinateur : l'ajout est refusé s'il manque ou s'il est trop ancien (`nodeMinimum` de la fiche), avec un renvoi vers « Outils de l'ordinateur ».
- **Retrait.** Comme les autres changements : noté avant, défait seulement si l'entrée est encore exactement celle que nous avons écrite (empreinte) ; le reste du fichier, y compris ce que l'application y a écrit depuis, est conservé ; un fichier créé par nous et redevenu vide disparaît.
- **Une seule connexion proposée** aujourd'hui (Playwright) : c'est la seule de la liste vérifiée qui s'exécute sur l'ordinateur. Les services en ligne ne passent pas par ce fichier ; ils s'ajoutent dans les réglages de l'application Claude (« Connecteurs »), ce que l'écran dit.

## 2. Des skills en fichiers ZIP

L'application Claude reçoit un skill par un fichier ZIP que la personne envoie elle-même. Aucun moyen documenté de l'installer ou de le retirer depuis un autre programme.

- **Format.** Un ZIP par skill : le dossier du skill à la racine, son `SKILL.md` dedans. Le nom fait 64 caractères au plus, la description 200 au plus ; un skill qui dépasse est refusé avec la raison (aucun des 102 skills intégrés ne dépasse).
- **Écriture.** Le ZIP est écrit à la main (`core/archive-zip.ts`) : aucune bibliothèque de l'application n'en produit, et en ajouter une demandait un accord. Date fixe, donc mêmes octets d'une préparation à l'autre. Relu par `tar` de Windows, Python et .NET (essai du 15 décembre 2026), et par le test.
- **Analyse.** Chaque skill est analysé au moment d'écrire ; un danger est refusé, un avertissement demande l'accord. L'analyse approfondie facultative n'est **pas** branchée sur ce chemin.
- **Dossier.** Choisi par la personne, vérifié comme les autres (aucun dossier système, aucun lien). Un fichier du même nom, différent, n'est jamais remplacé.
- **Journal.** Chaque fichier écrit est noté ; « Supprimer le fichier » le retire s'il est encore tel que nous l'avons écrit.

### Retrait manuel

SkillManagement ne peut ni voir ce que la personne a envoyé, ni le retirer. L'écran le dit, donne le chemin de l'aide (interrupteur du skill, puis « … » > Supprimer) et liste les fichiers préparés, à retirer ainsi s'ils ont été envoyés.

## Vérifié, et non vérifié

Vérifié par les tests (`tests/application-claude.test.ts`, `e2e/application-claude.spec.ts`) sur un faux dossier personnel : ajout, retrait aux octets près, application ouverte, Node manquant, fichier modifié ou illisible, ZIP, analyse, refus d'écraser.

**Non vérifié**
- Aucune écriture dans le vrai `claude_desktop_config.json`, aucun redémarrage de l'application réelle : que `npx` seul (sans `cmd /c`) soit lancé correctement par l'application Claude sous Windows n'est pas essayé. L'aide ne parle pas de `cmd /c` ; si l'essai réel échoue, c'est la première chose à changer.
- Aucun ZIP envoyé à l'application réelle. L'aide montre `skill.md` en minuscules ; nous écrivons `SKILL.md`, comme le format des skills de Claude Code. Si l'envoi réel le refuse, changer le nom dans `archivesDesSkills`.
- Les libellés des menus de l'application Claude (« Personnaliser », « Plugins »…) viennent de l'aide et varient selon la version et la langue.
- La détection de l'application ouverte suppose un chemin en `\app\Claude.exe` (paquet Windows, constaté sur ce poste) ; une autre installation n'est pas essayée.
