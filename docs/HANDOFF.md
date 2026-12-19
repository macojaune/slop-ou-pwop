# Slop ou Pwòp : passation du projet

Ce document briefe l'agent qui initialise et construit la première version. Il complète tes consignes globales (`~/.codex/AGENTS.md`), qui restent prioritaires sur le workflow : fusion et livraison DEV, données, vérifications, comptes rendus.

La référence visuelle et fonctionnelle est [`docs/maquette-v5.html`](./maquette-v5.html). C'est un fichier HTML autonome : ouvre-le dans un navigateur et joue quelques tours de vote avant de coder. Tout ce que la maquette montre est fictif : commerces, comptes, chiffres et flyers.

**Le dépôt est public** (building in public). Ne versionne aucun secret, aucune clé ni donnée personnelle. Fournis un `.env.example` documenté.

---

## 1. Le projet

Slop ou Pwòp est un projet perso, social et ludique, sur les visuels commerciaux « slop » générés par IA en Guadeloupe et en Martinique : flyers, menus, affiches 4x3, posts Instagram et Facebook.

- **Principe** : les visiteurs votent sur des visuels réels, crédités à leur source. Le jugement vient des chiffres agrégés, jamais du site. Le site ne prononce aucun verdict « c'est de l'IA ».
- **Ton** : décalé, un peu roast, bienveillant dans l'ensemble. Pas anti-IA : des pros utilisent l'IA, et certains visuels IA sont réussis.
- **Éthique** : chaque visuel est crédité, avec un lien vers son post d'origine. Le retrait est possible sur demande, via un formulaire et sans `mailto`. Les visuels antérieurs à l'IA générative grand public sont signalés par un fait (« ce visuel date de 2019 : pas d'IA générative possible »).
- **Notion centrale** : « I bon konsa ? » (« c'est bon comme ça ? »). La seule autre formule en créole autorisée est « Slop ou Pwòp » / « Pwòp ». N'écris pas d'autre créole. N'invente pas de slogans : les textes à afficher sont ceux de la maquette. Ne généralise pas sur les Antilles.

### Hors périmètre (ne pas construire)
- Prix annuel ou palmarès (« Slop d'Or »), score du type « 17/20 », remix avant/après.
- Comptes visiteurs : le vote est anonyme.
- Sélecteur de palette : c'était un outil de maquette. On garde la palette Dusk, sous forme de tokens CSS.
- Analytics : ne pas l'ajouter dans cette passe.

---

## 2. Stack

Reprends la stack habituelle de Marvin, en dernières versions stables. Vérifie les versions et les guides officiels au moment de l'installation, sans te fier à ta mémoire. Pour t'aligner, voir par exemple `~/Documents/DEV/memoire-hub` et `~/Documents/DEV/shootareas`.

- **App** : TanStack Start (Vite), React 19.2+, TypeScript strict, Tailwind CSS 4, Bun, Biome.
- **Backend** : **Convex Cloud**. On le choisit pour le temps réel natif : compteurs de votes en direct, et un visuel publié apparaît tout de suite chez tout le monde. Intègre-le avec TanStack Query (`@convex-dev/react-query`) selon le guide officiel Convex × TanStack Start en vigueur. Les packages côté routeur ont changé, d'où l'importance de vérifier le guide.
- **Composants Convex** : `aggregate` ou `sharded-counter` pour les totaux, `rate-limiter` pour les votes.
- **Images** : Cloudflare R2, avec upload signé depuis une action Convex. Convex ne stocke que les métadonnées. Raison : le plan gratuit Convex n'a que 1 Go de bande passante par mois.
- **Auth** : Clerk, **seulement pour l'admin et la modération**. Les visiteurs n'ont pas de compte.
- **Tests** : Vitest et `convex-test` pour les fonctions Convex, plus un parcours e2e du vote si c'est raisonnable.
- **Hébergement** : l'app sur Coolify (prépare un `Dockerfile`), le backend sur Convex Cloud, avec une deployment dev et une prod.
- **Branches** : `develop` correspond à DEV, `main` à PROD. Pas d'environnement DEMO (projet perso).

---

## 3. Écrans et comportements (voir la maquette)

### 3.1 Hero / intro
- Un mur de flyers défile en fond, incliné, avec un bouton Pause dans le bandeau de stats.
- Des phrases s'écrivent une à une, chacune sur sa bande encadrée et inclinée. Elles **s'accumulent et restent toutes lisibles à la fin**. Texte exact :
  1. « L'IA est accessible à tous. »
  2. « Chacun peut créer ce qu'il a en tête, pour son business. »
  3. « C'est bien moins cher qu'un graphiste. »
  4. « Mais pouvoir le faire, est-ce que ça veut dire qu'on doit le faire comme ça ? »
  5. « I bon konsa ? » (grande bande finale)
- L'espace de chaque phrase est réservé dès le départ, pour éviter tout saut de mise en page. Boutons « Tout afficher » / « Rejouer ». Avec `prefers-reduced-motion`, tout s'affiche directement et rien ne défile. Espaces insécables avant `?`.
- Le bandeau affiche les vrais totaux (visuels, votes) **en temps réel**.

### 3.2 Section vote : le mini-jeu (cœur du produit)
- Un visuel à la fois, sur une pile de cartes. À côté : secteur, occasion, nom, compte source (lien ↗), type, territoire et date.
- **Question 1 : « C'est de l'IA ? »** Oui / Non / Je sais pas.
- **Règle conditionnelle (décidée)** :
  - **Non** : pas de 2ᵉ question. Le vote est enregistré et le visuel suivant arrive.
  - **Oui** ou **Je sais pas** : la question 2 se débloque, « Pwòp ou slop ? » Pwòp / Slop. Le vote est enregistré et le visuel suivant arrive.
- La carte part avec une animation (à gauche pour Slop, à droite pour Pwòp ou Non), puis la suivante est distribuée. L'animation est désactivée en reduced-motion.
- Un bandeau « Ton dernier vote » montre le résultat de la foule sur le visuel précédent : « Comme toi, 61 % ont dit Slop. », les barres Pwòp/Slop, les barres IA Oui/Non/Sais pas avec la réponse de l'utilisateur marquée, et le fait pour les visuels anciens. Il se met à jour en direct si d'autres votent.
- Un compteur « N votes · M à voter », un bouton « Passer → » et le clavier : `1` `2` `3`, puis `←` Pwòp et `→` Slop. Quand tout est voté, un message renvoie vers la galerie.
- **Tout doit tenir dans un écran**, sans scroll interne, sur desktop (dès 1280×720) comme sur mobile (dès 390×700, en `dvh`) : la carte, les deux questions et le résultat précédent. Sur mobile, réduis la carte et compacte le résultat (pourcentage principal et une barre, détail repliable), plutôt que de faire défiler.
- Ordre des visuels : les non votés par cet appareil d'abord, les plus récents en tête. Un visuel publié pendant la partie entre dans la file.
- Lien « C'est ton visuel ? Demander le retrait » vers le formulaire de retrait.

### 3.3 Galerie
- Panneau avec recherche (commerce, compte, texte du visuel), secteurs en mots encadrés avec leur compteur, filtres Occasion / Territoire / Type en cases carrées, et tri (les plus votés, les plus slop, les plus pwòp, les plus « IA », les plus récents).
- Grille de cartes : le flyer avec bordure et ombre portée, **sans cadre de couleur**. Une étiquette d'occasion dépasse au-dessus. Une bande d'infos est posée en travers : nom, lien vers le compte source, secteur et territoire, barre Pwòp/Slop, « % IA · N votes ».
- La galerie **affiche seulement les résultats** : on n'y vote pas. Le bouton « Voter → » charge ce visuel dans le mini-jeu et fait défiler jusqu'à la section. Après un vote : « Toi : Slop » ou « Toi : Pwòp ».
- Les résultats bougent en direct. Un visuel publié apparaît en direct, avec une entrée discrète.
- Les filtres et la recherche sont dans l'URL (search params TanStack Router), pour pouvoir partager une vue.

### 3.4 Comment ça marche, Proposer un visuel, footer
- Trois étapes, comme dans la maquette.
- « Proposer un visuel » : l'utilisateur colle l'URL d'un post Instagram ou Facebook, avec une note facultative. Ça crée une proposition **en attente de modération**, sans publication directe. Rate limit par appareil.
- Le formulaire de retrait demande : le visuel, le lien de preuve (compte ou post), un moyen de recontact et un motif. Il crée une demande. Le visuel peut être masqué tout de suite si la demande vient du compte concerné (à décider en modération).

### 3.5 Admin (Clerk, rôle admin vérifié côté serveur)
- File des propositions : ouvrir le post, téléverser l'image vers R2, renseigner les métadonnées et le crédit, publier ou rejeter.
- Demandes de retrait : masquer ou supprimer le visuel, clore la demande.
- Masquer ou republier un visuel. Les votes d'un visuel retiré sont conservés, sans être affichés.
- Toutes les mutations admin refusent par défaut. Teste les refus autant que les accès.

---

## 4. Modèle de données (point de départ, à affiner)

- `visuals` : businessName, accountHandle, sourceUrl, platform, publishedAt, sector, occasion, territory, type, priceShown?, imageKey (R2), width/height, status (`published` | `hidden` | `removed`), publishedOnSiteAt, createdBy.
- `votes` : visualId, deviceId (haché côté serveur), ai (`yes` | `no` | `unsure`), verdict (`pwop` | `slop` | null, null seulement si ai = `no`), createdAt. **Unicité visualId + deviceId**, appliquée côté serveur.
- Compteurs agrégés par visuel (ai yes/no/unsure, pwop/slop, total) et globaux. La galerie et le bandeau lisent les agrégats, jamais la table brute des votes. Ça préserve les quotas Convex : chaque requête réactive qui se relance compte comme un appel de fonction.
- `submissions` : url, note?, deviceId, status (`pending` | `accepted` | `rejected`), visualId?.
- `removalRequests` : visualId, proofUrl, contact, reason, status.
- Taxonomies (secteur, occasion, type, territoire) : des constantes partagées front et back pour l'instant.

**Identité d'appareil** : un UUID généré côté client, stocké en localStorage et en cookie, envoyé aux mutations. Le serveur le hache, applique l'unicité et le rate limit. C'est volontairement léger (pas de compte), mais garde un endroit unique où durcir plus tard.

**Fait « visuel ancien »** : affiché si `publishedAt` est antérieur au seuil de démocratisation de l'IA générative d'images. Mets ce seuil en constante (proposition : 2022-08-01).

---

## 5. Direction artistique (à respecter)

La maquette v5 fait foi. Points clés :
- **Palette Dusk** (issue des palettes de référence) : `#FFD79B` (fond), `#F2994A`, `#D44F70`, `#7A2B8E`, `#241047` (encre). La maquette utilise aussi `#FFF6E6` comme papier clair. Garde ces couleurs en tokens Tailwind / CSS, pour pouvoir changer de palette plus tard.
- **Aucun dégradé dans l'interface** : aplats uniquement. Seuls les visuels exposés (les vrais flyers) en contiennent.
- **Tout carré** : aucun arrondi. Bordures de 3 px couleur encre, ombres portées dures (5 px). Bandes encadrées légèrement inclinées : même langage pour les phrases du hero, les secteurs, les bandes d'infos des cartes et les mots mis en valeur dans les titres.
- **Typo** : Dela Gothic One pour les titres (sans capitales forcées), Bricolage Grotesque pour le texte et les bandes.
- **Fond** : une trame dither (Bayer 8×8, seuil ondulant, pixels carrés), générée sur canvas comme dans la maquette. Les panneaux de contenu ont un fond plein, pour la lisibilité.
- **À ne pas faire** : fond à points, tuiles de catégories avec emoji, boutons pilule. Le site a été construit pour se démarquer de ces codes.
- **Accessibilité** : focus visible, navigation clavier complète, `aria-live` sur les résultats et compteurs, contrastes AA, cibles tactiles d'au moins 44 px.

---

## 6. Données de démo (seed)

- Reprends les 16 visuels fictifs de la maquette (noms « … exemple » / « … fictif », comptes `*_exemple`), clairement marqués comme fictifs.
- Leurs images : exporte les flyers pastiches de la maquette en PNG (script de capture), versionne-les dans `seed/flyers/` et fais-les passer par **le vrai chemin d'upload R2**. Il n'y a pas de rendu CSS spécial pour le seed.
- Génère des votes fictifs pour que les barres soient crédibles. Le seed doit être idempotent et ne jamais toucher une deployment prod.

---

## 7. Ce que j'attends de cette première passe

1. **Initialiser** `~/Documents/DEV/slop-ou-pwop` (ce dossier contient déjà `docs/`) : git, TanStack Start, Tailwind, Biome, Convex, Clerk, `.env.example`, `README.md`, et un `AGENTS.md` projet qui résume ces règles et renvoie à ce document.
2. **Créer le dépôt GitHub public** `macojaune/slop-ou-pwop`, avec les branches `main` et `develop` (`develop` par défaut pour le travail).
3. **Implémenter** le schéma Convex et ses fonctions (votes avec règle conditionnelle, unicité, rate limit, agrégats, propositions, retraits, admin), les écrans 3.1 à 3.5, le temps réel et le seed.
4. **Vérifier** : typecheck, Biome, tests Convex (vote valide, doublon refusé, `verdict` refusé quand ai = `no`, mutation admin refusée sans rôle), build. Ensuite, parcours réel dans un navigateur à 1440 et 390 px : jouer plusieurs votes, contrôler que l'écran de vote tient sans scroll, et ouvrir deux onglets pour constater la mise à jour en direct.
5. **Rapport final** : ce qui est fait, ce qui est vérifié et comment, ce qui reste, et les comptes ou clés à créer par Marvin.

**Points qui demandent Marvin** : connexion Convex (`npx convex dev` demande un login), création du projet Clerk, bucket R2 et clés, application Coolify. Si une étape exige un login ou une clé que tu n'as pas, avance sur tout le reste, puis liste précisément ce qui manque et la commande à lancer. Pour les clés, n'utilise pas de bouchons qui court-circuitent le vrai chemin. Ne crée pas de ressource Coolify et ne déploie pas dans cette passe sans feu vert.
