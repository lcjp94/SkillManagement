# R4 : les connexions à des services

Date : 14 décembre 2026. Dans « État des lieux » : ajouter une connexion, voir si elle répond, la retirer.

## Ce que l'application sait faire

| Action | Comment |
|---|---|
| Ajouter depuis la liste | `claude mcp add-json`, portée `user`, `local` ou `project` |
| Ajouter un service par son adresse | idem, `https` uniquement ; aucun programme ne peut être saisi |
| Vérifier | `claude mcp get <nom>` : démarre cette connexion, et elle seule ; seul l'état est lu |
| Retirer | `claude mcp logout` puis `remove`, pour ce que l'application a ajouté |

## La liste

`src/shared/data/connexions.json`. Chaque fiche a été comparée le 14 décembre 2026 à la page officielle de son éditeur (lien dans la fiche) : Microsoft Learn, Context7, Notion, Linear, Jira et Confluence, Figma, Sentry, Vercel, Supabase (en lecture seule), Playwright (programme local, `@playwright/mcp` à la version exacte 0.0.87). Canva est absente : sa page officielle a refusé la lecture. Aucune fiche ne demande de clé.

À revoir avant chaque version : adresses et version de Playwright.

## Règles

- Une connexion du même nom ou de la même adresse déjà présente : refus, rien n'est modifié.
- Le journal garde une **empreinte** de la configuration, jamais la configuration. Une connexion modifiée depuis n'est pas retirée.
- Retirer ne vise que ce que l'application a ajouté.
- La connexion au compte est gardée si une autre connexion du même nom et de la même adresse s'en sert.
- Un `.mcp.json` créé par l'application disparaît ; un existant reprend sa présentation d'avant.
- Vérifier une connexion partagée n'est possible que si le dossier a été approuvé dans Claude Code.
- « Vous seul ici » est noté par Claude Code sous la racine du dépôt Git, pas sous le dossier choisi ; l'état des lieux en tient compte.

## Se connecter à un compte

`claude mcp login` abandonne sans terminal (lu dans le programme et essayé avec `--no-browser`). L'application ne le lance donc pas : elle indique de taper `/mcp` dans Claude Code, puis de cliquer sur « Vérifier ».

## Vérifié

- `npm run essai:claude` (Claude Code 2.1.330, configuration jetable, 63 sur 63) : les trois portées, les états « répond », « compte à connecter », « en panne », « attend votre accord » ; dossier piégé sans aucun programme lancé ; retrait complet, connexions d'avant intactes, `.mcp.json` revenu octet pour octet.
- Parcours de l'application compilée avec un faux `claude` : ajout, vérification, retrait, accessibilité.

## Limites

- Aucun service de la liste n'a été réellement contacté, et aucun compte connecté : la liste repose sur la documentation des éditeurs.
- La commande `/mcp` pour se connecter vient de la documentation ; non essayée, en particulier dans l'onglet Code de l'application Claude.
- Playwright n'a jamais été téléchargé ni lancé.
- Un `.mcp.json` mis en forme à la main (entrées sur une ligne) est réécrit par Claude Code ; le retrait ne retrouve pas cette mise en forme.
- La mise en sommeil d'une connexion dans un seul projet n'est pas proposée (elle demande d'écrire dans `~/.claude.json`, que Claude Code réécrit lui-même).
- Les connexions qui demandent une clé ne sont pas proposées.
