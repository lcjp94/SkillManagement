# Plan : sources de skills, traçabilité, versions, mises à jour, info-bulle

Demande du 15 décembre 2026 (porteur du projet) : intégrer à la bibliothèque les grandes collections GitHub de skills, avec **traçabilité**, **versions**, **possibilité de mise à jour** et, si possible, une **info-bulle au survol** qui résume le skill.

## Décisions du porteur (15 décembre 2026)

- Ordre : S1 et S4 d'abord, puis S2, puis S3.
- Vérification automatique des mises à jour : **désactivée par défaut** (réglage facultatif, elle ne fait que signaler).
- **Pas** d'étiquette de version sur les 102 skills intégrés.
- Sources par défaut à l'étape S2 : recommandation retenue en l'absence d'avis contraire (ajouter `obra/superpowers` et `mattpocock/skills`, laisser `morluto/rea`).

## Ce qui a été vérifié (API GitHub, 15 décembre 2026)

| Dépôt | Licence déclarée | `SKILL.md` | Remarque |
|---|---|---|---|
| `anthropics/skills` | aucune | 20 | source par défaut |
| `ComposioHQ/awesome-claude-skills` | aucune | 864 | source par défaut |
| `github/awesome-copilot` | MIT | 494 | source par défaut |
| `obra/superpowers` | MIT | 15 | à ajouter (S2) |
| `mattpocock/skills` | MIT | 39 | à ajouter (S2) |
| `morluto/rea` | MIT | 8 | outils de rétro-ingénierie : pas par défaut |
| `BehiSecc/awesome-claude-skills`, `travisvn/awesome-claude-skills`, `hesreallyhim/awesome-claude-code` | aucune, aucune, non précisée | 0 | listes de liens : rien à importer tel quel |

Le nombre d'étoiles ne dit rien de la qualité ni de la sûreté : chaque skill importé passe de toute façon l'analyse de sécurité, à l'aperçu et à l'enregistrement.

## État de départ (avant ce plan)

L'import garde le dépôt, le chemin et l'empreinte du contenu ; la licence est montrée avant l'import ; « Mettre à jour » existe à la main. Manquaient : la version exacte (commit), la date, la licence conservée, toute vérification de mise à jour, et la recherche dépasse 400 fichiers par dépôt (la liste est coupée).

## S1. Traçabilité et versions (données) — FAIT le 15 décembre 2026

- Champs facultatifs sur un skill importé : `sourceCommit` (version exacte du dépôt, 40 caractères), `sourceLicence` (texte, `null` = le dépôt n'en déclare aucune, absent = non relevée), `importeLe`, `misAJourLe`, `sourceVersion` (champ `version` du `SKILL.md`, s'il existe).
- À l'import, la version du dépôt est résolue **d'abord**, puis le fichier est lu **à cette version** : le contenu enregistré correspond exactement à la version notée. Si la version ne peut pas être résolue (limite de requêtes), l'import se fait quand même et affiche « version inconnue ».
- Lien permanent vers le fichier à cette version, calculé (pas stocké).
- Les anciens imports restent valides (champs facultatifs) et affichent « version inconnue ».
- Aucune étiquette sur les skills intégrés (décision).

## S2. Sources — FAIT le 15 décembre 2026

- Libellé, licence vérifiée et date de vérification par source.
- Ajouter `obra/superpowers` et `mattpocock/skills`.
- Lever la limite de 400 fichiers par dépôt.
- Les listes de liens : pas dans cette étape.
- Rien n'est redistribué avec l'application : les skills sont téléchargés sur demande.

## S3. Mises à jour — FAIT le 15 décembre 2026

- Manuel : bouton « Vérifier les mises à jour » ; un appel par dépôt, comparaison de l'empreinte Git du fichier sans le télécharger.
- Par skill : à jour, modifié en amont, supprimé en amont, inaccessible.
- Aperçu avant/après, nouvelle analyse de sécurité, avertissement si la licence change. Rien sans clic.
- Les fichiers déjà installés ne sont pas réécrits seuls ; le projet affiche « à installer ».
- « Revenir à la version précédente » ; « Figer cette version ».
- Automatique : réglage facultatif, désactivé par défaut, signale seulement, silencieux hors connexion.

