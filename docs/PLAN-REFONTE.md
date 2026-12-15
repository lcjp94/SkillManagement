# Plan de refonte : SkillManagement, assistant de configuration pour Claude et Claude Code

Version : 14 décembre 2026. Statut : **accepté. R0 (vérifications) fait, voir [R0-VERIFICATIONS.md](R0-VERIFICATIONS.md).** Ses résultats priment sur les §§ 3 et 12.

## 1. La cible en une phrase

Une personne débutante décrit son objectif ; l'application propose **le strict nécessaire** (skills, plugins, serveurs MCP, outils en ligne de commande, consignes, garde-fous), l'installe au bon endroit (tous les projets ou un seul), montre ce que cela coûte et ce qui sert, puis **retire proprement** tout ce qu'elle a posé.

Trois promesses : **rien d'inutile**, **rien de caché**, **tout se défait**.

## 2. Ce que la demande change par rapport au dossier actuel

| Règle actuelle (`CLAUDE.md`) | Nouvelle règle proposée |
|---|---|
| § 1 : mesure d'usage hors périmètre, « impossible » | Possible pour Claude Code, à partir de ce qu'il enregistre sur le poste, avec accord. Toujours impossible pour la discussion dans Claude (application de chat) |
| § 13.5 : aucun compteur d'usage | Compteurs autorisés s'ils viennent d'une mesure réelle, avec leur source et leur date. Sinon « indisponible », jamais zéro |
| § 1 : on gère des skills | On gère des **éléments** : skill, plugin, serveur MCP, outil, consigne, garde-fou |
| § 10 : on écrit des fichiers | On écrit des fichiers, on modifie des réglages partagés et on lance des programmes d'installation |

Ces changements sont reportés dans `CLAUDE.md` (§ 1).

## 3. Ce qui a été vérifié, et ce que cela impose

Sources : documentation officielle (code.claude.com, consultée le 14 décembre 2026), aide de Claude Code 2.1.330 installé sur ce poste, et structure des journaux locaux (aucun contenu lu).

| Constat | Conséquence pour le produit |
|---|---|
| Les skills vivent dans `~/.claude/skills` (tous les projets) ou `.claude/skills` (un projet). **À nom égal, le skill personnel l'emporte sur celui du projet** | Détecter et signaler les doublons de nom |
| Le réglage `skillOverrides` masque un skill (`name-only`, `user-invocable-only`, `off`) sans le supprimer. Il ne vaut pas pour les skills de plugins | « Mettre en sommeil » avant « désinstaller » |
| Serveurs MCP : portée `local` (par défaut, ce projet, privé), `project` (`.mcp.json`, partagé, à approuver), `user` (tous les projets) | La question posée à la personne : « Pour vous seul ici, pour l'équipe, ou partout ? » |
| `claude mcp add / add-json / remove / logout` existent ; `add-json -` lit la configuration sur l'entrée standard | Passer par la commande officielle plutôt que de réécrire `~/.claude.json`. Aucun secret en argument |
| `claude plugin install / uninstall / enable / disable / list --json / details` ; `details` estime le coût permanent en contexte (sauf MCP et hooks) | Les plugins sont le moyen le plus propre d'installer et de retirer un ensemble |
| Les définitions d'outils MCP sont **chargées à la demande** par défaut | Ne pas annoncer un gain exagéré en désactivant un serveur ; le gain porte surtout sur les noms, consignes et résultats |
| Consigne officielle : `CLAUDE.md` sous 200 lignes ; `.claude/rules` peut se limiter à certains fichiers | Jauge de taille, proposition de découpage |
| La barre d'état reçoit coût estimé, remplissage du contexte et quotas 5 h et 7 jours (abonnés Pro, Max, Ultra) | Source officielle pour le « en direct » |
| Les journaux `~/.claude/projects/**/*.jsonl` contiennent les jetons par requête et les serveurs MCP utilisés. Leur format **n'est pas documenté** et ils sont purgés après 30 jours par défaut | Lecture tolérante, historique conservé par l'application (chiffres et noms seulement) |
| Dans ces journaux, une même requête figure sur plusieurs lignes | Dédoublonner par identifiant de requête, sinon les totaux sont à peu près doublés |
| L'export OpenTelemetry n'a pas de sortie fichier : il lui faut un collecteur réseau | Écarté (règle « aucun serveur local ») |
| Application Claude (chat) : un skill s'ajoute en envoyant un ZIP à la main ; aucun moyen documenté de l'installer ou de le retirer depuis un autre programme | L'assistant prépare le ZIP et guide. Il dit clairement que le retrait est manuel |
| Application Claude (chat) : les serveurs MCP sont dans `%APPDATA%\Claude\claude_desktop_config.json`, et l'application doit être redémarrée | Installation et retrait possibles, avec redémarrage annoncé |

## 4. Le parcours de l'assistant

