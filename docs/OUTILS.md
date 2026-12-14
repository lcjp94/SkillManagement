# R5 : les outils de l'ordinateur

Date : 14 décembre 2026. Dans « État des lieux » : ajouter un outil, et retirer ceux que l'application a installés.

## Comment

| Action | Voie `winget` (source de Microsoft) | Voie `npm` |
|---|---|---|
| Présence | la commande existe **ou** `winget list --id` le connaît | la commande existe **ou** `npm ls --global` le connaît |
| Installer | `winget install --id … --exact --source winget` | `npm install --global paquet@version` |
| Vérifier | version relue, puis `outil --version` | version relue, puis le programme lancé par Node |
| Retirer | `winget uninstall --id …` | `npm uninstall --global` |

## La liste

`src/shared/data/outils.json` : Git, GitHub (`gh`), Node.js, Python 3.14, uv, jq, ripgrep, Pandoc (par `winget`) ; Netlify et Vercel (par `npm`, à la version exacte). Les identifiants ont été confrontés à la source de Microsoft et à npm le 14 décembre 2026.

Les outils `winget` ne sont pas épinglés à une version : figer Git ou Node.js ferait installer des versions sans leurs correctifs de sécurité.

À revoir avant chaque version : versions de Netlify et Vercel, identifiant de Python.

## Rien de préexistant n'est retiré

- Un outil déjà là, par l'un des deux contrôles, n'est ni installé ni noté : il n'aura jamais de bouton « Retirer ».
- Si la présence ne peut pas être vérifiée, rien n'est installé ni retiré.
- N'est retiré que ce qui a la version installée par l'application et le même programme sur le disque. Mis à jour ou réinstallé depuis : laissé, avec la façon de le retirer depuis Windows.
- Installation interrompue (application fermée au milieu) : l'outil n'est jamais retiré.
- Node.js posé par l'application ne se retire qu'après les outils posés avec lui.
- Le retrait demande une confirmation.

Le `PATH` est relu dans le registre à chaque relevé : un outil installé pendant que l'application est ouverte est vu. La lecture passe par PowerShell (`src/main/fs/path-windows.ts`) : `reg.exe` abîme les accents (constaté).

## Vérifié

- `npm run essai:claude` (77 sur 77) : installation, lancement, refus d'un déjà présent et retrait avec le vrai `npm`, dans un préfixe jetable et sans réseau ; `winget` interrogé **en lecture seule** pour chaque fiche.
- Parcours de l'application compilée avec un faux `winget` : accord, installation, confirmation, retrait, accessibilité.
- Avec le vrai `winget`, le 14 décembre 2026, avec l'accord de la personne (`npm run essai:winget -- --installer`) : `jq` 1.8.2 installé, lancé, retiré ; aucun logiciel d'avant disparu ni changé, aucun resté en plus.

## La trace dans le `PATH`

À l'installation de `jq` (programme « portable »), `winget` 1.30 a ajouté le dossier du programme au `PATH` personnel, et l'y a laissé au retrait (constaté le 14 décembre 2026 ; non vérifié pour les autres outils).

L'application note donc les dossiers ajoutés au `PATH` personnel pendant son installation, et les retire avec l'outil, à deux conditions : l'entrée figure parmi ces ajouts, et le dossier n'existe plus. Au moindre doute (PATH illisible, variable inconnue, accès refusé), l'entrée reste. Les autres entrées, leur ordre et le type de la valeur ne changent pas. Le `PATH` de l'ordinateur entier n'est jamais modifié.

Éprouvé avec les vrais scripts sur une clé de registre jetable (`tests/outils.test.ts`), puis sur le `PATH` réel pour enlever la trace de l'essai, avec l'accord de la personne. L'enchaînement complet installation puis retrait avec le vrai `winget` n'a pas été rejoué depuis.

## Non vérifié

- Par `winget`, seul `jq` a été installé ; aucune autre fiche.
- Un installateur qui demande une autorisation de Windows (Git, `gh`, Node.js, Pandoc).
- Netlify et Vercel n'ont jamais été téléchargés ni lancés.

## Limites

- Les composants qu'un installateur ajoute de son côté (par exemple les bibliothèques Visual C++) restent après le retrait.
- Les réglages d'un outil et la liaison avec un compte restent aussi ; la liaison se fait et se défait par la personne.
- Retirer Node.js n'enlève pas les paquets que vous avez installés vous-même avec lui.
