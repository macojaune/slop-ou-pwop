import { createFileRoute } from "@tanstack/react-router";

const form = "https://tally.so/r/X5GP1j";

export const Route = createFileRoute("/confidentialite")({
  head: () => ({
    meta: [
      { title: "Confidentialité · Slop ou Pwòp" },
      {
        name: "description",
        content: "Ce que Slop ou Pwòp garde sur toi, pourquoi, et comment le faire corriger ou effacer.",
      },
    ],
  }),
  component: Privacy,
});

function Privacy() {
  return (
    <>
      <header>
        <div className="wrap">
          <a className="logo t" href="/">
            Slop <em>ou Pwòp</em>
          </a>
          <nav>
            <a href="/">← Retour aux visuels</a>
          </nav>
        </div>
      </header>
      <main className="wrap privacy">
        <article className="box">
          <h1 className="t">Tes données</h1>
          <p className="privacy-date">Mise à jour le 22 décembre 2026</p>
          <p>
            Slop ou Pwòp est un projet perso de macojaune, sans pub et sans revente de données. Cette
            page dit ce qu'on garde, pourquoi, et comment le faire corriger ou effacer.
          </p>

          <h2>Sans compte</h2>
          <p>
            Tu peux regarder les visuels et les résultats sans te connecter. Ton navigateur reçoit quand
            même un identifiant au hasard, sous le nom « pwop » : un cookie qui dure un an, et une copie
            dans le stockage local, gardée jusqu'à ce que tu l'effaces. Il ne contient ni nom, ni email,
            et sert seulement à limiter les demandes de retrait en série.
          </p>
          <p>
            Au tout début du site, on votait sans compte. Ces votes restent comptés dans les résultats,
            rattachés à une empreinte de cet identifiant, sans nom ni email.
          </p>
          <p>Pas de mesure d'audience, pas de pixel publicitaire, pas de traceur d'un autre site.</p>

          <h2>Avec un compte</h2>
          <p>
            Il faut un compte pour voter et pour proposer un visuel. Tes votes y sont rattachés, pour
            n'en compter qu'un par visuel.
          </p>
          <p>La connexion passe par Clerk, qui garde :</p>
          <ul>
            <li>ton email, et ton mot de passe si tu en crées un (Clerk ne le stocke que chiffré) ;</li>
            <li>avec Google : ton nom, ton email et ta photo de profil Google ;</li>
            <li>
              avec Apple : ton nom et ton email, ou l'adresse relais créée par Apple si tu masques la
              tienne ;
            </li>
            <li>les cookies de session qui te gardent connecté.</li>
          </ul>
          <p>De notre côté, la base du site (Convex) garde :</p>
          <ul>
            <li>l'identifiant de ton compte et sa date de création ;</li>
            <li>tes votes ;</li>
            <li>ton choix pour les emails, avec la phrase que tu as acceptée et la date ;</li>
            <li>les visuels que tu proposes : lien, note, images envoyées.</li>
          </ul>

          <h2>Les emails de nouveaux projets</h2>
          <p>
            Seulement si tu coches la case. Ton email est alors envoyé à Brevo, qui gère l'envoi. Tu te
            désinscris dans la section en bas de la page d'accueil, ou avec le lien présent dans chaque
            email.
          </p>

          <h2>Les points ZIKAK</h2>
          <p>
            Quand le programme est actif, ton email vérifié est transmis à ZIKAK pour créditer tes points
            sur ton compte ZIKAK, avec le nombre de points et leur motif (inscription, votes).
          </p>

          <h2>Les demandes de retrait</h2>
          <p>
            Si tu demandes le retrait d'un visuel, on garde le lien de preuve, le contact et le motif que
            tu donnes, le temps de traiter la demande.
          </p>

          <h2>Où ça tourne</h2>
          <ul>
            <li>le site : notre propre serveur ;</li>
            <li>les comptes : Clerk ;</li>
            <li>les votes et les comptes côté site : Convex ;</li>
            <li>les images : Cloudflare R2 ;</li>
            <li>les emails : Brevo ;</li>
            <li>
              les demandes sur tes données : le formulaire Tally, qui nous prévient sur un salon Discord
              avec ton email et ta demande.
            </li>
          </ul>
          <p>
            Clerk, Convex, Cloudflare et Discord sont des sociétés américaines : une partie des données
            peut être traitée hors de l'Union européenne.
          </p>

          <h2>Combien de temps</h2>
          <p>
            Tant que ton compte existe. Si tu demandes la suppression, on efface ton compte, ton choix
            pour les emails et le lien entre toi et tes votes. Les résultats déjà comptés restent, sans
            nom.
          </p>

          <h2>Tes droits</h2>
          <p>
            Tu peux savoir ce qu'on a sur toi, le corriger, l'effacer, t'opposer à son usage ou le
            récupérer. Passe par le formulaire, on répond par email dans un délai d'un mois au plus.
          </p>
          <p>
            <a className="pill dark" href={form} target="_blank" rel="noreferrer">
              Faire une demande sur mes données ↗
            </a>
          </p>
          <p>
            Si la réponse ne te va pas, tu peux saisir la{" "}
            <a href="https://www.cnil.fr/fr/plaintes" target="_blank" rel="noreferrer">
              CNIL ↗
            </a>
            .
          </p>
        </article>
      </main>
    </>
  );
}
