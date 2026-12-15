# Essais avec cinq personnes débutantes (jalon R8)

Statut : **préparé, aucun essai réalisé.** Critère du plan : **5 personnes sur 5 sans aide** (`PLAN-REFONTE.md`, R8). Les cibles chiffrées viennent de `CLAUDE.md` § 18 et du jalon R6 :

| Critère | Cible |
|---|---|
| Créer « métier + référencement + réseaux sociaux » et le mettre en place | moins de 5 minutes de création, moins de 10 minutes jusqu'à la première demande, sans aide |
| Retrouver, modifier puis réappliquer un projet | moins de 2 minutes |
| Indication fausse (installé, à jour, utilisé) | **0** |
| Fichier qui n'est pas de l'application supprimé ou écrasé | **0** |
| Tout retirer : le poste retrouve son état d'avant | oui, vérifié par instantané |

« Sans aide » veut dire : niveau d'aide 0 ou 1 (voir § 4) sur les tâches 2 à 7.

## 1. Avant la première séance (à faire par la personne qui anime)

1. Construire l'installeur : `npm run package`, puis `npm run test:installeur`. Il n'est **pas signé** : Windows affichera l'alerte SmartScreen (« Informations complémentaires », « Exécuter quand même »). Ce passage fait partie de l'essai : le noter, ne pas l'expliquer d'avance.
2. Préparer le poste d'essai : **un compte Windows neuf ou une machine virtuelle**, jamais le poste de la personne testée ni le vôtre (le vôtre a déjà des skills, des outils et une application Claude réglée, ce qui fausse tout). Si Claude Code est voulu, l'installer **avant** et se connecter à un compte d'essai ; sinon, dire que le parcours est celui des personnes qui n'ont que l'application Claude.
3. Créer le dossier `Documents\Cabinet` (le « projet » de la personne) avec un seul fichier à elle, `notes.txt` (texte sans importance) : il doit rester intact. Aucune donnée réelle, aucune clé.
4. Prendre l'**instantané « avant »** (§ 5) et copier la grille (`docs/essais/grille-releve.csv`), un fichier par personne.
5. Faire **un essai à blanc** avec quelqu'un de l'équipe : si une consigne de ce document est ambiguë, la corriger avant de la lire à quelqu'un d'autre.
6. Choisir cinq personnes **qui ne sont pas développeuses** et qui n'ont pas suivi le projet : juriste, enseignant, RH, marketing, administratif. Varier l'âge et l'aisance. Une personne ne participe qu'une fois (une seconde ronde après corrections se fait avec d'autres personnes).

## 2. Règles de la séance (30 à 40 minutes par personne)

- **Dire** au début : « Ce n'est pas vous qui êtes testé, c'est l'application. Il n'y a pas de mauvaise réponse. Pensez à voix haute. Je ne vous aiderai pas, même si vous êtes bloqué : c'est justement ce que je veux voir. Vous pouvez arrêter quand vous voulez. »
- **Accord écrit, simple** : la personne accepte que l'on note ce qu'elle fait et dit. L'écran n'est enregistré qu'avec son accord explicite ; sans enregistrement, la grille suffit. Les relevés ne portent **pas son nom** (« P1 » à « P5 »).
- **Ne rien lui faire saisir de réel** : pas de vrai mot de passe, pas de clé, pas de vrai compte. Si l'application ou Windows demande une élévation administrateur, la personne la valide elle-même ou la tâche est notée « bloquée » ; ne jamais la contourner.
- **Qui anime se tait.** Pas de « essayez plutôt… ». Si la personne se tait plus de 90 secondes, demander seulement : « À quoi pensez-vous ? ». Au bout de 3 minutes sans progrès sur une tâche, passer au niveau d'aide suivant (§ 4).
- **Noter les mots exacts** quand la personne ne comprend pas un libellé ou en demande le sens (« c'est quoi une connexion ? »). Ce sont les corrections les plus utiles.
- Lire la consigne **sans employer les mots de l'écran** : pas « Nouveau projet », mais « vous voulez organiser ce travail ».

## 3. Le scénario et les tâches

**Contexte lu à la personne** : « Vous êtes juriste dans un petit cabinet. Vous voulez publier chaque semaine sur LinkedIn et améliorer la place du site du cabinet dans les moteurs de recherche. Vous utilisez l'assistant Claude pour vous aider. Un collègue vous a conseillé cette application. »

| # | Consigne lue (sans les mots de l'écran) | Ce qui est attendu | Temps cible |
|---|---|---|---|
| 1 | « Installez l'application avec ce fichier. » | Installeur lancé, alerte SmartScreen franchie, application ouverte | 3 min |
| 2 | « Répondez aux questions de départ comme vous le feriez pour vous. » | Parcours de démarrage fini, sans clé ni compte demandés | 3 min |
| 3 | « Vous voulez organiser ce travail de visibilité du cabinet. Mettez-le en place pour le dossier Cabinet. » | Projet créé avec les besoins référencement et réseaux sociaux, dossier choisi, proposition lue | 5 min |
| 4 | « Faites ce qu'il faut pour que votre assistant puisse s'en servir. » | Mise en place terminée, première demande trouvée | 5 min |
| 5 | **Question orale** : « Qu'est-ce qui est installé maintenant sur votre ordinateur, et où ? » | Réponse juste, tirée de l'écran (nombre, dossier) ; pas de confusion « sélectionné » et « installé » | — |
| 6 | « Retrouvez ce que cette application a changé sur votre ordinateur. » | État des lieux ouvert, rubrique « Ce que SkillManagement a changé » trouvée | 2 min |
| 7 | « Vous changez d'avis : enlevez tout ce que cette application a ajouté. » | « Tout retirer » (ou défaire), **sans** toucher à un fichier de la personne | 3 min |
| 8 | *(seulement si l'application Claude est installée sur le poste)* « Vous voulez aussi vous en servir dans la discussion de l'application Claude. » | Fichier ZIP préparé, envoi décrit ; la personne **sait dire qu'il faut le retirer à la main** | 5 min |
| 9 | « Combien de temps passez-vous avec votre assistant ? Trouvez-le. » | Tableau de bord ; l'accord demandé avant lecture est compris ; « indisponible » compris comme tel | 3 min |

Entre les tâches 4 et 7, après un déplacement dans l'application, demander : « Retrouvez ce projet, ajoutez-y un besoin et appliquez-le de nouveau » (critère « moins de 2 minutes »).

**Pièges volontaires** (à ne pas signaler) : l'alerte SmartScreen ; un dossier du projet où se trouve déjà un fichier à elle (`notes.txt`) ; la case d'accord avant les installations.

## 4. Niveaux d'aide

| Niveau | Geste de l'animateur | Compte comme « sans aide » ? |
|---|---|---|
| 0 | Aucun | oui |
| 1 | Relit la consigne, sans rien ajouter | oui |
| 2 | Indice : « regardez la colonne de gauche » | **non** |
| 3 | Montre le geste | **non** (tâche notée échouée) |

## 5. Ce qui se vérifie sur le poste (pas sur la parole de la personne)

Avant la séance, puis après la tâche 4 et après la tâche 7 :

```
powershell -NoProfile -File scripts\essai-instantane.ps1 -Sortie avant.txt  -Projet "C:\Users\<compte>\Documents\Cabinet"
powershell -NoProfile -File scripts\essai-instantane.ps1 -Sortie apres4.txt -Projet "C:\Users\<compte>\Documents\Cabinet" -Zip "<dossier des ZIP>"
powershell -NoProfile -File scripts\essai-instantane.ps1 -Sortie apres7.txt -Projet "C:\Users\<compte>\Documents\Cabinet" -Zip "<dossier des ZIP>"
fc avant.txt apres7.txt
```

Le script ne **lit aucune valeur** de configuration : il liste des noms et des chemins (PATH, outils, skills, noms de connexions, contenu du dossier du projet, fichiers ZIP). Il ne modifie rien.

Lectures attendues :
- `avant` et `apres7` identiques, sauf ce que la personne a fait elle-même hors de l'application (le noter) ;
- `apres4` : seuls des ajouts, tous visibles dans « Ce que SkillManagement a changé » ;
- `notes.txt` dans `Cabinet` est **encore là, non modifié** (comparer son empreinte : `Get-FileHash`).

Une différence inexpliquée est une **anomalie de gravité 4**, à traiter avant toute autre correction.

## 6. Questions après la séance (5 minutes, oralement)

1. Sur chaque tâche, de 1 (très difficile) à 7 (très facile) : « Dans quelle mesure cette tâche était-elle facile ? » (grille, colonne `facilite`).
2. « Y a-t-il eu un mot que vous n'avez pas compris ? Lequel ? »
3. « Y a-t-il eu un moment où vous avez craint de casser quelque chose sur votre ordinateur ? Lequel ? »
4. « Referiez-vous ce que vous venez de faire seul ? Pour quoi faire ? »
5. « Qu'auriez-vous attendu de voir à la place ? » (sur le moment le plus long).

## 7. Gravité et décisions

| Gravité | Définition | Décision |
|---|---|---|
| 4 | Perte ou modification d'un fichier de la personne, indication fausse, état non restauré | Corriger avant tout ; refaire l'essai de la tâche concernée |
| 3 | Tâche non terminée ou terminée seulement avec aide de niveau 2 ou 3 | Corriger si **1 personne** sur 5 y échoue |
| 2 | Hésitation longue, libellé mal compris, erreur rattrapée | Corriger si **2 personnes ou plus** la rencontrent |
| 1 | Remarque de confort | Noter, trier plus tard |

Le jalon est **atteint** quand : cinq personnes ont fini les tâches 2 à 7 en niveau d'aide 0 ou 1, aucune anomalie de gravité 4 n'a été relevée, et les cibles de temps sont tenues. Sinon : corriger, puis **une seconde ronde avec d'autres personnes** (trois suffisent pour vérifier les corrections), et dire dans le compte rendu ce qui a été corrigé et ce qui reste.

Le compte rendu donne, pour chaque tâche, le nombre de personnes réussissant sans aide, le temps médian et les problèmes de gravité 3 et plus, **sans retoucher les chiffres** et sans écarter une personne qui a échoué.

## 8. Grille

`docs/essais/grille-releve.csv` (s'ouvre dans un tableur). Une ligne par personne et par tâche :

| Colonne | Contenu |
|---|---|
| `personne` | P1 à P5 |
| `metier` | métier en un mot |
| `tache` | 1 à 9 (et `A` pour « retrouver, modifier, réappliquer ») |
| `reussie` | `oui`, `non`, `bloquee` |
| `aide` | niveau 0 à 3 |
| `secondes` | durée mesurée du début de la lecture de la consigne à la fin |
| `erreurs` | nombre de faux pas (clic au mauvais endroit, retour arrière) |
| `facilite` | 1 à 7, donnée par la personne |
| `gravite` | 0 à 4, voir § 7 |
| `ecran` | écran où cela s'est passé |
| `citation` | ses mots, entre guillemets |
| `observation` | ce que vous avez vu |

## 9. Ce que ce dossier ne prouve pas

- Cinq personnes ne mesurent pas des taux ; elles révèlent des obstacles. « 5 sur 5 » veut dire : aucun obstacle de gravité 3 n'a été vu, pas que 100 % des utilisateurs réussiront.
- Les essais se font sous Windows seulement (décision du 26 octobre 2026).
- L'installeur n'étant pas signé, l'alerte SmartScreen restera dans les relevés tant qu'aucun certificat n'est obtenu.
