import { SignInButton } from "@clerk/react";
import { useAction, useConvexAuth, useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "./api";
import { consent, privacy } from "./consent";
export function News() {
  const { isAuthenticated } = useConvexAuth();
  const info = useQuery(api.news.preference, isAuthenticated ? {} : "skip");
  const change = useAction(api.news.change);
  const [busy, lock] = useState(false),
    [error, say] = useState("");
  async function save(enabled: boolean, source: "bloc" | "inscription") {
    lock(true);
    say("");
    try {
      await change({ enabled, source });
    } catch {
      say("Vérifie ton adresse email et réessaie.");
    } finally {
      lock(false);
    }
  }
  return (
    <section className="news">
      <div>
        <h2>
          Le prochain projet, <em>tu le sais avant.</em>
        </h2>
        <p>{consent}</p>
      </div>
      <div>
        {isAuthenticated ? (
          <button
            type="button"
            className="pill"
            disabled={!info || busy}
            onClick={() => save(!info?.enabled, "bloc")}
          >
            {info?.enabled ? "Me désinscrire" : "M'inscrire"}
          </button>
        ) : (
          <SignInButton mode="modal">
            <button type="button" className="pill">
              M'inscrire
            </button>
          </SignInButton>
        )}
        <small>{privacy}</small>
        <span role="status">{error}</span>
      </div>
      {info?.first && (
        <dialog
          className="first-news box"
          aria-labelledby="first-news-title"
          ref={(d) => {
            if (d && !d.open) d.showModal();
          }}
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) save(false, "inscription");
          }}
        >
          <h2 id="first-news-title">
            Le prochain projet, <em>tu le sais avant ?</em>
          </h2>
          <p>{consent}</p>
          <small>{privacy}</small>
          <div className="first-news-actions">
            <button
              type="button"
              className="pill primary"
              disabled={busy}
              onClick={() => save(true, "inscription")}
            >
              Oui, préviens-moi
            </button>
            <button
              type="button"
              className="pill"
              disabled={busy}
              onClick={() => save(false, "inscription")}
            >
              Non merci
            </button>
          </div>
          <span role="alert">{error}</span>
        </dialog>
      )}
    </section>
  );
}
export function NewsAdmin() {
  const status = useQuery(api.news.status);
  const restart = useMutation(api.news.restart);
  const [message, set] = useState("");
  return (
    <section>
      <h3>Newsletter</h3>
      {status && (
        <>
          <p>
            {status.subscribed} inscrits · {status.pending} en attente · Brevo{" "}
            {status.configured ? "configuré" : "désactivé"}
          </p>
          <button
            className="pill"
            type="button"
            disabled={!status.configured || !status.pending}
            onClick={() =>
              restart({})
                .then((r) => set(r.scheduled + " envois programmés"))
                .catch(() => set("Relance impossible."))
            }
          >
            Relancer Brevo
          </button>
          <span role="status">{message}</span>
        </>
      )}
    </section>
  );
}
