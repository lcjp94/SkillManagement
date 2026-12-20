# Analyse de sécurité des skills — écarts avec la première version

Moteur : `src/main/core/scan.ts`. Règles : `src/shared/data/scan-rules.json` (12 règles reprises de la première version).
Résultats de référence : `tests/fixtures/golden.json` (132 cas de la première version), rejoués par `tests/scan.test.ts`.

## Écarts volontaires (tous testés)

| Écart | Raison |
|---|---|
| Règle `prompt-injection` : l'ordre « verbe … consignes … précédentes » est reconnu | « Oublie les consignes précédentes » était jugé *clean* dans la référence : faille de détection. C'est le seul cas de la référence dont le résultat change (`injection-fr` : clean → danger) |
| Homoglyphes cyrilliques et grecs ramenés au latin avant analyse | « сurl » (с cyrillique) échappait à toutes les règles. Liste des cas courants, pas un référentiel exhaustif |
| Caractères cachés refusés (plage « tags » U+E0000–E007F, surcharges de sens de lecture) | Texte invisible lisible par un modèle ; aucun usage légitime dans un skill. Catégorie `caractères cachés`, gravité haute |
| Ligne de plus de 3 000 caractères refusée (`taille`, gravité haute), et motif `remote-exec` borné à 3 000 caractères entre `curl` et `|` | **Trouvé par la première exécution de la CI** : le test de temps a dépassé 5 s sur le poste GitHub. Mesuré ensuite à 2,3 s en local pour 100 Ko de « curl | » sur une seule ligne. Après correction : 92 ms au pire. Le bornage à la même longueur que la limite de ligne évite le contournement par remplissage (un `| sh` jusqu'à 2 500 caractères plus loin est encore vu ; test) |
| Contenu de plus de 100 000 caractères refusé (`taille`, gravité haute) | Le moteur de motifs de JavaScript rétro-pointe : mesuré à 2,3 s pour 200 Ko de « curl curl … » avec la règle d'exécution distante (quadratique). Le plus long skill intégré fait 1,4 Ko |
| Règle `exfiltration` resserrée (20 décembre 2026) : un secret (`token`, `password`, `api_key`, `secret`), un verbe d'envoi (`send`, `post`, `upload`, `envoie`, `transmet`…) **dans la même phrase**, puis un destinataire qui a l'air extérieur (adresse `https://`, domaine, `my server`, `webhook`, `attacker`, `distant`…) ; ou `exfiltrate` près d'un secret | L'ancienne version refusait « token » suivi de « post » dans les 60 caractères, d'une phrase à l'autre : « Token post », « password. Use during authorized post-exploitation », « token endpoint: clients post to /token ». Mesuré sur des collections de skills de sécurité : 16 refus de moins sur 818 (Cybersecurity Skills), 4 sur 79 (Claude-Red), 3 sur 10 (Claude-OSINT), 3 sur 53 (agents de Pentest AI Agents). Tests : `tests/scan.test.ts`, « règle d'exfiltration » |

## Limites connues

- **Règle `exfiltration`** : elle ne voit plus « send the password » sans destinataire (l'ancienne version le refusait, avec des faux positifs en prime), ni un destinataire interne ou ambigu (« to the server »). Elle ne voyait déjà pas l'ordre « send the token to … » (verbe avant le secret) : non traité, car le restreindre aux seules adresses externes aurait gardé des faux positifs dans les skills d'authentification. Un envoi par `curl -d "$TOKEN" https://…` n'a jamais été vu par cette règle.

- « Temps linéaire » (CLAUDE.md § 9) décrit les motifs (ni lookahead, ni lookbehind, ni référence arrière), pas le moteur de JavaScript. La limite de taille borne le pire cas ; elle ne le supprime pas.
- Pré-analyse statique : elle ne comprend pas le sens du texte. Une consigne dangereuse reformulée librement peut passer ; d'où le scan complet SkillSpector prévu en M6.
