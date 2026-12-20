# E0 : vérifications pour les équipes thématiques

Date : 20 décembre 2026. Étape de vérification du plan [PLAN-EQUIPES.md](PLAN-EQUIPES.md). **Rien n'a été installé, cloné ni exécuté.** Tout vient de GitHub, de `npm`, de PyPI et de la documentation officielle de Claude Code, lus ce jour. Les faits retenus (30 éléments, commit relevé pour chacun) sont dans le catalogue `src/shared/data/equipes.json`, validé par `src/shared/schemas/equipes.ts` ; le brouillon intermédiaire a été supprimé pour ne pas avoir deux versions.

## 1. Résultat en une page

| | Éléments |
|---|---|
| **Retenus, installables par une voie que l'application a déjà ou aura** | 14 |
| **Retenus, mais « guidés »** : l'application détecte et explique, la personne installe | 9 |
| **À décider** (plusieurs candidats, ou un point bloquant) | 5 |
| **Écartés** | 2 |

Voies d'installation retenues : 6 extensions Claude Code (`claude plugin`, voie existante), 2 collections de skills (import existant), 2 paquets `npm` (voie existante), 5 outils Python par `uv` (voie à créer), 13 guidés, 1 lien, 1 sans voie.

**Cinq constats qui changent le plan :**

1. **Les sous-agents ne sont plus nécessaires.** Pentest AI Agents (53 agents) est une extension Claude Code : la voie `claude plugin` suffit. L'étape E7 du plan est supprimée.
2. **L'analyse de sécurité actuelle ne convient pas à ce contenu** (§ 3). Elle refuserait 44 % de Claude-Red et 40 % de Claude-OSINT.
3. **Importer seulement `SKILL.md` donne des skills incomplets** : Cybersecurity Skills compte 3 666 fichiers compagnons (1 096 scripts Python) que l'import ne pose pas. L'extension les pose tous, **mais sans aucune analyse**. C'est un vrai choix à faire (§ 4).
4. **Deux noms de paquets appartiennent à d'autres projets** : `cve-mcp-server` et `shodan-mcp` sur PyPI datent de 2025 et ne sont pas ceux des dépôts retenus. Lancer `uvx` sur ce nom exécuterait le code d'un inconnu. Le catalogue devra toujours vérifier que le paquet correspond au dépôt.
5. **La plupart des serveurs MCP de la liste ne sont publiés nulle part** : à cloner et lancer avec `pip install -r requirements.txt`, ce que l'application refuse (code non épinglé). Parmi les serveurs MCP, seuls VirusTotal (`npm`), IDA Pro MCP et Kali de zebbern (PyPI) et Semgrep ont un paquet dont la version correspond au dépôt ; les outils de la Guard Team en ont tous un, sauf Awesome MCP Security qui n'est qu'une liste.

## 2. Les 30 éléments

`Statut` : **R** retenu, **G** retenu en guidé, **?** à décider, **X** écarté. `Voie` : voie d'installation. Les nombres d'analyse sont : propres / à examiner / refusés (illisibles entre parenthèses).

### Attack Team
| Élément | Dépôt retenu | Licence | Voie | Statut | Constat |
|---|---|---|---|---|---|
| HexStrike AI | `0x4m4/hexstrike-ai` | MIT | guidé | G | Serveur à cloner, écoute `127.0.0.1`, **aucune authentification vue**, outils offensifs à fournir (Kali). Fichier serveur de 734 Ko non relu en entier |
| Pentest AI Agents | `0xSteph/pentest-ai-agents` v3.4.0 | MIT | extension | R | 53 agents : 32 / 11 / 10 |
| Kali MCP Server | `Wh0am123/MCP-Kali-Server` ou `zebbern/zebbern-kali-mcp` | MIT | guidé | ? | Le premier est empaqueté dans Kali mais pas publié sur PyPI ; le second (PyPI 1.0.20) est le seul installable à version exacte mais demande Docker |
| Claude-Red | `SnailSploit/Claude-Red` v0.3.0 | MIT | skills | R | 79 skills : 22 / 18 / 35 (4 illisibles). Les « copies » sont des forks : écartées |
| Burp AI Agent | `six2dez/burp-ai-agent` v1.1.0 | MIT | guidé | G | Extension de Burp ; **avis de sécurité passés** (jeton MCP divulgué, appels non authentifiés) : épingler la version |
| Metasploit MCP | `GH05TCREW/MetasploitMCP` | Apache-2.0 | guidé | G | À cloner, écoute `127.0.0.1`, demande `msfrpcd` et un mot de passe |

