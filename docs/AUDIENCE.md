# Mesure d'audience

Dans Coolify, fournir les deux arguments publics au build puis redéployer le front.
Sans l'un des deux, le site ne charge aucun script de mesure.

```dotenv
VITE_UMAMI_SCRIPT_URL=https://analytics.macojaune.com/script.js
VITE_UMAMI_WEBSITE_ID=309ff430-dd4a-4a5a-828a-eaa1a1bfc89a
```

Le script envoie à `https://analytics.macojaune.com/api/send`. Dans Umami, filtrer le site
par hôte exact, `dev-slop.marvinl.com` pour DEV ou `slop.marvinl.com` pour PROD.

| Mesure | Déclenchement et propriétés |
| --- | --- |
| Page vue | Une par arrivée ou changement de chemin public, `/`, `/confidentialite` ou `/404` pour toutes les pages introuvables. |
| `first_image` | Première carte du jeu chargée et visible à 25 % dans l'onglet actif, une fois par session d'onglet. |
| `vote` | Après succès de Convex. `ai` vaut `yes`, `no` ou `unsure`. `verdict` vaut `slop`, `pwop` ou `none` pour Non. |
| `vote_milestone` | `count` à 1, 5, 10 et 25 votes confirmés dans la session d'onglet, rechargements inclus. |
| `zikak_view` | Total positif confirmé visible à 25 % dans l'onglet actif. Une fois par affichage du jeu puis à chaque changement de total visible. Aucun montant ni identifiant. |
| `share` | `method` vaut `native` quand le partage système aboutit ou `copy` quand le lien est copié dans le presse-papiers. Aucune mesure en cas d'annulation ou de copie manuelle. |
| `explanation_view` | Section « Comment ça marche » visible à 25 %, une fois par affichage de l'accueil. |
| `auth_start` | Envoi du formulaire ou départ chez un fournisseur. `method` vaut `email` ou `sso` pour tous les événements de compte. |
| `signup_start`, `signup_complete`, `login` | Inscription identifiée par Clerk, puis inscription finalisée ou connexion réussie à un compte existant. En SSO, la distinction est connue au retour. Aucune session restaurée ne compte comme connexion. |
| `image_zoom` | Ouverture en plein écran, `from` vaut `game` ou `gallery`. |
| `proposal` | Une par proposition reçue en modération, même en cas d'envoi partiel. `kind` vaut `link`, `image` ou `both`. |
| `outbound` | Clic sur un lien externe. `destination` vaut `macomisyon`, `macojaune`, `source`, `projects`, `privacy_form` ou `cnil`. |
| `play_error` | Échec bloquant, `step` vaut `load`, `image`, `auth` ou `vote`. |

Le suivi automatique est désactivé. Les changements de recherche, filtre, tri, pagination et
ancre ne comptent pas comme pages. Pas de mesure sur l'admin ni sur le retour OAuth. Aucun titre,
texte libre, identifiant utilisateur, URL source, paramètre ou message d'erreur n'est envoyé.
Le [collecteur Umami 3.0.3](https://github.com/umami-software/umami/blob/v3.0.3/src/app/api/send/route.ts#L108-L155)
déduit du trafic HTTP le navigateur, le système, l'appareil et la localisation approximative.
La session d'onglet du jeu est distincte de la visite calculée par Umami.
Le choix newsletter reste indépendant. Do Not Track, Global Privacy Control et `umami.disabled`
désactivent la mesure.

Le total ZIKAK affiché additionne les crédits confirmés de ce jeu. Un vote seul ne prouve pas un
gain. Le partage utilise la racine du domaine courant, sans filtre, recherche ou donnée de compte.
