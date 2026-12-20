# Plan : les « équipes » thématiques (sécurité)

Date : 20 décembre 2026. Plan seulement, rien n'est codé. Demande : cinq équipes (Attack, Recon, Reverse, Code, Guard) regroupant 30 éléments nommés, avec installation et retrait des serveurs MCP.

> **État au 20 décembre 2026 : E0 à E6 et E2 bis faits.** Résultats de E0 dans [EQUIPES-VERIFICATIONS.md](EQUIPES-VERIFICATIONS.md) ; catalogue dans `src/shared/data/equipes.json` ; écran « Équipes » en lecture seule (entrée de menu, `#/equipes`). La règle d'exfiltration a été resserrée avant E1 (voir `ANALYSE.md`). Ce qui change dans ce plan : les **sous-agents ne sont plus nécessaires** (Pentest AI Agents est une extension, étape E7 supprimée) ; **6 des 30 éléments passent par `claude plugin`** ; l'analyse actuelle refuserait 12 à 44 % de ces collections (§ 4.1 devient une décision à prendre, avec la règle d'exfiltration à corriger d'abord) ; une extension pose ses scripts **sans analyse** (§ 4.2 de EQUIPES-VERIFICATIONS.md) ; deux noms de paquets PyPI appartiennent à d'autres projets, donc **chaque paquet doit être vérifié contre son dépôt**. Les tableaux des § 1 et 2 ci-dessous sont ceux d'avant E0 : le compte rendu fait foi.

## 1. Ce qui a été constaté

**Ces 30 éléments ne sont pas des skills.** Ils se répartissent en cinq natures, qui s'installent chacune autrement :

| Nature | Exemples | Ce que l'application sait faire aujourd'hui |
|---|---|---|
| Skills / collections de skills | Claude-Red, Claude-OSINT, Cybersecurity Skills, Trail of Bits | Oui : import GitHub tracé, analysé, mis à jour (S1 à S3) |
| Sous-agents Claude Code | Pentest AI Agents | **Non** : aucun support de `.claude/agents` |
| Serveurs MCP | Metasploit, CVE, Shodan, VirusTotal, WireMCP, radare2 | Partiellement : seulement une adresse `https` ou un paquet `npm` à version exacte, **jamais avec clé** |
| Extensions dans un logiciel tiers | IDA, JADX, Binary Ninja, Ghidra, Burp | **Non**, et pas souhaitable : logiciels souvent payants, installation propre à chacun |
| Outils en ligne de commande | garak, Promptfoo, Agent Scan, MCP Scanner, SkillSpector | Voies `winget` et `npm` seulement ; **pas de voie Python** (`uv`) |
| Liste à lire | Awesome MCP Security | Rien à installer : un lien |

Aucun des serveurs de la liste n'est un paquet `npm` déjà épinglé comme ceux de `connexions.json` ; la plupart sont en Python.

## 2. Les 30 éléments : candidat trouvé et point d'attention

Relevé sur GitHub le 20 décembre 2026 (dépôt, licence, dernier envoi). **Ce sont des candidats, pas des fiches vérifiées** : la phase E0 les confronte à leur documentation et les essaie.

### Attack Team
| Élément | Candidat | Licence | Nature et attention |
|---|---|---|---|
| HexStrike AI | `0x4m4/hexstrike-ai` | MIT | Serveur MCP qui pilote 150 outils offensifs : ceux-ci doivent déjà exister (Kali). Guidé |
| Pentest AI Agents | `0xSteph/pentest-ai-agents` | MIT | **Sous-agents** : nature non gérée |
| Kali MCP Server | **ambigu** ; candidat `Wh0am123/MCP-Kali-Server` (dernier envoi mars 2026) | MIT | Pont vers une machine Kali : une adresse distante à saisir. Guidé |
| Claude-Red | `SnailSploit/Claude-Red` (ou `elementalsouls/Claude-BugHunter`, autre dépôt) | MIT | Skills offensifs : voir § 4 (analyse) |
| Burp AI Agent | `six2dez/burp-ai-agent` | MIT | Extension de Burp Suite. Guidé |
| Metasploit MCP | `GH05TCREW/MetasploitMCP` | Apache-2.0 | Demande Metasploit et son service RPC. Python. Guidé |

### Recon Team
| Élément | Candidat | Licence | Nature et attention |
|---|---|---|---|
| Claude-OSINT | `elementalsouls/Claude-OSINT` | MIT | 8 skills |
| MCP for Security | `cyproxio/mcp-for-security` | MIT | **Dépôt archivé** (mars 2026) |
| Shodan MCP | **ambigu** : `Cyreslab-AI/shodan-mcp-server`, `Vorota-ai/shodan-mcp`, `ADEOSec/mcp-shodan` | MIT / Apache | Clé Shodan obligatoire |
| CVE MCP Server | `mukul975/cve-mcp-server` | Apache-2.0 | Python, 21 services interrogés, clés facultatives (à vérifier) |
| BloodHound MCP | **ambigu** : `MorDavid/BloodHound-MCP-AI` (**sans licence**), `mwnickerson/bloodhound_mcp` (GPL-3.0) | | Demande BloodHound CE et sa base. Guidé |
| VirusTotal MCP | `w0h1v/mcp-virustotal` (ancien `BurtTheCoder/…`) | MIT | **Le dépôt a changé de propriétaire** : vérifier l'éditeur du paquet `npm` avant tout. Clé obligatoire |

