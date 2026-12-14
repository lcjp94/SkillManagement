# Assistant guidé (jalon R6)

L'assistant n'est pas un second parcours : c'est « Nouveau projet », prolongé quand Claude Code fait partie des assistants. Il est **guidé, sans IA** : des règles fixes, chaque proposition avec sa raison.

## Parcours

| Étape | Ce qui s'ajoute |
|---|---|
| 1 · Nom | « À quoi verrez-vous que c'est réussi ? » (facultatif) |
| 3 · Assistants et dossier | « Utilisez-vous déjà l'un de ces services ? » |
| 4 · Proposition | Outils et connexions (avec coût, risque et retrait), et « Écartés, et pourquoi » |
| Mise en place | Skills, outils puis connexions, chacun vérifié ; la première demande à copier ; quelques habitudes |
| Fiche du projet | « Mise en place » et « Tout retirer… » |

## Règles de proposition

Code : `src/main/core/assistant.ts` ; liens : `src/shared/data/assistant.json`. Seuls les éléments des listes vérifiées (`outils.json`, `connexions.json`) peuvent être proposés.

1. D'abord les **services déclarés** par la personne, puis les **besoins** du projet, puis Git si le dossier a un historique.
2. Quand un outil et une connexion couvrent le même service (Vercel), l'outil suffit : il ne prend rien au contexte tant qu'il ne sert pas.
3. Au plus 2 éléments pour une personne débutante, 3 intermédiaire, 5 experte. Node.js, simple prérequis, ne compte pas.
4. Ce qui est déjà là, ce qui dépasse ce nombre et ce qui ne peut pas être ajouté est listé avec la raison.

## « Juriste + référencement + réseaux sociaux », ce qui sort réellement

| Projet | Skills | Outils et connexions |
|---|---|---|
| Référencement + réseaux sociaux | proposés par le moteur habituel | **aucun** : aucune entrée des listes ne sert ces besoins |
| Avec « Juridique » en plus | + veille juridique, revue de contrat | Pandoc (documents Word) |
| Avec un service déclaré | inchangés | la connexion ou l'outil de ce service |

Il n'existe pas, dans les listes, d'outil de référencement ni de publication sur les réseaux : l'assistant ne le prétend pas.

## Mise en place

- Rien n'est mémorisé comme « installé » : à chaque affichage, l'état est relu sur le disque et l'ordinateur.
- Une seule case d'accord, précédée des licences. Une confirmation demandée par l'analyse d'un skill n'est **jamais** donnée à la place de la personne : l'écran renvoie vers « Déploiements ».
- Un échec sur un élément n'arrête pas les suivants.

## « Tout retirer »

Retire les skills posés pour le projet, les dossiers créés restés vides, puis les outils et connexions que **l'application** a ajoutés pour lui. Sont conservés, et signalés : ce qui a été modifié ou mis à jour depuis, ce qu'un autre projet a retenu (il en hérite), ce que la personne avait déjà. L'accès donné à un service depuis un compte se retire chez ce service : l'application le rappelle.

Un projet vidé ne compte plus parmi les utilisateurs d'un élément, jusqu'à sa prochaine installation.

## Hors de ce jalon

- **Plugins** : aucun lien vérifié entre besoins et plugins ; ils ne sont pas proposés.
- **Consignes** (blocs dans `CLAUDE.md`) et **garde-fous** : pas encore installés.
- Barre d'état.

## Vérifié, et non vérifié

Vérifié par les tests (`tests/assistant.test.ts`, `e2e/assistant.spec.ts`), sur un faux dossier personnel avec de faux `winget` et `claude` : proposition, mise en place, première demande, retrait, conservation de ce qui est partagé ou modifié.

Non vérifié : le critère du jalon (« moins de 10 minutes » par une vraie personne) n'a pas été chronométré ; le parcours complet n'a pas été joué avec le vrai `winget` ni le vrai Claude Code.