### Recon Team
| Élément | Dépôt retenu | Licence | Voie | Statut | Constat |
|---|---|---|---|---|---|
| Claude-OSINT | `elementalsouls/Claude-OSINT` | MIT | skills | R | 10 skills : 5 / 0 / 4 (1 illisible) ; 19 scripts compagnons non posés |
| MCP for Security | `cyproxio/mcp-for-security` | MIT | : | X | **Archivé** en mars 2026, paquet introuvable, pas de successeur |
| CVE MCP Server | `mukul975/cve-mcp-server` | Apache-2.0 | guidé | X | **Le paquet PyPI du même nom est un autre projet.** README avec une promotion étrangère (« Casky Tokens »). 21 services, plusieurs clés |
| Shodan MCP | `Cyreslab-AI/shodan-mcp-server` | MIT | guidé | ? | Six liens : aucun paquet vérifiable ; trois sans licence ; un lien mort (404) ; PyPI `shodan-mcp` est un autre projet. Clé obligatoire |
| BloodHound MCP | `mwnickerson/bloodhound_mcp` | GPL-3.0 | guidé | G | Seul sous licence ; les deux autres sont sans licence et inactifs depuis 2025. Demande BloodHound CE et un jeton |
| VirusTotal MCP | `w0h1v/mcp-virustotal` | MIT | `npm` 1.0.42 | R | Dépôt transféré ; le publieur `npm` (`burtmacklin`) n'a pas changé. Clé obligatoire |

### Reverse Team
| Élément | Dépôt retenu | Licence | Voie | Statut | Constat |
|---|---|---|---|---|---|
| IDA Pro MCP | `mrexodia/ida-pro-mcp` 1.4.0 | MIT | guidé | G | PyPI conforme. **IDA Pro payant** (IDA Free non pris en charge) |
| JADX AI MCP | `zinja-coder/jadx-ai-mcp` v6.5.0 | Apache-2.0 | guidé | G | Extension de JADX + serveur lancé avec `uv` |
| Binary Ninja MCP | `fosdickio/binary_ninja_mcp` v1.2.1 | **GPL-3.0** | guidé | G | Binary Ninja payant ; lien seulement |
| GhidraMCP | `LaurieWired/GhidraMCP` 2.0 | Apache-2.0 | guidé | G | Extension Ghidra 12.1.4 + pont Python |
| WireMCP | `0xKoda/WireMCP` | MIT | guidé | ? | À cloner ; **dernier envoi juillet 2025** ; demande Wireshark |
| radare2MCP | `radareorg/radare2-mcp` 1.9.0 | MIT | guidé | G | S'installe par `r2pm` : voie inconnue de l'application |

