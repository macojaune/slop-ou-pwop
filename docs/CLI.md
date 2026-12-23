# CLI d'administration `slop`

La CLI fait tout ce que l'espace /admin permet, sans passer par le site. Elle sert à Marvin
et à ses agents. Elle appelle la route HTTP Convex `POST /admin`, protégée par un jeton.

## Configuration

Deux variables, dans l'environnement ou dans le `.env.local` du dossier d'où on lance
la commande (Bun le charge tout seul) :

```sh
SLOP_API_URL=https://<deploiement>.convex.site   # PROD ou DEV : voir docs/ENVIRONNEMENTS.md
SLOP_ADMIN_TOKEN=<jeton>
```

Le jeton ne quitte jamais la machine de l'utilisateur. Convex garde seulement son
empreinte SHA-256 dans `ADMIN_API_TOKENS_SHA256` (plusieurs empreintes séparées par des
virgules : un jeton par agent ou par machine, révocable séparément). Sans empreinte
configurée, l'API reste fermée.

Créer un jeton et l'autoriser :

```sh
TOKEN=$(openssl rand -hex 32)
HASH=$(printf %s "$TOKEN" | shasum -a 256 | cut -d' ' -f1)
bunx convex env set ADMIN_API_TOKENS_SHA256 "<empreintes existantes>,$HASH"
```

Pour révoquer, retirer l'empreinte de la liste. `createdBy` des visuels créés indique
`cli:<8 premiers caractères de l'empreinte>`.

## Commandes

```sh
bun run slop --help
bun run slop whoami
bun run slop taxonomy
bun run slop queue
bun run slop visuals --status published
bun run slop status <visualId> hidden        # published | hidden | removed (définitif)
bun run slop reject <submissionId>
bun run slop close <requestId>
```

Toutes les sorties sont en JSON. Le code de sortie est non nul en cas d'erreur.

## Publier un visuel trouvé sur Instagram ou Facebook

1. Récupérer l'image d'origine du post (meilleure résolution, sans interface autour :
   pas de flèches de carrousel ni de bandeau). PNG, JPEG ou WebP, 15 Mo max.
2. Relever le nom du commerce, son crédit affiché tel quel (`@compte` Instagram, ou le
   domaine du site, ou le nom de la page Facebook), le lien du post et sa
   date de publication.
3. Vérifier avec `--dry-run`, puis publier :

```sh
bun run slop add ./visuel.jpg \
  --business "Nom du commerce" --handle "@compte" \
  --source "https://www.instagram.com/p/XXXX/" --date 2026-12-10 \
  --sector Resto --occasion Noël --territory Guadeloupe --type "Post Insta" \
  --text "Texte principal du visuel" --dry-run
```

`<image>` peut aussi être une URL https directe vers l'image. La CLI refuse un second
visuel avec le même lien source, sauf `--allow-same-source` (carrousel).

Le site ne juge pas : pas de verdict, pas de commentaire dans `--text`, seulement ce qui
est écrit sur le visuel. Chaque visuel est crédité et lié. Il est retiré sur demande.

## Proposition du public

`bun run slop publish <submissionId> <image> [mêmes options sans --source]` publie une
proposition en attente. Son lien source est celui de la proposition.

Pour une proposition avec image, omettre le fichier pour reprendre le fichier privé.
La CLI le lit via POST /admin (opération `preview`, réponse binaire authentifiée).
Fournir `--source https://…` si le lien manque ou doit être corrigé. Le crédit reste obligatoire.
Le fichier privé est supprimé à la publication ou au rejet. `--dry-run` fonctionne aussi
avec reject, close et status.

## Newsletter

`bun run slop newsletter` donne les inscrits, la configuration et les envois en attente.
Définir CLERK_SECRET_KEY puis BREVO_API_KEY et BREVO_LIST_ID sur Convex.
`bun run slop newsletter-retry --dry-run` contrôle la file puis, sans le drapeau,
programme jusqu’à 100 synchronisations. Même opération dans la modération.

## ZIKAK

Désactivé par défaut, actif en DEV et en PROD. Aucun rattrapage des votes antérieurs à l’activation.
Les comptes antérieurs reçoivent leur bonus d’inscription, une seule fois, avec
`bunx convex run zikak:creditAccounts '{"dryRun": true}'` puis `false` (`--prod` pour la PROD).
Vérifier la cible, la base et ZIKAK_INTEGRATION_ENVIRONMENT=dev côté API ZIKAK.
Ajouter dans le tableau ZIKAK_INTEGRATION_CLIENTS, en conservant Scolo, un objet
avec application_id `slop-ou-pwop-dev` et environment `dev`, ou `slop-ou-pwop-prod`
et `prod`, et un token dédié
(aléatoire, 32 octets minimum en hex ou base64url, transmis en privé). Redémarrer
l’API et vérifier son état. Ne jamais réutiliser le jeton métier ou celui de Scolo.

Sur le Convex visé (`--prod` pour la PROD), définir CLERK_SECRET_KEY, ZIKAK_API_ORIGIN (origine HTTPS seule)
et ZIKAK_INTEGRATION_TOKEN. Activer ensuite ZIKAK_SYNC_ENABLED=true.
Chaque nouveau compte Slop ou Pwòp reçoit 5 ZIKAK une seule fois, indépendamment
des bonus des autres projets. Chaque tranche de 10 votes uniques finalisés rapporte
1 ZIKAK supplémentaire, sans plafond ni remise à zéro. Seules les inscriptions et
les votes effectués pendant l’activation comptent. Les références sont immuables,
liées au sujet Clerk pour l’inscription et au vote qui franchit le palier pour le bonus.
`bun run slop zikak` indique si la configuration locale au serveur est complète
(`configured`), si la synchronisation est active (`enabled`), les états et le barème.
Le contrôle de configuration ne contacte pas ZIKAK. Les erreurs temporaires sont
reprises avec lecture préalable du reçu. Examiner les rapprochements en attente
dans ZIKAK et corriger les erreurs bloquantes avant `bun run slop zikak-retry --dry-run`
puis sans le drapeau (100 mouvements maximum). Ne pas changer les références.

## Retraits et visuels

`bun run slop hide-close <requestId> [--dry-run]` masque le visuel et clôt la demande
en une transaction (POST /admin, op close, args id et hide=true). Pour clore sans suite,
utiliser close. Pour annuler un masquage, utiliser status avec published.
La sortie visuals contient les compteurs, le lien et le statut. Filtrer avec --status
et rechercher dans la sortie JSON sur businessName, accountHandle ou text.
Exemple de recherche combinée dans la CLI : `bun run slop visuals --status published --search Noël`.
