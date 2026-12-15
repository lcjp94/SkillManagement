# Langues de l'interface

L'application existe en **français** (langue d'origine) et en **anglais**. Ce document dit comment cela marche, ce qui est traduit, et ce qui ne l'est pas.

## Choix de la langue

- **Automatique** (par défaut) : le français si Windows est en français, l'anglais pour toute autre langue.
- **Réglages > Langue** : « Automatique », « Français » ou « English ». Le choix recharge l'interface.
- Le choix est mémorisé dans `settings.json` (`langue`) ; il est relu à chaque appel, sans redémarrage.

## Mécanisme (aucune dépendance ajoutée)

Le **texte français écrit dans le code sert de clé** ; le dictionnaire `src/shared/data/en.json` donne l'anglais. Un texte absent du dictionnaire reste en français : jamais de clé nue ni de blanc à l'écran.

| Où | Comment |
|---|---|
| Interface (`src/renderer`) | `t('Texte français {0}', valeur)` ; la langue est connue dès le chargement (le preload la demande au processus principal). Dates et nombres suivent la langue (`fr-FR` ou `en-GB`). |
| Messages et réponses du processus principal | Traduits **à la frontière** (`appeler`, dans `services/registre.ts`) : le code métier écrit toujours en français, il ne connaît pas la langue. Les modèles à emplacements (`Le dossier « {0} » n'existe pas.`) sont reconnus dans le texte déjà rempli. |
| Fenêtres natives (choix de dossier, import, export) | Titres traduits par la même fonction. |
| Catalogues (métiers, besoins, outils, connexions, 102 skills : noms et descriptions, règles d'analyse) | Entrées du même dictionnaire. |
| **Contenu des 102 skills** (le texte que l'assistant lit) | `src/shared/data/skills-en.json` (slug → corps anglais). Quand l'interface est en anglais, `tousLesSkills` (`services/contexte.ts`) renvoie les skills intégrés en anglais : c'est ce que la personne lit, ce qui est analysé, et ce qui s'écrit dans ses dossiers. Le slug, la catégorie, l'estimation de taille, les niveaux et les métiers ne changent pas : le conseil est le même dans les deux langues. |

**Règle de sûreté** : dans une réponse, seuls les champs de texte (`CHAMPS_TEXTE` : `name`, `nom`, `description`, `libelle`, `message`, `raison`…) sont traduits. Les identifiants, catégories, chemins et noms saisis par la personne ne le sont jamais : l'interface les renvoie tels quels au processus principal. Les catégories de skills s'affichent traduites dans l'interface (`t(categorie)`), mais gardent leur identifiant français dans les échanges.

## Ce qui n'est PAS traduit

- Le contenu des **skills de la personne** (rédigés avec une IA ou importés) : il reste dans la langue où il a été écrit.
- Un skill déjà installé n'est pas réécrit quand la langue change : il garde sa langue d'origine jusqu'à une réinstallation.
- Les **fichiers écrits sur le disque** : en-tête du fichier partagé de Copilot, petits fichiers README d'orientation de l'arborescence, noms des dossiers créés (`seo/mots-cles`…).
- Les **instructions envoyées à un service d'IA** (« Rédige un skill pour… ») : le service répond dans la langue de la demande de la personne.
- Les **journaux** de l'application (lignes de diagnostic).
- Les noms de projets, de skills ou de connexions saisis ou importés par la personne. Le projet créé au démarrage (« Mon premier projet ») est enregistré en français et s'affiche « My first project » en anglais.
- Les documents de ce dossier `docs/` et `CLAUDE.md`.

## Ajouter ou corriger un texte

1. Écrire le texte en français dans le code, avec `t(...)` côté interface.
2. Ajouter la ligne `"texte français": "English text"` dans `src/shared/data/en.json` (mêmes emplacements `{0}`, `{1}`… ; l'anglais peut en omettre mais pas en inventer).
3. Pour un **nouveau skill intégré**, ajouter aussi son corps anglais dans `src/shared/data/skills-en.json` (même nom, mêmes titres, mêmes lignes de liste : le test le vérifie).
4. `npm test` : `tests/i18n.test.ts` échoue si un texte de l'interface ou un message du processus principal n'a pas de traduction (les rares textes volontairement non traduits sont listés dans ce test, avec la raison).

Un parcours de bout en bout en anglais (`e2e/anglais.spec.ts`) parcourt les écrans et échoue s'il reste des lettres accentuées ou des mots français courants.

## Ce qui n'a pas été vérifié

- Les traductions (interface et corps des 102 skills) ont fait l'objet d'une **relecture par huit relecteurs IA indépendants** (le 15 décembre 2026 : 1 467 textes d'interface et 102 skills, 56 retouches de l'interface et 110 des skills appliquées : calques du français, « answer » pour « répondre à un besoin », « cancel » pour « annuler une installation », termes de droit, de gestion de projet et de finance, orthographe britannique). Aucune personne de langue maternelle anglaise ne les a relues. Les corps ont été traduits fidèlement, ligne à ligne ; les termes de métier (juridique, ressources humaines, finance) n'ont pas été validés par des spécialistes.
- Les exemples propres à la France dans certains skills (RGPD, DPO, « Union européenne », jurisprudence) sont traduits mais pas adaptés à un autre pays.
- Les écrans non couverts par le parcours anglais (rédaction par IA, import et export d'un projet, journal des changements) n'ont été vérifiés que par le test de couverture du dictionnaire, pas à l'écran.
- Le fournisseur de l'IA, les services en ligne et le texte des dépôts GitHub restent dans la langue de leur source.
