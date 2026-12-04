# Magic entre amis — notes pour Claude

Site statique (HTML/CSS/JS sans build) de table Magic en ligne entre amis, en français. Utilisateur francophone :
répondre en français, réponses courtes. README.md = liste détaillée des fonctionnalités (ne le lire qu'au besoin).

## Fichiers
- `js/state.js` : état de partie, `apply(s, pid, action)` (actions, mulligan, historique), placement (`autoPlace`).
- `js/rules.js` : moteur de règles par motifs sur le texte Oracle (`applyEffects`, `castCheck`, `activateCheck`,
  `setTargets`/`targetLegal`, combat `combatDamage`, arrêts auto `shouldAutoPass`). Gros fichier : chercher avec Grep.
- `js/app.js` : interface (salon, partie, menus, lexique `renderLex`). Gros fichier : Grep, ne pas tout lire.
- `js/net.js` (PeerJS), `js/deck.js`, `js/lib.js`, `js/community.js`, `js/ask.js` (onglet Questions → relais Gemini
  `relais/gemini-worker.js`), `js/lexicon.js` + `js/lexicon-smf.js` (lexique, définitions réécrites, pas copiées).

## Tester
- Serveur local : `serve.ps1 -Port 8080` (navigateur intégré sur http://localhost:8080).
- Banc de test : `await import('/tests/setup-lot.js?'+Date.now()); await setupLot([...cartes])`, helpers `H.*`.
- Vérif. syntaxe : `new Function(texte)` sur chaque fichier JS modifié.

## Mettre en ligne (GitHub Pages)
`$u=[Environment]::GetEnvironmentVariable('GITHUB_TOKEN','User'); if ($u) { $env:GITHUB_TOKEN=$u; powershell -NoProfile -ExecutionPolicy Bypass -File "H:\Mon Drive\MTG\mtg-table\deploy.ps1" }`
Ne jamais demander ni utiliser un jeton collé dans la conversation.

## Économie de tokens
- Lire des extraits ciblés (Grep + Read avec offset/limit), jamais app.js / rules.js en entier.
- Tests navigateur seulement pour ce qui touche l'interface ou les règles ; sinon vérif. syntaxe et mise en ligne.
- Mettre à jour README.md en quelques lignes à chaque lot.

## À faire (installation PC maison, prévue le 2026-12-05)
- Créer la variable utilisateur GITHUB_TOKEN avec l'utilisateur (il la saisit lui-même, jamais dans le chat).
- Vérifier la lettre du Google Drive : si ce n'est pas H:, corriger les chemins dans ce fichier et dans .claude\launch.json.
- Puis supprimer cette section.