### Reverse Team
| Élément | Candidat | Licence | Nature et attention |
|---|---|---|---|
| IDA Pro MCP | `mrexodia/ida-pro-mcp` | MIT | Demande IDA Pro (payant). Guidé |
| JADX AI MCP | `zinja-coder/jadx-ai-mcp` | Apache-2.0 | Extension de JADX (Java). Guidé |
| Binary Ninja MCP | `fosdickio/binary_ninja_mcp` | **GPL-3.0** | Extension de Binary Ninja (payant). Guidé |
| GhidraMCP | `LaurieWired/GhidraMCP` | Apache-2.0 | Extension Ghidra + pont Python. Guidé |
| WireMCP | `0xKoda/WireMCP` | MIT | Demande Wireshark ; la capture en direct demande des droits d'administrateur (l'application ne les lance jamais). Dernier envoi : juillet 2025 |
| radare2MCP | `radareorg/radare2-mcp` | MIT | Programme en C, demande radare2 |

### Code Team
| Élément | Candidat | Licence | Nature et attention |
|---|---|---|---|
| Cybersecurity Skills | `mukul975/Anthropic-Cybersecurity-Skills` | Apache-2.0 | **817 skills**, 29 domaines. Le nom du dépôt contient « Anthropic » mais ce n'est pas un produit d'Anthropic : afficher l'éditeur réel |
| Security Review | `anthropics/claude-code-security-review` (MIT) est une action GitHub ; Claude Code a déjà une commande de revue de sécurité | | **À préciser** : rien à installer, ou l'action pour l'intégration continue |
| Bug Bounty Prompts | **introuvable** (seulement de petits dépôts sans suite) | | Lien nécessaire |
| Trail of Bits Skills | `trailofbits/skills` | **CC-BY-SA-4.0** | Probablement une extension (place de marché). Partage dans les mêmes conditions : ne jamais embarquer son contenu dans l'installeur |
| Pentest Agent | **ambigu**, plusieurs petits dépôts | | Lien nécessaire |
| Semgrep MCP | `semgrep/mcp` | MIT | **Dépôt archivé** (octobre 2025) ; probablement intégré depuis à la commande `semgrep` : à vérifier |

