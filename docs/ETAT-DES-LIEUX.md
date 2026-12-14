# R1 : l'état des lieux

Date : 14 décembre 2026. Écran « État des lieux » : ce qui est installé pour Claude Code et l'application Claude. **Lecture seule.**

## Ce qui est lu

| Rubrique à l'écran | Source |
|---|---|
| Skills | `~/.claude/skills` (dont `synced/`), `<dossier>/.claude/skills`, `skillOverrides` des réglages |
| Extensions | `claude plugin list --json` ; à défaut `installed_plugins.json`, liste alors annoncée **partielle** |
| Connexions à des services | `~/.claude.json` (« partout » et « vous seul »), `<dossier>/.mcp.json` (« partagé ») |
| Consignes | `CLAUDE.md`, `CLAUDE.local.md`, `rules/*.md` |
| Protections, automatismes, barre d'état | les trois fichiers de réglages |
| Outils de l'ordinateur | recherche dans le `PATH`, sans les lancer |
| Application Claude | `claude_desktop_config.json` |

Seuls programmes lancés : `claude --version` et `claude plugin list --json`, sans mise à jour automatique ni mesures.

## Ce qui ne sort jamais du processus principal

Des connexions, seuls le nom, le genre, le nom du programme ou de l'hôte et le fait qu'une clé est écrite en clair atteignent l'écran. Ni argument, ni variable, ni en-tête, ni adresse complète, ni identifiant de compte. L'interface n'envoie aucun chemin : le dossier vient du sélecteur natif ou d'un projet.

## Vérifié

- `npm run essai:claude`, avec Claude Code 2.1.330 et 2.1.345, sur une configuration jetable : mêmes connexions et mêmes états que `claude mcp list`, mêmes plugins que `claude plugin list` ; dans un dossier **non approuvé** et piégé (automatismes, commande de clé, barre d'état, serveur), aucun programme lancé et aucun fichier modifié.
- Tests unitaires et parcours de l'application compilée sur un faux dossier personnel : aucune clé à l'écran, aucun jargon hors des noms, audit d'accessibilité.
- Sur le poste de développement : 16 extensions affichées pour 16 valables selon la commande officielle.

## Limites

- Les connexions et automatismes **apportés par une extension** sont comptés ou tus, pas détaillés ; leurs skills ne figurent pas dans la rubrique Skills.
- Les connexions du compte claude.ai n'apparaissent nulle part dans les fichiers : elles manquent.
- Les réglages imposés par une organisation (« managed ») ne sont pas lus.
- La priorité du skill personnel sur celui du dossier à nom égal est documentée, non essayée.
- Rien n'est vérifié « en marche » : une connexion « activée » peut être en panne. La vérifier démarre les serveurs ; ce sera une action demandée par la personne.
- Essai « dossier piégé » non refait sur un dossier déjà approuvé.
