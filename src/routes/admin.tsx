import { frFR } from "@clerk/localizations";
import { ClerkProvider, SignIn, UserButton, useAuth } from "@clerk/react";
import { createFileRoute } from "@tanstack/react-router";
import {
  Authenticated,
  Unauthenticated,
  useAction,
  useConvex,
  useMutation,
  useQuery,
} from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { type FormEvent, useState } from "react";
import { taxonomy } from "../../convex/schema";
import { api } from "../api";
import { Loader } from "../Fallback";
export const Route = createFileRoute("/admin")({
  ssr: false,
  component: Admin,
  errorComponent: () => <p>Accès refusé ou modération indisponible.</p>,
});
function Admin() {
  const client = useConvex();
  const key = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
  return key ? (
    <ClerkProvider publishableKey={key} localization={frFR}>
      <ConvexProviderWithClerk client={client} useAuth={useAuth}>
        <Unauthenticated>
          <main className="login">
            <p className="logo t">
              Slop <em>ou Pwòp</em>
            </p>
            <h1>Espace modération</h1>
            <div className="box login-card">
              <h2 className="t">Connexion</h2>
              <SignIn
                routing="hash"
                appearance={{
                  variables: {
                    colorPrimary: "var(--sl)",
                    colorPrimaryForeground: "var(--bg)",
                    colorBackground: "var(--paper)",
                    colorForeground: "var(--ink)",
                    fontFamily: "var(--body)",
                    borderRadius: "0px",
                  },
                  elements: {
                    rootBox: { width: "100%" },
                    cardBox: { width: "100%", boxShadow: "none" },
                    card: { padding: 0, boxShadow: "none" },
                    footer: { background: "transparent" },
                    formFieldInput: { border: "3px solid var(--ink) !important", background: "white" },
                    socialButtonsBlockButton: {
                      border: "3px solid var(--ink) !important",
                      background: "white",
                    },
                    formButtonPrimary: {
                      background: "var(--sl) !important",
                      color: "var(--bg)",
                      fontFamily: "var(--disp)",
                      border: "3px solid var(--ink) !important",
                      boxShadow: "var(--sh-sm) !important",
                    },
                  },
                }}
              />
            </div>
            <a href="/">← Retour au site</a>
          </main>
        </Unauthenticated>
        <Authenticated>
          <Queue />
        </Authenticated>
      </ConvexProviderWithClerk>
    </ClerkProvider>
  ) : (
    <p>Configuration Clerk manquante.</p>
  );
}
function Queue() {
  const rows = useQuery(api.admin.queue);
  const upload = useAction(api.admin.upload);
  const publish = useMutation(api.admin.publish);
  const reject = useMutation(api.admin.reject);
  const moderate = useMutation(api.admin.moderate);
  const close = useMutation(api.admin.close);
  const [message, set] = useState("");
  const [busy, lock] = useState(false);
  async function run(fn: () => Promise<unknown>) {
    lock(true);
    set("");
    try {
      await fn();
      set("Enregistré.");
    } catch {
      set("Opération impossible. Vérifie les champs et la configuration.");
    } finally {
      lock(false);
    }
  }
  if (!rows) return <Loader />;
  return (
    <main className="admin box">
      <UserButton />
      <h1>Modération</h1>
      <p role="status">{message}</p>
      <h2>Propositions</h2>
      {rows.submissions.map((row) => {
        function submit(e: FormEvent<HTMLFormElement>) {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const get = (k: string) => String(form.get(k)).trim();
          void run(async () => {
            const file = form.get("image");
            if (!(file instanceof File) || file.size > 10 * 1024 * 1024) throw Error();
            const bitmap = await createImageBitmap(file);
            const canvas = document.createElement("canvas");
            const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
            canvas.width = Math.round(bitmap.width * scale);
            canvas.height = Math.round(bitmap.height * scale);
            canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            bitmap.close();
            const body = await new Promise<Blob | null>((resolve) =>
              canvas.toBlob(resolve, "image/png"),
            );
            if (!body) throw Error();
            const { url, imageKey } = await upload({});
            if (
              !(await fetch(url, { method: "PUT", body, headers: { "Content-Type": "image/png" } })).ok
            )
              throw Error();
            await publish({
              id: row._id,
              businessName: get("businessName"),
              accountHandle: get("accountHandle"),
              publishedAt: Date.parse(get("date")),
              sector: get("sector"),
              territory: get("territory"),
              type: get("type"),
              occasion: get("occasion"),
              text: get("text"),
              imageKey,
              width: canvas.width,
              height: canvas.height,
            });
          });
        }
        return (
          <article key={row._id}>
            <a target="_blank" rel="noreferrer" href={row.url}>
              Ouvrir le post ↗
            </a>
            {row.note}
            <form onSubmit={submit}>
              <label>
                Image (10 Mo maximum)
                <input name="image" type="file" accept="image/png,image/jpeg,image/webp" required />
              </label>
              <label>
                Commerce
                <input name="businessName" maxLength={60} required />
              </label>
              <label>
                Crédit affiché (@compte ou site)
                <input name="accountHandle" maxLength={60} placeholder="@compte" required />
              </label>
              <label>
                Date du post
                <input name="date" type="date" required />
              </label>
              <label>
                Texte du visuel
                <textarea name="text" maxLength={2000} required />
              </label>
              {Object.entries(taxonomy).map(([k, options], i) => (
                <label key={k}>
                  {["Secteur", "Occasion", "Territoire", "Type"][i]}
                  <select name={k}>
                    {options.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </label>
              ))}
              <button className="pill primary" type="submit" disabled={busy}>
                Publier
              </button>
              <button type="button" disabled={busy} onClick={() => run(() => reject({ id: row._id }))}>
                Rejeter
              </button>
            </form>
          </article>
        );
      })}
      <h2>Demandes de retrait</h2>
      {rows.requests.map((r) => (
        <article key={r._id}>
          <a href={`#${r.visualId}`}>{rows.visuals.find((v) => v._id === r.visualId)?.businessName}</a>
          <a href={r.proofUrl} target="_blank" rel="noreferrer">
            Preuve ↗
          </a>
          {r.contact} · {r.reason}
          <button type="button" disabled={busy} onClick={() => run(() => close({ id: r._id }))}>
            Clore
          </button>
        </article>
      ))}
      <h2>Visuels</h2>
      {rows.visuals.map((v) => (
        <article key={v._id} id={v._id}>
          {v.businessName} · {v.accountHandle} · {v.occasion}
          {v.sourceUrl && (
            <a href={v.sourceUrl} target="_blank" rel="noreferrer">
              Post ↗
            </a>
          )}
          {v.status === "removed" ? (
            "Supprimé"
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(() =>
                    moderate({ id: v._id, status: v.status === "hidden" ? "published" : "hidden" }),
                  )
                }
              >
                {v.status === "hidden" ? "Republier" : "Masquer"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  confirm("Supprimer définitivement de la galerie ?") &&
                  run(() => moderate({ id: v._id, status: "removed" }))
                }
              >
                Supprimer
              </button>
            </>
          )}
        </article>
      ))}
    </main>
  );
}