## S4. Info-bulle au survol — FAIT le 15 décembre 2026

- Composant `InfoBulle` sans nouvelle dépendance : s'ouvre au survol (après un court délai) et au focus clavier, se ferme avec Échap, reste ouverte quand le pointeur passe dessus (WCAG 2.1 AA, critère 1.4.13).
- Contenu : résumé (description raccourcie), parties du skill (titres de son texte), source et version, licence, état « Vérifié / À examiner », poids, date d'import. Calculé sans IA.
- Appliqué à la Bibliothèque, à l'onglet Skills d'un projet et aux résultats de la recherche en ligne.

## S5. Qualité (avec chaque étape)

Textes `t(...)` et `en.json`, tests unitaires et de parcours, aucun texte technique à l'écran, documentation (`docs/IA-ET-SOURCES.md`).

## État d'avancement

- **S1 et S4 faits** (15 décembre 2026) : `src/shared/schemas/catalog.ts` (champs de provenance), `src/main/sources/github.ts` (`Sources.commit`), `src/main/services/enligne.ts` (`lireAvecProvenance`), `src/main/core/skillmd.ts` (`version` de l'en-tête, `titresDuSkill`), `src/renderer/src/ui.tsx` (`InfoBulle`), `src/renderer/src/screens/ResumeSkill.tsx` (contenu), Bibliothèque, onglet Skills d'un projet et résultats en ligne. Tests : `tests/sources.test.ts`, `tests/skillmd.test.ts`, parcours « recherche en ligne ».
- **Non vérifié** : l'import contre le vrai GitHub avec résolution du commit (seul un faux serveur GitHub a servi aux tests ; la forme de la réponse « commits » avec l'en-tête `application/vnd.github.sha` suit la documentation de GitHub mais n'a pas été essayée en vrai). L'info-bulle n'a pas été essayée avec un lecteur d'écran (seulement le contrôle automatique d'accessibilité et le clavier).
- **S2 fait** (15 décembre 2026) : cinq sources par défaut (`src/main/sources/github.ts`), chacune avec sa licence et le jour où elle a été relevée, affichés dans la liste « Où chercher » ; `obra/superpowers` (15 skills) et `mattpocock/skills` (39) ajoutés ; limite de 400 fichiers portée à 5 000, et un dépôt que GitHub ne rend pas en entier est signalé (« La recherche y est partielle ») ; limite de 12 dépôts par recherche portée à 20 (5 par défaut + 10 ajoutés ne tenaient pas) ; la recherche d'un nom avec tiret (« seo-local ») ne trouvait rien : corrigé.
- **Vérifié contre le vrai GitHub** le 15 décembre 2026, avec le code de l'application : les cinq dépôts sont listés en entier (20, 864, 494, 15 et 39 skills, aucun tronqué), les licences relevées correspondent à celles de GitHub, la version de chaque dépôt est résolue (en-tête `application/vnd.github.sha`) et un fichier se lit à une version précise. Un import complet dans l'application n'a pas été fait contre le vrai GitHub.
- **S3 fait** (15 décembre 2026) : `src/main/services/misesajour.ts` (vérification, aperçu, retour en arrière, version figée, vérification à l'ouverture), `src/main/core/diff.ts`, `src/main/core/versions.ts`, `src/renderer/src/screens/MisesAJourSkills.tsx`. Une seule version précédente est gardée. Une copie installée dans une ancienne version est détectée (`skillsEnAncienneVersion`, `services/deploiement.ts`) : le projet affiche « à mettre à jour » et le bouton d'installation la remplace après aperçu ; un fichier modifié à la main n'est pas concerné. Seuls les skills importés ou rédigés sont comparés (un skill intégré change de texte avec la langue de l'interface). Tests : `tests/misesajour.test.ts`, `e2e/mises-a-jour.spec.ts`.
- **Vérifié contre le vrai GitHub** : l'empreinte Git calculée par l'application est identique à celle de GitHub sur 45 fichiers de trois dépôts. Le parcours complet (changement dans le dépôt, mise à jour, réinstallation) n'a été joué qu'avec un faux serveur GitHub. La vérification à l'ouverture est testée au niveau du service, pas en lançant l'application un autre jour.