### Guard Team
| Élément | Candidat | Licence | Nature et attention |
|---|---|---|---|
| SkillSpector | `NVIDIA/SkillSpector` | Apache-2.0 | Déjà reconnu par l'application (analyse approfondie facultative) : il manque l'installation |
| garak | `NVIDIA/garak` | Apache-2.0 | Outil Python. Teste des modèles de langage, avec leurs clés |
| MCP Scanner | `cisco-ai-defense/mcp-scanner` | Apache-2.0 | Outil Python ; certains moteurs demandent un compte (à vérifier) |
| Promptfoo | `promptfoo/promptfoo` | MIT | `npm` : la voie existe déjà |
| Agent Scan | `snyk/agent-scan` | Apache-2.0 | Outil Python. **À vérifier : envoie-t-il des données à un service ?** (l'application ne se connecte à internet que sur demande) |
| Awesome MCP Security | `Puliczek/awesome-mcp-security` | **aucune** | Une liste : un lien « À lire », jamais une copie |

## 3. Modèle : une équipe est un lot d'éléments déjà gérés

Pas de nouveau moteur d'installation : une équipe **orchestre** ce qui existe.

- **Catalogue** `src/shared/data/equipes.json` (même forme que `connexions.json` et `outils.json`), validé par zod. Une équipe : nom, mission, avertissement, membres. Un membre : nature, dépôt, licence, éditeur, **version exacte ou commit épinglé**, date de vérification, prérequis, clés demandées, niveau de risque.
- **Skills** : l'import GitHub existant, au commit épinglé. Pour les grandes collections (817), choix **par domaine**, jamais « tout » : chaque skill coûte du contexte, ce qui contredit l'économie de jetons de l'application.
- **Serveurs MCP** : on étend `connexions` (voir § 5).
- **Outils** : on ajoute la voie `uv` (`uv tool install paquet==version`, retrait `uv tool uninstall`) à côté de `winget` et `npm`. `uv` est déjà dans la liste des outils.
- **Éléments guidés** (extensions de logiciels tiers, Kali, Metasploit, BloodHound) : l'application **détecte et explique, n'installe pas**. Fiche avec « présent / absent », lien officiel, étapes. Seul ce qui est posé par l'application est retiré, comme partout.
- **Listes** : un lien.
- **Journal** : chaque changement reçoit une étiquette `equipe`. « Retirer l'équipe » défait en ordre inverse (skills, puis connexions, puis outils), et **ne retire pas un élément encore demandé par une autre équipe**. Ce qui existait avant n'est jamais retiré (règle actuelle).
- **Portée** : par défaut **projet ou local, jamais « partout »**. Une équipe offensive chargée dans chaque session coûte des jetons et élargit ce qu'une injection de consigne peut atteindre.

## 4. Sécurité : les points à trancher

1. **L'analyse des skills va refuser des skills offensifs.** Les règles actuelles refusent sans possibilité de forcer ce qui touche à l'exécution distante, la destruction, l'exfiltration ou le contournement de garde-fous : c'est le vocabulaire normal de Claude-Red ou de Pentest AI Agents. Avant toute décision, **mesurer** (E0) combien de skills de chaque équipe sont refusés. Options ensuite : garder le refus (ces skills restent non installables), ou une confirmation renforcée propre aux équipes offensives, limitée aux motifs attendus (vocabulaire d'exploitation) et gardant le refus pour l'exfiltration, l'obfuscation et l'injection. **Je ne toucherai pas aux règles sans votre décision.**
2. **L'analyse ne certifie pas un serveur MCP ni un outil** (déjà écrit dans `PLAN-REFONTE.md`). Protections : version exacte, éditeur affiché, licence, date de dernier envoi, mention « dépôt archivé » ou « changé de propriétaire ».
3. **Avertissement d'usage** à la première activation d'une équipe Attack, Recon ou Reverse : à n'utiliser que sur des systèmes que vous possédez ou pour lesquels vous avez une autorisation écrite. Un accord à cocher, une fois.
4. **Clés** (Shodan, VirusTotal…) : jamais saisies ni stockées par l'application. Le serveur reçoit `${VARIABLE}`; l'application indique comment la définir sous Windows et **vérifie seulement qu'elle existe**, sans jamais la lire.
5. **Injection de consigne** : Shodan, VirusTotal, CVE et OSINT ramènent du texte venu de tiers dans la conversation. Proposer, sans jamais l'imposer, les garde-fous de refus existants (ex. lecture de `.env`). Les permissions de Claude Code ne sont jamais assouplies.
6. **Licences** : rien n'est embarqué dans l'installeur ; tout est lu sur GitHub à la demande de la personne (comme S1 à S3). C'est ce qui rend possible le GPL-3.0 et le CC-BY-SA-4.0.
7. **Administrateur** : WireMCP, Wireshark, Metasploit peuvent en demander. L'application ne l'obtient jamais d'elle-même.

## 5. Installer et retirer des serveurs MCP : ce qu'il faut ajouter

| Besoin | Aujourd'hui | À ajouter |
|---|---|---|
| Lancement par `npx` à version exacte | oui | rien |
| Lancement par `uvx` à version exacte (`paquet==x.y.z`) | non | nouveau type de fiche `programme-python`, prérequis `uv` (déjà installable) |
| Lancement depuis un dépôt cloné | non | **refusé** : cloner puis exécuter du code non épinglé |
| Clé d'API | refusée | champ `cles: [NOM_VARIABLE]` ; présence vérifiée, valeur jamais lue |
| Prérequis (Java, Wireshark, Metasploit, IDA…) | non | `prerequis[]` détectés (commande, dossier, port local) ; affichés « présent / absent » ; installation toujours à la personne |
| Vérification | `claude mcp get` | idem, plus un message dédié « le logiciel n'est pas ouvert » |
| Retrait | `logout` puis `remove` | idem ; `uvx` ne pose rien de permanent : retirer la connexion suffit (le cache de `uv` reste, noté dans la doc) |
| Application Claude (discussion) | `npx` seulement | pas de nouveauté : les serveurs Python restent pour Claude Code |

## 6. Jalons

Chaque jalon se termine comme les précédents : typecheck, lint, tests, build, parcours dans l'application compilée, documentation, compte rendu de ce qui n'a **pas** été vérifié. Taille indicative (non mesurée) entre parenthèses.

| Jalon | Contenu | Critère de sortie |
|---|---|---|
| **E0 · Vérifications** (petit, sans code) | Un dépôt retenu par élément ; lire README et manifestes : nature, méthode d'installation, version, prérequis, clés, ports, système, licence, éditeur ; **analyser à blanc** chaque lot de skills avec l'analyseur actuel ; essai d'installation dans un espace jetable, avec votre accord, comme pour `jq` | `docs/EQUIPES-VERIFICATIONS.md` et un `equipes.json` brouillon ; décision sur le § 4.1 |
| **E1 · Catalogue et écran en lecture seule** (moyen) | Schéma zod, `equipes.json`, écran « Équipes » : membres, état relu sur le disque, prérequis, licences, avertissements. Rien ne s'installe | Tests de schéma (versions épinglées, liens `https`, licence et date présentes) ; anglais complet |
| **E2 · Skills d'équipe** (moyen) | Import au commit épinglé, sélection par domaine, résultat d'analyse par skill, étiquette `equipe` au journal | Un skill refusé est montré avec sa raison, jamais installé |
| **E3 · Serveurs MCP** (gros) | Type `programme-python`, clés par variable, prérequis détectés, ajout, vérification, retrait | Essai avec le vrai `claude mcp` en configuration jetable ; retrait rend l'état d'avant |
| **E4 · Outils Python** (moyen) | Voie `uv` pour garak, MCP Scanner, Agent Scan, SkillSpector ; `promptfoo` par `npm` | Installer puis retirer chacun dans un préfixe jetable ; déjà présent : jamais retiré |
| **E5 · Équipe en un clic** (moyen) | Aperçu de tout ce qui sera posé, portée projet par défaut, accord d'usage, installation dans l'ordre, retrait en ordre inverse sans toucher à ce qu'une autre équipe utilise, reprise après coupure | Parcours complet par équipe ; « retirer l'équipe » rend l'état d'avant |
| **E6 · Éléments guidés** (petit) | Fiches de détection et d'explication pour IDA, Ghidra, JADX, Binary Ninja, Burp, Kali, Metasploit, BloodHound | Aucun fichier posé sans l'être par une voie du journal |
| ~~E7 · Sous-agents~~ | Supprimée par E0 : Pentest AI Agents est une extension Claude Code, la voie `claude plugin` suffit | |
| **E2 bis · Analyse d'une extension avant installation** (moyen, à décider) | L'application lit l'extension au commit épinglé, analyse **tous** ses fichiers texte (scripts compris), montre le résultat, puis installe | Aucune extension posée sans analyse |

Ordre conseillé : E0, E1, E2, E4, E3, E5, E6. Les skills et les outils d'abord : ils réutilisent le plus de code existant et se testent sans logiciel tiers.

## 7. Ce qui ne sera pas vérifiable ici

- Le poste de développement est un Windows 11 : aucune machine Kali, aucun IDA, Binary Ninja ni Burp. Les éléments guidés ne seront essayés que jusqu'à la détection « absent ».
- Metasploit, BloodHound et Wireshark ne sont pas installés : leurs serveurs ne seront pas lancés contre le vrai logiciel, sauf si vous les installez.
- Les clés (Shodan, VirusTotal) n'ont pas de compte d'essai : jamais appelées pour de vrai.
- macOS et Linux : aucun essai, comme pour le reste de l'application.

## 8. Questions ouvertes

1. Les cinq éléments à décider (Kali MCP, Shodan MCP, WireMCP, Pentest Agent, Agent Scan) : voir EQUIPES-VERIFICATIONS.md § 4.
2. Politique d'analyse du § 4.1, maintenant que la mesure est faite.
3. Extension complète sans analyse, ou analyse préalable de ses fichiers (E2 bis).
4. Où placer l'écran : une entrée « Équipes » dans le menu, ou un onglet de la Bibliothèque.

## 9. Ce que E1 a fait (20 décembre 2026)

- **Catalogue** `src/shared/data/equipes.json` : 5 équipes, 30 membres. Schéma `src/shared/schemas/equipes.ts` (valeurs permises dans `equipes-types.ts`, sans données, pour que l'interface ne les embarque pas). Le chargement échoue si un commit n'a pas 40 caractères, si le dépôt n'est pas un `https://github.com/…`, si une licence manque, si un paquet `npm` ou `uv` n'a pas sa version exacte, ou si une extension n'a pas le nom de sa place.
- **Écran « Équipes »** (menu, `#/equipes`), canal `equipes.liste`, service `src/main/services/equipes.ts`. **Lecture seule** : aucun bouton, rien d'écrit. « Présent » n'est dit que pour ce que l'application sait relever : une extension de Claude Code (par le nom de sa place) et un programme (par sa commande, pour 5 d'entre eux). Tout le reste est « Non relevé » : jamais « présent » ni « absent » sans preuve.
- **Choix pris par défaut, à confirmer** : entrée de menu « Équipes » plutôt qu'un onglet de la Bibliothèque (le sujet couvre aussi des outils et des connexions, pas seulement des skills) ; les 5 membres « à décider » sont affichés avec la pastille « Choix en attente », sans action, de même que les 2 écartés avec leur raison.
- **Pas fait volontairement** : la détection d'une connexion déjà branchée, d'un skill déjà importé ou d'un logiciel tiers (IDA, Ghidra, Burp…). Elle viendra avec l'étape qui pose ces éléments (E2 pour les skills, E3 pour les connexions, E6 pour les logiciels tiers).
- **Anglais** : mission, avertissement, remarque et prérequis de chaque membre sont traduits ; un test l'exige.

## 10. Ce que E2 a fait (20 décembre 2026)

- **Périmètre** : les membres posés par import de skills et « retenus », soit **Claude-Red** (79 skills, 23 domaines) et **Claude-OSINT** (10 skills). Les extensions (Cybersecurity Skills, Trail of Bits, Bug Bounty Prompts, Security Review, Pentest AI Agents) restent pour E2 bis et pour la décision sur l'analyse de leurs scripts : rien n'a été changé pour elles.
- **Bouton « Choisir des skills… »** sur ces deux membres. La fenêtre liste les skills **par domaine** (dossier au-dessus du skill), lus à l'**arbre et au commit relevés en E0**, jamais à la version courante. Chaque skill porte le verdict de la pré-analyse intégrée (vérifié, à examiner, refusé, illisible) et ses raisons, dans « Voir le détail ». **Rien n'est coché au départ** ; « Cocher les vérifiés » est un geste explicite par domaine.
- **Un skill refusé ou illisible ne peut pas être coché. Un skill « à examiner » demande l'accord explicite.** Le service ne se fie pas à l'interface : il relit chaque fichier au commit, refait l'analyse complète (avec SkillSpector s'il est installé) et refuse le dangereux même avec l'accord. Un chemin hors de la liste vérifiée est écarté.
- **Étiquette d'équipe** : le skill importé porte `equipe` (champ optionnel, état inchangé pour les skills existants), avec son commit, sa licence et son origine comme pour tout import. Elle servira à E5 pour « retirer l'équipe ». Le journal des changements n'est pas utilisé ici : l'import n'écrit que dans la bibliothèque de l'application, pas sur le disque du poste.
- **Mesure sur le vrai GitHub** (lecture seule, 20 décembre 2026, après la correction de la règle d'exfiltration) : Claude-Red 25 vérifiés, 19 à examiner, 31 refusés, 4 illisibles ; Claude-OSINT 7, 1, 1, 1. **31 des 79 skills de Claude-Red sont refusés** : c'est la politique d'analyse (décision n° 2 de la section 8), non modifiée.
- **Limites** : seul le fichier `SKILL.md` est importé, pas les scripts ni les références qui l'accompagnent ; la liste est celle d'un seul appel à GitHub (annoncée si elle est tronquée) ; l'installation dans un dossier passe par un projet, comme pour tout skill de la bibliothèque.

## 11. Ce que E4 a fait (20 décembre 2026)

- **Nouvelle voie `uv`** dans la couche d'installation des outils (`src/main/fs/outils.ts`), à côté de `winget` et `npm` : présence par `uv tool list`, installation par `uv tool install paquet==version` (avec `--python 3.13` quand la fiche l'exige), retrait par `uv tool uninstall`, vérification de lancement là où uv range ses programmes (son dossier n'est pas forcément dans le `PATH`). Même garde-fous que les autres voies : déjà présent ou doute sur la présence → rien d'installé, rien de retiré ; retrait seulement si la version et le témoin correspondent à ce que l'application a posé.
- **Cinq fiches** dans `src/shared/data/outils.json` : SkillSpector 2.14.0 et MCP Scanner 4.8.9 (Python 3.13), garak 0.18.0 et Semgrep 1.190.0 (par `uv`), Promptfoo 0.128.0 (par `npm`, Node.js 22.22 minimum). Licences et pages confrontées au dépôt le 20 décembre 2026. Un test vérifie que chaque outil « retenu » des équipes y figure à la même version que dans le catalogue des équipes.
- **Le lancement n'est plus supposé** : la fiche dit comment le vérifier (`version`, `aide`, `aucun`). Promptfoo crée un dossier chez la personne dès qu'on le lance : il n'est pas lancé et l'écran dit « installé, non lancé » au lieu de « ne se lance pas » (résultat `lancee: null`).
- **`PATH`** : quand le dossier de uv n'y est pas, l'écran de fin d'installation donne la commande à taper (`uv tool update-shell`). L'application ne modifie pas le `PATH` de la personne à sa place.
- **Agent Scan** : exclu, sa place reste « à décider » (section 8).
- **Essai réel** (dossiers jetables, voir `docs/OUTILS.md`) : les cinq se sont installés, comptés présents, retirés, puis plus détectés ; un outil déjà présent sur le poste (Semgrep, SkillSpector) a été refusé sans y toucher.
- **Limites** : seul le programme est épinglé, pas ses dépendances Python ; uv peut télécharger sa propre copie de Python, qui reste après le retrait du programme ; le travail réel des outils (qui demande clés ou comptes) n'a pas été essayé ; la voie `uv` n'a servi que sous Windows.

## 12. Ce que E5 a fait (20 décembre 2026)

**Périmètre honnête.** « Installer l'équipe » pose **ce que l'application sait déjà poser** : les **programmes** (voies `uv`, `npm`, `winget` de E4). Aujourd'hui cela fait **4 éléments pour Guard Team et 1 pour Code Team**, et **rien** pour Attack, Recon et Reverse (leurs éléments sont des skills à choisir, des extensions, des connexions ou des logiciels tiers). Le bouton existe pour les cinq équipes parce que l'aperçu dit, élément par élément, ce qui est posé, ce qui se choisit et ce qui n'est pas posé d'ici. Il ne fait pas semblant : sans rien à poser, il le dit.

- **Aperçu avant toute écriture** (`equipes.apercu`) : pour chaque élément retenu ou en attente, son action (`outil`, `skills`, `plugin`, `connexion`, `guide`, `lien`, `a-decider`) et son état relu sur l'ordinateur (à poser, déjà là, posé pour l'équipe, pas posé par ce bouton). Les éléments écartés ne figurent pas. Rien n'est écrit.
- **Accord** : une équipe qui a une mise en garde (Attack, Recon, Reverse) exige que la personne la coche, sinon le service refuse **avant toute autre vérification**. La case est demandée à chaque installation : l'accord n'est pas mémorisé.
- **Dans l'ordre** : les prérequis d'abord (uv pour les programmes Python, Node.js pour Promptfoo), une seule fois chacun, puis les outils. Si un prérequis échoue, ce qui en dépend est « pas tenté » et rien n'est noté. Un échec isolé n'arrête pas les autres.
- **Journal** : chaque programme posé reçoit l'étiquette `equipe` (champ optionnel du journal, sans effet sur les entrées existantes). Les prérequis posés par l'équipe sont notés pour elle.
- **Retrait** (`equipes.retirer`) : skills importés pour l'équipe d'abord (un skill choisi dans un projet est laissé et signalé), puis les programmes du plus récent au plus ancien, par la même voie que « Défaire » : retiré seulement si la version et le témoin sont ceux de l'installation. Un prérequis (uv, Node.js) **reste tant qu'un outil posé pour une autre équipe en dépend**, et passe alors à cette équipe : il part avec la dernière. Ce que la personne avait posé avant ou à la main n'est jamais retiré.
- **Reprise après coupure** : l'installation relit l'état à chaque demande ; relancée, elle ne repose que ce qui manque, et dit « rien à poser » sinon. Un outil dont l'installation a été interrompue reste « jamais retiré par prudence » (règle de E4), l'application ne le suppose pas à elle.
- **Pas fait** : la **portée « projet »** n'a pas de sens pour des programmes (ils sont posés sur l'ordinateur) ; elle est venue avec les connexions (E3, section 13). **Pas de pose d'extensions** : l'analyse des scripts d'une extension (décision n° 3, E2 bis) n'est pas faite ; l'application ne pose rien sans analyse.
- **Essai réel** (dossiers jetables, PATH réduit à uv et Node.js) : l'équipe Guard posée en 46 s (SkillSpector, garak, MCP Scanner, Promptfoo), détectée « posée », puis retirée en 19 s (4 défaits, rien laissé), l'aperçu final identique à l'aperçu initial. Pas d'essai réel de uv ni de Node.js posés par `winget` (faux `winget` dans les tests).

