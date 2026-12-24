# Slop ou Pwòp

Jeu de vote par compte Clerk sur les visuels commerciaux en Guadeloupe et Martinique.
Les résultats expriment les avis de la foule. [Passation](docs/HANDOFF.md) et
[maquette](docs/maquette-v5.html).

## Installation

Bun 1.4 et Node 22.15+ ou 24. Installer avec `bun install --frozen-lockfile`.
Copier les trois variables locales de [.env.example](.env.example) dans `.env.local`.
Les variables VITE sont publiques. Les deux variables Umami sont facultatives.
Voir [la mesure d'audience](docs/AUDIENCE.md). Les paramètres serveur restent chez Convex.

1. Après autorisation de déployer le backend, lancer `bunx convex dev` et choisir un projet
   Convex Cloud dédié. Confirmer la cible personnelle DEV. Cette commande synchronise les
   fonctions, le schéma et les composants et génère les liaisons Convex. Vérifier que
   VITE_CONVEX_URL correspond à cette cible. Le code utilise les types du schéma et des
   modules directement pour permettre les contrôles hors connexion.
2. Créer une application Clerk. Activer l’intégration Convex, configurer le jeton
   pour l’audience `convex` avec la claim `role` issue de `{{user.public_metadata.role}}`.
   Attribuer `{"role":"admin"}` dans les métadonnées publiques de l’administrateur via
   le tableau de bord uniquement. Renseigner la clé publiable dans Vite et l’URL issuer
   dans CLERK_JWT_ISSUER_DOMAIN côté Convex. Accès par /admin.
3. Préparer un bucket R2 dédié par environnement, son domaine public et un jeton S3
   lecture/écriture d’objets limité au bucket. Définir les cinq variables R2 dans Convex.
   Autoriser par CORS le PUT et Content-Type depuis les origines exactes du site et de
   développement (par défaut http://localhost:5173). Signatures valables cinq minutes.
4. Lancer `bun run dev` à côté du CLI Convex. Vérifier un vote dans deux onglets,
   une proposition, la publication après connexion admin et le retrait. Le masquage
   est réversible. La suppression est logique et définitive dans la galerie. Les votes
   et le fichier R2 restent conservés. Une URL R2 déjà connue reste accessible.

## CLI d'administration

`bun run slop --help`. La CLI couvre toutes les opérations de /admin via un jeton :
voir [docs/CLI.md](docs/CLI.md). Toute nouvelle opération d'admin s'ajoute à la fois
dans /admin et dans la CLI.

## Données fictives

Seulement sur DEV, définir SEED_DEV_URL côté Convex avec l’URL exacte du déploiement
de développement. Exécuter `bun seed/run.mjs` depuis la racine avec CONVEX_DEPLOYMENT
de forme dev:nom. Le script force la cible CLI dev et refuse les clés de déploiement.
Il signe et envoie les 16 PNG via R2, puis ajoute les visuels absents et 100 votes
agrégés fictifs par visuel. Une relance remplace les mêmes objets sans doubler les
compteurs. Retirer SEED_DEV_URL après import. Pour retirer les fixtures, leurs votes et
leurs compteurs : `bunx convex run fixtures:purge` avec la même garde SEED_DEV_URL. Aucun lien réel pour ces comptes fictifs.
Pour régénérer les exports, lancer `bunx playwright install chromium --only-shell`
puis `node seed/capture.mjs`.

## Aperçu de partage et icônes

`bun scripts/apercu.mjs` régénère `public/partage.png`, le favicon et les icônes (Chromium de
Playwright requis). Si l'image change, augmenter `?v=` dans `src/routes/__root.tsx`.

## Contrôles et hébergement

```sh
bun run typecheck
bun run check
bun run test
bun run build
node .output/server/index.mjs
```

Vitest et convex-test exercent les fonctions et leurs composants en mémoire. La recette
connectée exige les vrais services. Le Dockerfile compile TanStack Start avec Nitro pour
Node, écoute sur 3000 et attend les variables VITE comme arguments de build. Develop (DEV) et main
(PROD) ont chacun leur app, leur base Convex et leur domaine : voir
[docs/ENVIRONNEMENTS.md](docs/ENVIRONNEMENTS.md). Le build ne publie aucune fonction Convex. Ne jamais configurer SEED_DEV_URL en production.

Pour le test connecté, réserver un DEV contenant uniquement les 16 fixtures, lancer
`bun run dev` sur localhost:5173, puis `bun seed/verify.mjs`. Deux contextes Chromium
indépendants enregistrent six votes réels de test et vérifient le compteur distant
et la hauteur du jeu. Ces votes restent en DEV. Ne pas exécuter sur un jeu de données réel.

## Comptes et modération

La galerie et les résultats sont publics. Un compte Clerk est requis pour voter et
proposer. Les anciens votes anonymes restent dans les totaux. Les images proposées
restent privées dans Convex jusqu’au rejet ou à la publication sur R2. Pour les
consentements et les points, consulter [la configuration serveur](docs/CLI.md).
Le scénario historique de vote anonyme dans le script de vérification du seed
est antérieur à la connexion obligatoire. Ne pas l'utiliser comme recette connectée.
