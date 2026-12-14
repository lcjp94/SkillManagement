# R2 : le tableau de bord

Date : 14 décembre 2026. Écran « Tableau de bord » : ce que Claude Code a consommé. **Rien n'est lu sans accord.**

## Sources

| À l'écran | Source |
|---|---|
| Jetons, dossiers, modèles, sessions, limites atteintes | `~/.claude/projects/**/*.jsonl` (format **non documenté**) |
| Coût estimé | lignes `cost-state` de ces journaux, écrites par Claude Code ; aucun tarif recopié |
| Quotas 5 h et 7 jours | `plan-usage-history.json` de l'application Claude (non documenté) |
| Ce qui a servi | appels d'outils et marque `attributionSkill` des journaux |
| Ce qui dort | skills et connexions de l'[état des lieux](ETAT-DES-LIEUX.md), sans trace dans la période |

## Règles de calcul

- Une requête est comptée **une fois** : elle occupe plusieurs lignes, et les sessions reprises la recopient dans d'autres fichiers.
- Une session appartient au dossier où elle a commencé.
- Coût : seulement les sessions commencées dans la période, annoncé « au moins », avec le nombre de sessions couvertes.
- Un quota n'est plus affiché quand son relevé est plus vieux que sa fenêtre.
- « Sans trace » ne se juge que sur l'ensemble des dossiers.

## Ce qui est gardé

`mesure.json` dans le dossier de données : chiffres, dates, noms de modèles, dossiers, skills et connexions. **Aucun texte de conversation.** Il survit à la purge des journaux par Claude Code, est limité à 400 jours, et est effacé (copie comprise) quand la personne arrête la mesure.

## Vérifié

- `npm run verifier:mesure`, sur les journaux du poste de développement, contre les totaux que Claude Code écrit lui-même (337 sessions comparables) : par session, médiane **100,0 %**, 10ᵉ centile 99,6 %.
- Recoupement avec `ccusage` 20.1.3, le 14 décembre 2026, sur les mêmes journaux jusqu'à la veille (`claude daily --json --offline`, 21 889 requêtes, 70 jours) : les quatre totaux (nouveaux, relus, mis en cache, produits) sont **identiques au jeton près**, et chaque jour aussi. Les coûts n'ont pas été comparés.
- Quota « 7 jours » : sa remise à zéro dans le relevé concorde avec l'heure officielle (vendredi 8 h UTC). « 5 heures » : cohérent, non confronté directement.
- Tests unitaires (dédoublonnage, périodes, accord, effacement, purge) et parcours de l'application compilée sur de faux journaux : aucun texte à l'écran ni dans l'historique, accessibilité.
- Sur 1,3 Go de journaux : première lecture 4 à 11 s, changement de période 0,4 s.

## Limites

- **Les cumuls officiels diffèrent** : sur quelques longues sessions, le compteur de Claude Code reste figé pendant que les échanges continuent. Au total, le tableau de bord compte environ 12 % de plus que lui sur les jetons relus et produits.
- **Les appels annexes de Claude Code manquent** (titres, résumés) : absents des journaux, ils forment l'essentiel des jetons « nouveaux » officiels (3,9 millions contre 150 000 calculés).
- La discussion dans l'application Claude n'est pas mesurée.
- Ce qu'apportent les extensions n'entre pas dans « Ce qui dort ».
- Le remplissage du contexte (dernier échange) concorde avec l'application à 2 % près ; la fenêtre maximale n'étant pas connue, aucun pourcentage n'est affiché.
- `/usage` ne donne pas de totaux de jetons par période : il ne sert de référence que pour les quotas.