## 13. Ce que E3 a fait (20 décembre 2026)

- **Deux connexions branchables** (les seules de la liste retenue qui se lancent par un paquet à version exacte) : **VirusTotal** (`@burtthecoder/mcp-virustotal` 1.0.42, par `npx`, clé `VIRUSTOTAL_API_KEY`) pour Recon, et **Semgrep** (`semgrep` 1.190.0, par `uvx --from semgrep==1.190.0 semgrep mcp`) pour Code. Les autres serveurs de la liste restent guidés : ils demandent un logiciel payant ou à cloner, ou n'ont pas de paquet vérifiable (voir EQUIPES-VERIFICATIONS.md).
- **Nouveau type de fiche `programme-python`** dans `connexions.json` (paquet, version exacte, programme, arguments, version de Python), et `cles` (variables lues par le serveur) sur toutes les fiches. Rien de permanent n'est posé par `uvx` : retirer la connexion suffit (le cache de uv reste).
- **Une fiche peut être réservée à une équipe** (`equipe`) : elle n'apparaît pas dans la liste générale « Ajouter une connexion ».
- **Clés** : la configuration écrite dans Claude Code ne contient que `${VIRUSTOTAL_API_KEY}`. L'application vérifie la **présence** de la variable (environnement de l'application, ou réglages de Windows de la personne par une lecture qui ne rend que 1 ou 0) et refuse de brancher tant qu'elle n'est pas définie, en disant comment faire. Elle ne la lit jamais. Une variable vide compte pour absente.
- **Constaté avec le vrai Claude Code** (configuration jetable) : `${NOM}` est remplacé au démarrage du serveur quand la variable existe dans l'environnement de Claude Code ; si elle n'existe pas, **la configuration n'est pas cassée** mais le serveur reçoit le texte `${NOM}` tel quel, et `claude mcp list` affiche un avertissement. C'est pourquoi la connexion n'est branchée qu'une fois la variable définie.
- **Pas de démarrage pour vérifier une connexion à clé** : `lancerReel` retire des variables passées aux programmes lancés celles dont le nom contient KEY, TOKEN, SECRET…, donc la vérification aurait annoncé une panne à tort. L'écran dit que la connexion lira la clé au prochain lancement de Claude Code. Une connexion sans clé (Semgrep) est vérifiée par `claude mcp get`.
- **Portée** : « pour vous seul dans le dossier d'un projet » (portée `ici`), jamais « partout » ; le projet se choisit dans la fenêtre d'installation, et sans projet les connexions ne sont pas posées (et ce qu'elles demandent non plus).
- **Journal et retrait** : la connexion porte l'étiquette de l'équipe ; « Retirer l'équipe » la retire (déconnexion puis `claude mcp remove`) avant les programmes. Les prérequis (uv, Node.js) restent tant qu'un programme **ou une connexion** d'une autre équipe en dépend.
- **Essai réel** (vrai `claude`, `uv`, `npx`, dossier de configuration et de données jetables, variable d'essai factice) : Code posée en 17 s (Semgrep et sa connexion, **la vraie connexion Semgrep répond à `claude mcp get`**), retirée en 1 s, configuration revenue à l'état d'avant ; Recon : connexion VirusTotal posée (configuration contenant `${VIRUSTOTAL_API_KEY}`, jamais la valeur), retirée, configuration propre. Le vrai `~/.claude.json` n'a pas bougé.
- **Pas vérifié** : le démarrage réel du serveur VirusTotal avec une vraie clé (aucun compte d'essai) ; le message « le logiciel n'est pas ouvert » prévu pour les serveurs qui pilotent un logiciel (aucun n'est branché ici, ils sont guidés) ; la lecture de la variable dans les réglages de Windows avec une vraie variable (testée avec un faux PowerShell) ; la portée « équipe » (`.mcp.json` partagé) pour ces fiches.

## 14. Ce que E6 a fait (20 décembre 2026)

- **Un guide pour chacun des 9 éléments « à installer soi-même »** : HexStrike AI, Burp AI Agent, Metasploit MCP, BloodHound MCP, IDA Pro MCP, JADX AI MCP, Binary Ninja MCP, GhidraMCP, radare2MCP. Bouton « Voir le guide d'installation… » sur chaque fiche de l'écran « Équipes ». Les 5 éléments « choix en attente » (dont Kali) n'ont pas de guide : leur choix n'est pas fait.
- **Ce que montre le guide** : ce dont l'élément a besoin (logiciel tiers, uv, Java, Python) avec son état sur l'ordinateur ; les clés à définir (présence seulement) ; les étapes, écrites d'après le README **au commit relevé** ; les mises en garde ; les commandes du guide d'origine (dans un détail replié, fixées au commit ou à la version relevés, jamais lancées) ; un lien vers le README à ce commit.
- **Rien n'est écrit ni lancé** : le guide ne touche ni au journal, ni à l'état, ni au disque (test). C'est ce qui satisfait le critère « aucun fichier posé sans l'être par une voie du journal » : il n'y a pas de voie, donc pas de fichier.
- **Détection des logiciels tiers**, en lecture seule (`src/main/fs/logiciels.ts`) : le PATH, puis des dossiers d'installation habituels (Program Files, dossier local, dossier personnel, racine du disque) dont le nom **commence par** un préfixe, sans casse. Trois états : « Présent », « Non trouvé aux emplacements habituels » (jamais « absent » : un logiciel installé ailleurs n'est pas vu) et « Non relevé » (aucun moyen sûr, par exemple BloodHound CE ou les outils de Kali). Sur ce poste : uv et Python trouvés, aucun des logiciels de rétro-ingénierie (non installés ici).
- **Éléments qui modifient eux-mêmes la configuration des assistants** (IDA par `ida-pro-mcp --install`, Binary Ninja à son installation) : le guide le dit, car l'application ne le sait pas et ne pourra pas le retirer. Même principe pour la commande « en une ligne » de JADX (dernière version, non fixée) et pour r2pm (index propre).
- **Pas vérifié** : les emplacements d'installation de Burp, Binary Ninja, Metasploit, Ghidra et JADX viennent de l'usage courant, pas d'un essai avec le logiciel installé (seul « IDA Professional » est cité par le README d'IDA) ; les commandes épinglées (`uvx --from git+…@commit`) n'ont pas été lancées ; aucun de ces éléments n'a été installé ni démarré. Les étapes suivent les README relevés, pas un essai de bout en bout.
- **Ce qui reste hors de l'application** : poser ces éléments, les brancher à Claude Code, et les retirer. Le critère est de les **expliquer et détecter**, pas de les poser.

## 15. Ce que E2 bis a fait (20 décembre 2026)

Critère : **aucune extension posée sans analyse de tous ses fichiers**, scripts compris.

- **Lecture** : l'application télécharge l'archive du **commit relevé** (une seule demande à GitHub, jamais la version courante) et lit chaque fichier (`equipes.extension`, sans rien écrire). Le format ZIP est lu par **yauzl** 3.4.0 (MIT, une seule dépendance, `pend` ; ajoutée le 20 décembre 2026 à la demande du porteur du projet, qui l'a préférée à un lecteur écrit à la main, lequel avait déjà été essayé et testé) ; `lireZip` ne garde que la politique de l'application : elle refuse le chiffrement, les chemins qui sortent du dossier, les tailles ou sommes de contrôle fausses, plusieurs racines, plus de 20 000 fichiers ou 250 Mo, et reconnaît les liens symboliques sans les suivre.
- **Analyse** : les règles de pré-analyse s'appliquent à **tous** les fichiers texte. Un skill, un agent ou une commande dont un fichier est refusé n'est **pas recopié** (le reste l'est) ; un binaire, un lien, un fichier de plus de 2 Mo, un nom impossible sous Windows ou un doublon de casse est écarté et listé. Un fichier refusé ou illisible dans ce qui **s'exécute de lui-même** (`.claude-plugin/`, `hooks/`, `bin/`, `monitors/`, `.mcp.json`, `.lsp.json`, `settings.json` à la racine) fait refuser l'**extension entière**. Sans cette règle par composant, aucune des 5 extensions n'aurait pu se poser : environ 10 % de leurs fichiers sont signalés par les règles actuelles, surtout des faux positifs.
- **Accord** : un fichier « à examiner », un crochet ou un serveur déclaré par l'extension exige une confirmation explicite, montrée avec la liste. L'avertissement des équipes offensives exige sa case, avant toute lecture du dépôt.
- **Ce qui est posé est ce qui a été analysé** : l'application recopie les seuls fichiers analysés dans sa propre **étagère** (`<données>/etageres/<place>/plugins/<nom>/`, avec une liste d'extensions qu'elle écrit elle-même) et la déclare à Claude Code (`plugin marketplace add <dossier> --scope local`, puis `plugin install --scope local`). Claude Code ne va donc rien chercher sur GitHub. Après la pose, l'application **compare octet par octet** la copie de Claude Code à ce qu'elle a analysé ; au moindre écart, elle retire tout et le dit.
- **Portée** : « pour vous seul dans ce dossier » uniquement (réglages locaux du projet), avec un projet qui a un dossier Claude Code.
- **Journal et retrait** : deux natures, `place-extensions` (la place, l'étagère, et les listes créées dans les réglages du projet, retirées si vides) et `extension-installee` (étiquetée de l'équipe). « Retirer l'équipe » retire d'abord les extensions, puis la place ; un fichier de réglages qui existait avant est rendu **à l'octet près** (test).
- **Bouton** : « Analyser et poser… » sur la fiche des 4 éléments retenus qui sont des extensions (Pentest AI Agents, Cybersecurity Skills, Bug Bounty Prompts, Trail of Bits Skills) et sur Security Review. « Installer l'équipe » ne pose pas les extensions : elles se posent depuis leur fiche, après lecture de l'analyse.
- **Vérifié** : tests unitaires (lecteur d'archive, analyse, service avec faux GitHub et faux Claude Code), parcours Playwright de la fenêtre (jargon, accessibilité), et **un essai réel** (vrai GitHub, vrai Claude Code 2.1.330, configuration jetable) sur Bug Bounty Prompts : 12 skills lus, 61 fichiers, 2 éléments écartés, 18 fichiers à examiner ; pose, `plugin list` (copie dans le cache de la configuration jetable), puis retrait de l'équipe : plus d'extension, plus de place, réglages du projet supprimés (ils n'existaient pas), étagère supprimée.
- **Pas vérifié / limites** : **Security Review** n'est pas couvert (son dépôt relevé est celui de l'action GitHub, sans liste d'extensions : l'écran le dit) ; l'analyse approfondie de SkillSpector n'est pas appliquée aux extensions ; un script appelé par un crochet mais situé hors des dossiers « automatiques » n'est pas suivi (il est pourtant analysé comme tout autre fichier de l'extension) ; Trail of Bits et les places de plusieurs extensions : posées une à une, jamais testées avec le vrai Claude Code ; une extension dont l'entrée pointe vers un autre dépôt n'est pas proposée ; seule la portée « ce dossier » est prise en charge ; le fonctionnement avec Claude Code d'autres versions que 2.1.330 n'est pas vérifié.