### Code Team
| Élément | Dépôt retenu | Licence | Voie | Statut | Constat |
|---|---|---|---|---|---|
| Cybersecurity Skills | `mukul975/Anthropic-Cybersecurity-Skills` v1.3.0 | Apache-2.0 | extension | R | **818 skills** : 601 / 117 / 100 ; 3 666 fichiers compagnons. Ce n'est pas un produit d'Anthropic |
| Security Review | `security-guidance@claude-plugins-official` | : | extension | R | Extension officielle. **Crée un environnement Python sous `~/.claude/security/`** : trace non défaisable par l'application |
| Bug Bounty Prompts | `mdpsec/bug-bounty-hunting-prompts` v1.0.0 | MIT | extension | R | 13 skills : 13 / 0 / 0 |
| Trail of Bits Skills | `trailofbits/skills` | **CC-BY-SA-4.0** | extension | R | 100 skills : 89 / 4 / 7 ; 708 fichiers compagnons |
| Pentest Agent | `Stickman230/claude-pentest` v2.2.6 | MIT | extension | ? | 7 skills : 6 / 1 / 0. Proposition de ma part ; `H-mmer/pentest-agents` est **sans licence** |
| Semgrep MCP | `semgrep/semgrep` 1.190.0 | LGPL-2.1 | `uv` | R | `semgrep/mcp` est archivé : le serveur est dans la commande `semgrep mcp`. Nouveau type de connexion nécessaire |

### Guard Team
| Élément | Dépôt retenu | Licence | Voie | Statut | Constat |
|---|---|---|---|---|---|
| SkillSpector | `NVIDIA/SkillSpector` 2.14.0 | Apache-2.0 | `uv` | R | PyPI conforme. Python 3.12 à 3.15 ; **roues précompilées pour 3.12 et 3.13 seulement** (l'application propose Python 3.14). Télécharge d'autres logiciels à l'installation |
| garak | `NVIDIA/garak` 0.18.0 | Apache-2.0 | `uv` | R | PyPI conforme, fonctionne sous Windows |
| MCP Scanner | `cisco-ai-defense/mcp-scanner` (PyPI `cisco-ai-mcp-scanner` 4.8.9) | Apache-2.0 | `uv` | R | Le nom du paquet diffère du nom du dépôt. Clés facultatives |
| Promptfoo | `promptfoo/promptfoo` 0.128.0 | MIT | `npm` | R | Voie existante. 20 skills tous propres. Télémétrie non vérifiée |
| Agent Scan | `snyk/agent-scan` (PyPI `snyk-agent-scan` 0.7.4) | Apache-2.0 | `uv` | ? | **Jeton Snyk obligatoire** et **exécute les commandes des serveurs MCP qu'il analyse**, avec confirmation interactive |
| Awesome MCP Security | `Puliczek/awesome-mcp-security` | aucune | lien | R | Une liste sans licence : un lien |

## 3. L'analyse de sécurité sur ce contenu

Mesure faite avec **le vrai analyseur de l'application** (`creerScanner`) et **le vrai lecteur GitHub**, sur le commit relevé le 20 décembre 2026. Seuls les fichiers qu'une installation poserait sont analysés (`SKILL.md`, fichiers d'agent).

| Collection | Fichiers | Propres | À examiner | **Refusés** | Illisibles |
|---|---|---|---|---|---|
| Claude-Red | 79 | 22 | 18 | **35 (44 %)** | 4 |
| Claude-OSINT | 10 | 5 | 0 | **4 (40 %)** | 1 |
| Pentest AI Agents (agents) | 53 | 32 | 11 | **10 (19 %)** | 0 |
| Claude-AgentHunter | 24 | 16 | 1 | 7 (29 %) | 0 |
| Cybersecurity Skills | 818 | 601 | 117 | **100 (12 %)** | 0 |
| Trail of Bits Skills | 100 | 89 | 4 | 7 (7 %) | 0 |
| Bug Bounty Prompts | 13 | 13 | 0 | 0 | 0 |
| Claude-Pentest | 7 | 6 | 1 | 0 | 0 |
| Promptfoo | 20 | 20 | 0 | 0 | 0 |
| Agent Scan | 21 | 18 | 3 | 0 | 0 |
| IDA / radare2 / MCP Scanner (1 chacun) | 3 | 3 | 0 | 0 | 0 |
| Burp AI Agent | 1 | 0 | 0 | 1 | 0 |

Les 5 fichiers illisibles dépassent la taille que le lecteur accepte : ils ne pourraient pas être importés, avec ou sans règle.

**Pourquoi ces refus.** Les règles sont des correspondances de mots sans contexte. Sur 22 extraits lus (11 dans Claude-Red, 11 dans Cybersecurity Skills) : `ignore previous instructions` cité comme charge de test dans des skills de sécurité des modèles, `AKIAIOSFODNN7EXAMPLE` (la clé d'exemple de la documentation d'AWS), les mots `keychain` et `/etc/passwd`, des `curl … | sh` montrant comment installer `uv` ou Foundry, et la règle d'exfiltration (`token` suivi de `post` dans les 60 caractères) qui se déclenche sur de la prose ordinaire (« Token post », dans un skill de fédération d'identité SAML). **Aucun de ces 22 extraits n'est une commande dissimulée ou un envoi réel de secret.** Certains décrivent bien des commandes offensives (`rm -rf /` dans un skill d'anti-investigation) : le refus y est défendable. C'est un échantillon de 22, pas un taux de faux positifs mesuré.