1. **État des lieux** (lecture seule) : Claude Code est-il là, quelle version ? Qu'est-ce qui est déjà installé, où, et qu'est-ce qui sert ?
2. **Objectif** : « Que voulez-vous réussir ? », puis le dossier. L'application regarde sans rien modifier (type de projet, présence d'un dépôt Git, fichiers de consignes).
3. **Proposition** : une courte liste, chaque élément avec *pourquoi*, *coût*, *risque*, *portée* et *comment le retirer*. Une liste « écartés, et pourquoi ». Un plafond par niveau, comme aujourd'hui pour les skills.
4. **Aperçu puis installation**, élément par élément, chacun vérifié après coup (« le serveur répond », « l'outil se lance »).
5. **Première session** : une demande de départ prête à copier (objectif, « propose un plan avant d'agir », critère de réussite, « demande avant toute dépense »).
6. **Suivi** : le tableau de bord et au plus trois conseils, tirés de mesures réelles.
7. **Fin de projet** : « Tout retirer » avec un rapport : retiré, restauré, conservé, à faire à la main.

L'assistant est **guidé et sans IA** : questions à choix, moteur explicable (extension de `recommend.ts`), aucun jeton dépensé pour conseiller.

## 5. Ce que l'assistant installe et retire

| Élément | Portées | Installer | Retirer | Limite |
|---|---|---|---|---|
| Skill | partout, projet | écriture analysée (existant) | existant (empreintes, sauvegardes) | |
| Plugin | partout, projet, local | `claude plugin install` | `uninstall` | ses hooks et serveurs ne sont pas chiffrés par `details` |
| Serveur MCP | local, projet, partout | `claude mcp add-json` | `logout` puis `remove` | la clé d'un service se révoque chez le service |
| Outil en ligne de commande (`gh`…) | poste | `winget` ou `npm` | même voie | **jamais retiré s'il était déjà là** ; la connexion au compte reste faite par la personne |
| Consigne (`CLAUDE.md`, `.claude/rules`) | partout, projet, local | blocs balisés (existant) | retrait du bloc | |
| Garde-fou (règle de refus, ex. lire `.env`) | partout, projet, local | ajout dans les réglages | retrait de la seule règle ajoutée | règles de **refus** uniquement, jamais d'autorisation |
| Barre d'état (mesure en direct) | partout | ajout, **en conservant celle qui existe** | restauration de l'ancienne | terminal seulement : elle ne s'affiche pas dans l'application de bureau (constaté) |

**Registre d'installation** (évolution des manifestes actuels) : pour chaque élément, l'état d'avant, l'action, la vérification et l'action inverse. Trois règles : ce qui existait avant n'est pas « à nous » ; ce qui a été modifié à la main est conservé et signalé ; un fichier de réglages partagé avec d'autres outils n'est jamais remplacé, seules nos clés sont ajoutées ou retirées.

**Catalogue** : liste courte et vérifiée à la main (de l'ordre de 10 serveurs, 10 outils, des plugins de la place de marché officielle). Chaque fiche donne l'éditeur, la source officielle, la version épinglée, les prérequis et la date de vérification. Tout le reste passe par un « ajout avancé » avec avertissement.

## 6. Économie de jetons : les leviers, par ordre d'effet probable

1. Sessions courtes et `/clear` entre deux tâches : la relecture du contexte domine largement la consommation.
2. Modèle et effort adaptés à la tâche.
3. `CLAUDE.md` court ; consignes ciblées par type de fichier.
4. Skills peu utilisés mis en sommeil.
5. Plugins et serveurs inutilisés désactivés dans le projet.
6. Outil en ligne de commande plutôt que serveur MCP quand les deux existent.

Aucun pourcentage de gain ne sera promis : le tableau de bord montre l'avant et l'après.

## 7. Le tableau de bord

```
┌ Aujourd'hui · 7 jours · 30 jours ────────────── Projet : [Tous ▾] ┐
│ Jetons : nouveaux | relus | mis en cache | produits              │
│ Quota 5 h  ▓▓▓▓▓░░░░░ 48 %     Quota 7 jours ▓▓░░░░░░░░ 17 %    │
│ Coût estimé (tarif public, ce n'est pas votre facture)           │
├──────────────────────────────┬───────────────────────────────────┤
│ Par projet et par modèle     │ Ce qui sert / ce qui dort         │
│ Sessions : nombre, longueur  │ skills, plugins, serveurs         │
├──────────────────────────────┴───────────────────────────────────┤
│ 3 conseils, chacun avec un bouton et la mesure qui le justifie   │
└──────────────────────────────────────────────────────────────────┘
```

- Accord demandé avant la première lecture. Aucun texte de conversation n'est conservé ni affiché.
- Quotas et coût : affichés seulement si Claude Code les fournit.
- La discussion dans Claude (chat) n'est pas mesurée : c'est écrit sur l'écran.
- La commande `/usage` de Claude Code reste la référence ; le tableau de bord ne prétend pas être la facture.

## 8. Sécurité

- Un serveur MCP, un plugin ou un outil exécute du code : **l'analyse des skills ne les certifie pas**. Protection : catalogue vérifié, éditeur affiché, version épinglée, accord explicite.
- Connexion par compte (OAuth) préférée aux clés. Une clé nécessaire est référencée par `${VARIABLE}` ; l'application dit où elle est stockée et que ce stockage n'est pas chiffré.
- Aucune élévation administrateur lancée en silence.
- Jamais d'assouplissement des permissions de Claude Code.
- Un « tout retirer » est testé sur chaque type d'élément avant d'être proposé.

## 9. Réutilisation et architecture

Conservé : périmètre sûr, écriture atomique, verrou, manifestes, analyse, lecture de `SKILL.md`, moteur de conseil, projets, interface, contrat IPC, tests.

Ajouté : `core/elements/` (un module par type, même forme : détecter, préparer, installer, vérifier, retirer), `services/inventaire`, `services/mesure`, écrans « État des lieux », « Assistant », « Tableau de bord ».

À évaluer avant d'écrire :
- `ccusage` 20.1.3 (MIT) calcule déjà jetons et coûts depuis les journaux. C'est désormais un **programme compilé par plateforme** : à comparer à une petite lecture maison. Vérifier qu'il fonctionne hors ligne. **Tranché** : la lecture maison est gardée ; `ccusage`, lancé hors ligne, donne les mêmes totaux.
- `jsonc-parser` 3.3.1 (MIT) pour modifier une seule clé d'un fichier de réglages sans toucher au reste.

## 10. Jalons

Durées en jours de travail : estimations, à recaler après R2.

| Jalon | Contenu | Critère de sortie | Jours |
|---|---|---|---|
| R0 · Vérifications | Les points du § 12 ; essais réels d'installation et de retrait dans un dossier de configuration jetable | Tableau « élément → installer, vérifier, retirer » prouvé | 3 à 5 |
| R1 · État des lieux (**fait**, voir `ETAT-DES-LIEUX.md`) | Inventaire en lecture seule | Correspond à `claude mcp list` et `claude plugin list` | 4 à 6 |
| R2 · Tableau de bord (**fait**, voir `TABLEAU-DE-BORD.md`) | Lecture des journaux, historique, écran | Totaux recoupés avec `ccusage` et `/usage` | 6 à 9 |
| R3 · Socle d'installation (**fait**, sauf garde-fous, voir `CHANGEMENTS.md`) | Registre, retour arrière, skills partout/projet, sommeil, plugins | Aller-retour : état initial retrouvé | 7 à 10 |
| R4 · Serveurs MCP (**fait**, voir `CONNEXIONS.md`) | Trois portées, connexion, retrait complet | Idem, avec vérification « le serveur répond » | 6 à 9 |
| R5 · Outils et prérequis (**fait**, voir `OUTILS.md`) | `winget`, `npm`, détection du déjà présent | Rien de préexistant n'est retiré | 5 à 7 |
| R6 · Assistant (**fait**, voir `ASSISTANT-GUIDE.md` ; durée non chronométrée) | Objectif, proposition, première session, conseils | « Métier + SEO + réseaux » en moins de 10 minutes | 8 à 12 |
| R7 · Application Claude (chat) (**fait**, voir `APPLICATION-CLAUDE.md` ; jamais essayé dans l'application réelle) | Serveurs locaux, ZIP de skills guidé | Retrait manuel clairement listé | 3 à 5 |
| R8 · Essais (**préparés**, voir `ESSAIS-R8.md` ; aucun essai réalisé) | 5 personnes débutantes | 5 sur 5 sans aide | 3 à 5 |

Total : **45 à 68 jours**. R1 et R2 ne modifient rien sur le poste et sont utiles dès leur livraison.

## 11. Ce que j'ai tiré de votre fichier

Retenu : plan validé avant de coder, moyen de vérification donné à Claude, demande avant toute dépense, `CLAUDE.md` court, outil en ligne de commande avant MCP, choix de la portée, retrait propre (déconnexion, révocation des clés), secrets par variable.

Corrigé ou nuancé :
- Les outils des serveurs MCP ne sont plus tous chargés d'office : ils le sont à la demande par défaut.
- Le script de protection proposé demande `bash`, `jq` et `chmod`, non garantis sous Windows. Des règles de refus, sans script, suffisent au besoin décrit.
- Les tarifs cités (Claude, Runway, Netlify) n'ont pas été vérifiés : l'application n'affichera aucun tarif recopié.

## 12. Non vérifié (à lever en R0)

- Emplacement réel de la configuration de l'application Claude quand elle est installée par le Microsoft Store.
- Exécution de la barre d'état dans l'application de bureau (onglet Code).
- Besoin de `cmd /c` pour lancer un serveur `npx` sous Windows : la page consultée n'en dit rien.
- Poste sans la commande `claude` (application de bureau seule).
- Budget exact du contexte réservé à la liste des skills (lu dans un résumé, pas dans le texte).
- Partage des serveurs de `claude_desktop_config.json` avec l'onglet Code (lu dans un résumé).
- Aucune installation de serveur, plugin ou outil n'a été essayée.
