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
  async function save(enabled: boolean) {
    lock(true);
    say("");
    try {
      await change({ enabled, source: "bloc" });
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
            onClick={() => save(!info?.enabled)}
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
