# SkillManagement

[Français](#français) · [English](#english)

---

## Français

**SkillManagement** est une application de bureau pour Windows et macOS (Apple Silicon) qui aide une personne non technique à configurer Claude (l'application de discussion) et Claude Code : quels skills, connexions et outils installer pour son travail, au bon endroit, avec ce que cela coûte, et **de quoi tout retirer proprement**.

L'interface est en **français et en anglais** (la langue du système est suivie ; elle se change dans Réglages), sans compte, sans connexion et sans clé à saisir au démarrage. Rien n'est envoyé en ligne, sauf ce que la personne demande (recherche de skills sur GitHub, rédaction par une IA qu'elle a choisie).

### Ce qu'elle fait

- **Projets.** Une personne décrit son besoin (« je suis juriste et je veux publier sur LinkedIn et améliorer mon référencement »). L'application propose, avec la raison de chaque choix, des skills parmi **102 skills intégrés**, puis les écrit dans le dossier choisi, au format de l'assistant visé. Un projet se retrouve, se modifie, se duplique et se réapplique ailleurs.
- **Assistant guidé, sans IA.** Des règles fixes proposent le strict nécessaire : skills, outils et connexions, chacun avec son coût, son risque et son retrait. Ce qui est écarté est listé avec la raison. Une première demande à copier est donnée à la fin.
- **État des lieux.** Ce qui est installé pour Claude Code (skills, extensions, connexions, consignes, protections, automatismes, outils), relu sur l'ordinateur à chaque affichage. Les clés ne sont jamais affichées.
- **Tableau de bord.** La consommation de Claude Code, calculée à partir de ce qu'il enregistre sur le poste, avec l'accord de la personne. Chaque chiffre a sa source et sa date, sinon « indisponible » (jamais zéro). Aucun texte de conversation n'est conservé ni affiché. La discussion dans l'application Claude n'est pas mesurée.
- **Connexions à des services** (10 entrées vérifiées), **outils de l'ordinateur** (10, par `winget` sous Windows, `brew` sous macOS ou `npm`) : installés avec l'accord de la personne, vérifiés, puis retirés sans toucher à ce qui existait avant.
- **Application Claude (discussion).** Ajout d'une connexion locale à son fichier de réglages (application fermée, redémarrage annoncé) et préparation de skills en fichiers ZIP à envoyer à la main. Le retrait dans la discussion est manuel : l'écran le dit et le détaille.
- **Huit assistants pour les skills** : Claude Code, Cursor, Windsurf, GitHub Copilot, Aider, Continue, Cline, OpenCode.
- **Analyse de sécurité** de chaque skill avant écriture, y compris ceux qui viennent d'un projet importé. Un contenu dangereux est refusé ; un avertissement demande l'accord.
- **IA facultative** pour rédiger un skill, et **recherche de skills sur GitHub**. Jamais nécessaires pour choisir, analyser ou installer.

### Les trois promesses

1. **Rien d'inutile** : le moteur propose le minimum, et dit ce qu'il n'a pas retenu.
2. **Rien de caché** : un aperçu précède toute écriture ; « sélectionné » et « installé » ne sont jamais confondus ; l'état affiché est recalculé depuis le disque.
3. **Tout se défait** : chaque changement est noté avant d'être fait, et ne se défait que s'il est encore tel que l'application l'a laissé. Un fichier modifié par la personne est conservé et signalé.

### Installer

**Windows.** Téléchargez `SkillManagement-Setup-0.1.0.exe` depuis la page des [versions](https://github.com/lcjp94/SkillManagement/releases). Windows 10 ou 11, 64 bits, installation par utilisateur (pas de droits d'administrateur). L'installeur **n'est pas signé** : Windows affiche « Windows a protégé votre ordinateur ». Choisissez « Informations complémentaires », puis « Exécuter quand même ». Vérifiez l'empreinte SHA-256 donnée dans les notes de la version.

**macOS (Apple Silicon).** `SkillManagement-<version>-arm64.dmg`, à construire avec `npm run package:mac` : aucune version n'est publiée. L'application **n'est ni signée ni notarisée** (signature ad hoc) : macOS la bloque à la première ouverture ; il faut passer par Réglages Système, Confidentialité et sécurité, puis « Ouvrir quand même ». Les Mac Intel ne sont pas pris en charge.

### Ce qui n'est pas vérifié

- **Windows et macOS Apple Silicon seulement.** Aucun installeur Linux ni macOS Intel n'est produit. Sous macOS, l'application a été essayée sur un seul Mac de développement (tests et `.dmg` construit), sans ouverture confirmée de la version signée ad hoc, et la CI macOS n'a pas encore tourné.
- Cette version n'a **pas encore été essayée par des utilisateurs** : le protocole d'essai est dans [`docs/ESSAIS-R8.md`](docs/ESSAIS-R8.md).
- La connexion locale et les fichiers ZIP pour l'application Claude n'ont **jamais été essayés dans l'application Claude réelle** ([`docs/APPLICATION-CLAUDE.md`](docs/APPLICATION-CLAUDE.md)).
- Aucun service d'IA n'a été essayé avec une vraie clé : adresses, modèles et réponses suivent leur documentation, sans essai réel.
- Aucune mise à jour automatique n'est configurée dans la version publiée.
- **L'anglais n'a pas été relu par une personne** de langue maternelle anglaise (seulement par des relecteurs IA indépendants) : l'interface, les messages et le texte des 102 skills sont traduits (les skills s'écrivent dans vos dossiers dans la langue de l'interface), mais pas les fichiers d'aide écrits par l'application (en-tête de Copilot, README de l'arborescence) ni les instructions envoyées à un service d'IA ([`docs/LANGUES.md`](docs/LANGUES.md)).

### Développer

Prérequis : Node.js 24 ou plus récent.

```
npm install
npm run dev          # lance l'application en développement
npm run typecheck    # types
npm run lint
npm test             # tests unitaires (Vitest)
npm run test:e2e     # compile puis joue les parcours de l'application (Playwright)
npm run package      # installeur Windows dans release/
npm run package:mac  # disque macOS arm64 dans release/ (sur un Mac)
```

Pile : Electron, React, Vite, Tailwind, TypeScript strict, zod. Le processus principal fait tout accès au disque et au réseau ; l'interface n'a aucun accès Node et n'envoie jamais de chemin ni de commande. Les documents de conception sont dans [`docs/`](docs/), à commencer par [`docs/PLAN-REFONTE.md`](docs/PLAN-REFONTE.md). `CLAUDE.md` décrit les règles de travail du projet.

### Licence

MIT. Voir [`LICENSE`](LICENSE).

---

## English

**SkillManagement** is a desktop app for Windows and macOS (Apple Silicon) that helps non-technical people set up Claude (the chat app) and Claude Code: which skills, connections and tools to install for their work, in the right place, with what it costs, and **a clean way to remove everything**.

The interface is in **French and English** (it follows the system language; change it in Settings). There is no account, no sign-in and no key to enter at startup. Nothing goes online except what the person asks for (searching GitHub for skills, drafting with an AI service they chose).

### What it does

- **Projects.** A person describes a need ("I'm a lawyer and I want to post on LinkedIn and improve my search ranking"). The app suggests skills from **102 built-in skills**, with the reason for each, then writes them into the chosen folder in the format of the target assistant. A project can be found again, edited, duplicated and reapplied elsewhere.
- **Guided assistant, no AI.** Fixed rules propose the bare minimum: skills, tools and connections, each with its cost, risk and removal. Whatever is left out is listed with the reason. A first prompt to copy is given at the end.
- **Inventory.** What is installed for Claude Code (skills, plugins, connections, instructions, guardrails, hooks, tools), re-read from the computer every time it is shown. Keys are never displayed.
- **Dashboard.** Claude Code usage, computed from what it records on the machine, with the person's consent. Every figure has its source and date, otherwise it reads "unavailable" (never zero). No conversation text is kept or shown. Chat in the Claude app is not measured.
- **Connections to services** (10 vetted entries) and **computer tools** (10, through `winget` on Windows, `brew` on macOS or `npm`): installed with the person's consent, verified, then removed without touching anything that was there before.
- **Claude app (chat).** Adds a local connection to its settings file (app closed, restart announced) and prepares skills as ZIP files to upload by hand. Removal inside the chat app is manual: the screen says so and spells out the steps.
- **Eight assistants for skills**: Claude Code, Cursor, Windsurf, GitHub Copilot, Aider, Continue, Cline, OpenCode.
- **Security scan** of every skill before it is written, including those from an imported project. Dangerous content is refused; a warning asks for confirmation.
- **Optional AI** to draft a skill, and **skill search on GitHub**. Never required to choose, scan or install.

### Three promises

1. **Nothing unnecessary**: the engine proposes the minimum and says what it left out.
2. **Nothing hidden**: a preview comes before any write; "selected" and "installed" are never confused; the displayed state is recomputed from disk.
3. **Everything can be undone**: each change is recorded before it is made, and is only undone if it is still as the app left it. A file the person edited is kept and reported.

### Install

**Windows.** Download `SkillManagement-Setup-0.1.0.exe` from the [releases](https://github.com/lcjp94/SkillManagement/releases) page. Windows 10 or 11, 64-bit, per-user install (no administrator rights). The installer is **not code-signed**: Windows shows "Windows protected your PC". Choose "More info", then "Run anyway". Check the SHA-256 hash given in the release notes.

**macOS (Apple Silicon).** `SkillManagement-<version>-arm64.dmg`, built with `npm run package:mac`; no release is published yet. The app is **neither signed nor notarized** (ad-hoc signature): macOS blocks it on first launch. Go to System Settings, Privacy & Security, then "Open Anyway". Intel Macs are not supported.

### What is not verified

- **Windows and Apple Silicon macOS only.** No Linux or Intel macOS installer is built. On macOS the app was tried on a single development Mac (tests and a built `.dmg`); opening the ad-hoc signed build was not confirmed, and the macOS CI has not run yet.
- This version has **not yet been tried by users**: the test protocol is in [`docs/ESSAIS-R8.md`](docs/ESSAIS-R8.md) (in French).
- The local connection and the ZIP files for the Claude app have **never been tried in the real Claude app** ([`docs/APPLICATION-CLAUDE.md`](docs/APPLICATION-CLAUDE.md)).
- No AI service has been tried with a real key: addresses, models and responses follow their documentation, without a real test.
- No automatic update is configured in the published build.
- **English is partial**: the interface, messages, catalogue names and descriptions, and the text of the 102 built-in skills are translated (the skills are written to your folders in the interface language). The translations were proofread by independent AI reviewers, but **not by a native speaker**; the helper files the app writes (Copilot header, folder README) and the instructions sent to an AI service stay in French ([`docs/LANGUES.md`](docs/LANGUES.md), in French).

### Develop

Requires Node.js 24 or newer.

```
npm install
npm run dev          # run the app in development
npm run typecheck    # types
npm run lint
npm test             # unit tests (Vitest)
npm run test:e2e     # build, then play the app's end-to-end journeys (Playwright)
npm run package      # Windows installer into release/
npm run package:mac  # macOS arm64 disk image into release/ (on a Mac)
```

Stack: Electron, React, Vite, Tailwind, strict TypeScript, zod. The main process does all disk and network access; the UI has no Node access and never sends a path or a command. Design documents are in [`docs/`](docs/) (in French), starting with [`docs/PLAN-REFONTE.md`](docs/PLAN-REFONTE.md). `CLAUDE.md` describes the project's working rules.

### License

MIT. See [`LICENSE`](LICENSE).
