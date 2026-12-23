# Environnements

Deux environnements, sans DEMO. Depuis le 19 décembre 2026, le site public est la PROD.

| | PROD | DEV |
|---|---|---|
| Branche | `main` | `develop` |
| Site | https://slop.marvinl.com | https://dev-slop.marvinl.com |
| App Coolify | `slop-ou-pwop` | `slop-ou-pwop-dev` |
| Convex | `small-boar-297` (déploiement prod du projet) | `quaint-terrier-362` (déploiement dev) |
| API admin (`SLOP_API_URL`) | https://small-boar-297.convex.site | https://quaint-terrier-362.convex.site |
| Clerk | instance production, domaine `slop.marvinl.com` (`clerk.slop.marvinl.com`) | instance development |
| Google OAuth | client du projet GCP `slop-ou-pwop` | identifiants partagés de Clerk |
| Apple OAuth | Services ID `com.marvinl.slop.web`, équipe Apple perso de Marvin | identifiants partagés de Clerk |
| Images R2 | bucket `slop-ou-pwop-dev-media`, encore partagé avec DEV | même bucket |
| ZIKAK | actif depuis le 23/12/2026, client `slop-ou-pwop-prod` | client `slop-ou-pwop-dev` |

Chaque push sur la branche redéploie le front de l'app Coolify correspondante. Les
fonctions Convex ne sont pas publiées par le build : il faut les pousser à la main.

## Publier les fonctions Convex

- DEV : depuis un checkout propre de `develop`, `bunx convex dev --once`.
- PROD : depuis un checkout propre de `main` (sans fichier non suivi dans `convex/`),
  `bunx convex deploy -y`. Toujours après la fusion dans `main`, jamais depuis une branche.

`convex dev` réécrit `AGENTS.md` et crée `CLAUDE.md` : restaurer le premier et supprimer
le second avant tout commit.

## Mise en production

1. PR normale `develop` → `main`, sur autorisation de Marvin.
2. `bunx convex deploy -y` depuis `main` si des fonctions ou le schéma ont changé.
3. Attendre la fin du déploiement Coolify de `slop-ou-pwop`, vérifier le commit servi et
   le parcours concerné sur https://slop.marvinl.com.

Les deux environnements écrivent dans la même instance ZIKAK (`api-zikak-dev.marvinl.com`) :
malgré son nom, elle porte les vraies données et deviendra la PROD de ZIKAK.

Les variables Convex PROD reprennent celles de DEV, sauf le jeton ZIKAK et les variables propres
à chaque instance Clerk. Ne jamais copier des données DEV vers la PROD.

`auth.config.ts` lit `CLERK_JWT_ISSUER_DOMAIN` au moment de la publication : après un
changement de cette variable, republier les fonctions (`bunx convex deploy -y` en PROD).
La clé publique Clerk (`VITE_CLERK_PUBLISHABLE_KEY`) est lue au build : la changer dans
Coolify demande un redéploiement de l'app.

Le rôle admin se pose dans `public_metadata.role = "admin"` de l'utilisateur Clerk de
l'environnement visé. Les comptes ne passent pas d'une instance Clerk à l'autre.