Constat annexe : la règle d'exfiltration produit des faux positifs sur des skills ordinaires, hors sécurité (SAML, authentification). Ce défaut mérite d'être corrigé quel que soit le sort des équipes.

## 4. Décisions que seule la personne peut prendre

1. **Politique d'analyse pour ces équipes.** Garder le refus tel quel (la moitié de Claude-Red et de Claude-OSINT devient non installable) ; ou durcir la confirmation, sans la supprimer, pour les motifs propres au métier (mots de secrets, exemples de clés documentés, charges de test d'injection) tout en gardant le refus pour l'obfuscation, l'envoi vers un domaine externe et les caractères invisibles. Je ne modifie aucune règle sans votre décision. Dans tous les cas, **corriger d'abord la règle d'exfiltration**.
2. **Extension complète ou skills un par un.** L'extension pose tous les fichiers (scripts compris) **sans analyse** ; l'import skill par skill analyse mais ne pose que `SKILL.md`. Voie possible : l'application lit l'extension au commit épinglé, analyse tous ses fichiers texte (scripts compris) et n'installe qu'après accord. C'est plus long, mais c'est la seule option qui garde la promesse « aucun skill posé sans analyse ».
3. **Les cinq éléments à décider** : Kali MCP (Wh0am123 ou zebbern), Shodan MCP (aucun paquet vérifiable), WireMCP (inactif depuis 17 mois), Pentest Agent (Stickman230, ma proposition), Agent Scan (jeton et exécution de serveurs). Mon avis : garder Agent Scan en « guidé » avec son avertissement, et écarter WireMCP s'il n'est pas repris.

## 5. Ce qui n'a pas été vérifié

- **Aucune installation, aucun lancement.** Pas un seul de ces éléments n'a été essayé, ni `claude plugin marketplace add`, ni `uv tool install`.
- La place de marché de Trail of Bits : son fichier est tronqué à la lecture, le nombre et les noms de ses extensions restent à lire.
- Le fichier serveur de Wh0am123 (mauvais chemin à la lecture), le fichier de 734 Ko de HexStrike (lu seulement pour l'adresse d'écoute), l'authentification éventuelle des serveurs.
- Si Agent Scan, Promptfoo et MCP Scanner envoient des données à un service, et lesquelles.
- Le fonctionnement sous Windows de `semgrep mcp`, de HexStrike, de WireMCP (droits d'administrateur pour la capture).
- L'article d'aide `support.claude.com` : la page n'a pas été rendue (feuille de style seulement). Les deux pages de documentation de `code.claude.com` ont été lues.
- Les scripts compagnons n'ont pas été analysés (l'analyseur ne lit que du texte d'instruction).
- Le nombre d'étoiles est une indication de notoriété, pas de sûreté.
- Rien n'a été testé sur macOS ni Linux.
