import type { FunctionReturnType } from "convex/server";
import { useEffect } from "react";
import { Images, resize } from "../Images";
import { NewsAdmin } from "../News";

type Submission = FunctionReturnType<typeof api.admin.queue>["submissions"][number];
function PrivateImage({ row, images }: { row: Submission; images: Map<string, Blob> }) {
  const preview = useAction(api.admin.preview);
  const [files, set] = useState<Blob[]>([]);
  useEffect(() => {
    if (files[0]) images.set(row._id, files[0]);
    return () => {
      images.delete(row._id);
    };
  }, [files, row._id, images]);
  const [error, warn] = useState("");
  useEffect(() => {
    let active = true;
    if (row.storageId)
      void preview({ id: row._id })
        .then((bytes) => {
          if (active) set([new Blob([bytes])]);
        })
        .catch(() => warn("Image indisponible."));
    return () => {
      active = false;
    };
  }, [preview, row._id, row.storageId]);
  return (
    <>
      <Images files={files} set={set} />
      <span role="alert">{error}</span>
    </>
  );
}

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
  type Visual = FunctionReturnType<typeof api.admin.queue>["visuals"][number];
  const [tab, show] = useState(0),
    [filter, filterBy] = useState(""),
    [query, search] = useState("");
  const [undo, setUndo] = useState<Visual["_id"]>();
  const stats = useQuery(api.game.stats);

  const [images] = useState(() => new Map<string, Blob>());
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

  const tabs = ["Propositions", "Retraits", "Visuels"];
  const counts = [rows.submissions.length, rows.requests.length, rows.visuals.length];
  const hidden = rows.visuals.filter((v) => v.status === "hidden").length;
  const results = rows.visuals.filter(
    (v) =>
      (!filter || v.status === filter) &&
      [v.businessName, v.accountHandle, v.text]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const labels = { published: "En ligne", hidden: "Masqué", removed: "Supprimé" };
  return (
    <main className="moderation">
      <div className="modtop">
        <a href="/" className="t">
          Slop <em>ou Pwòp</em>
        </a>
        <h1>Modération</h1>
        <a href="/">Voir le site ↗</a>
        <UserButton />
      </div>
      <div className="modwrap">
        <div className="kpis">
          {[
            "propositions en attente",
            "demandes de retrait",
            "en ligne · " + hidden + " masqués",
            "votes au total",
          ].map((text, i) => (
            <div className="box" key={text}>
              <b>{[counts[0], counts[1], stats?.visuals, stats?.votes][i] ?? "…"}</b>
              {text}
            </div>
          ))}
        </div>
        <div className="modtabs">
          {tabs.map((t, i) => (
            <button type="button" aria-pressed={tab === i} key={t} onClick={() => show(i)}>
              {t} <b>{counts[i]}</b>
            </button>
          ))}
        </div>
        <select
          className="modselect"
          aria-label="Section de modération"
          value={tab}
          onChange={(e) => show(Number(e.target.value))}
        >
          {tabs.map((t, i) => (
            <option key={t} value={i}>
              {t} ({counts[i]})
            </option>
          ))}
        </select>
        <p role="status">{message}</p>
        {tab === 0 && counts[0] === 0 && <p className="box empty">Aucune proposition en attente.</p>}
        {tab === 0 &&
          rows.submissions.map((row) => {
            function submit(e: FormEvent<HTMLFormElement>) {
              e.preventDefault();
              const element = e.currentTarget;
              const form = new FormData(element);
              const get = (k: string) => String(form.get(k)).trim();
              void run(async () => {
                const file = images.get(row._id);
                if (!file) throw Error();
                const { body, width, height } = await resize(file);
                const { url, imageKey } = await upload({});
                if (
                  !(await fetch(url, { method: "PUT", body, headers: { "Content-Type": "image/png" } }))
                    .ok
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
                  width,
                  height,
                  sourceUrl: get("source"),
                });
              });
            }
            return (
              <article className="box proposal" key={row._id}>
                <div className="submission-source">
                  <PrivateImage images={images} row={row} />
                  {row.url && (
                    <a target="_blank" rel="noreferrer" href={row.url}>
                      Ouvrir le post ↗
                    </a>
                  )}
                  {row.note && (
                    <p>
                      <b>Message du visiteur</b>
                      <br />
                      {row.note}
                    </p>
                  )}
                  <small>Proposé le {new Date(row._creationTime).toLocaleDateString("fr-FR")}</small>
                </div>
                <form onSubmit={submit}>
                  <label>
                    Lien source
                    <input
                      name="source"
                      type="url"
                      required
                      pattern="https://.*"
                      defaultValue={row.url}
                    />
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
                    <fieldset className={k === "sector" ? "wide" : ""} key={k}>
                      <legend>{["Secteur", "Occasion", "Territoire", "Type"][i]}</legend>
                      {options.map((o) => (
                        <label key={o}>
                          <input type="radio" name={k} required value={o} />
                          <span>{o}</span>
                        </label>
                      ))}
                    </fieldset>
                  ))}
                  <div className="wide actions">
                    <button className="pill primary" type="submit" disabled={busy}>
                      Publier
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => run(() => reject({ id: row._id }))}
                    >
                      Rejeter
                    </button>
                  </div>
                </form>
              </article>
            );
          })}

        {tab === 1 && counts[1] === 0 && <p className="box empty">Aucune demande de retrait.</p>}
        {tab === 1 &&
          rows.requests.map((r) => {
            const item = rows.visuals.find((v) => v._id === r.visualId);
            return (
              <article className="box removal" key={r._id}>
                {item && <img src={item.image} alt={item.businessName} />}
                <div>
                  <h3>{item?.businessName}</h3>
                  {item?.accountHandle} · {r.contact}
                  <blockquote>{r.reason}</blockquote>
                  <a href={r.proofUrl} target="_blank" rel="noreferrer">
                    Preuve ↗
                  </a>
                </div>
                <div className="actions">
                  <button
                    type="button"
                    className="pill primary"
                    disabled={busy || item?.status === "removed"}
                    onClick={() => run(() => close({ id: r._id, hide: true }))}
                  >
                    Masquer et clore
                  </button>
                  <button
                    type="button"
                    className="pill"
                    disabled={busy}
                    onClick={() => run(() => close({ id: r._id }))}
                  >
                    Clore sans suite
                  </button>
                  {item?.sourceUrl && (
                    <a href={item.sourceUrl} target="_blank" rel="noreferrer">
                      Ouvrir le post ↗
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        {tab === 2 && (
          <>
            <div className="modbar">
              <input
                aria-label="Rechercher un visuel"
                type="search"
                placeholder="Commerce, compte, texte…"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <select
                aria-label="Statut du visuel"
                value={filter}
                onChange={(e) => filterBy(e.target.value)}
              >
                <option value="">Tous les statuts</option>
                {Object.entries(labels).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            {undo && rows.visuals.some((v) => v._id === undo && v.status === "hidden") && (
              <div className="undo">
                Visuel masqué.{" "}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await moderate({ id: undo, status: "published" });
                      setUndo(undefined);
                    })
                  }
                >
                  Annuler
                </button>
              </div>
            )}
            {!results.length && <p>Aucun visuel trouvé.</p>}
            <div className="modgrid">
              {results.map((v) => {
                const c = v.counts,
                  p = c?.pwop ?? 0,
                  s = c?.slop ?? 0;
                return (
                  <article className="box modcard" key={v._id}>
                    <div className="photo">
                      <img alt={v.text || v.businessName} loading="lazy" src={v.image} />
                      <strong data-status={v.status}>{labels[v.status]}</strong>
                    </div>
                    <div className="detail">
                      <b>{v.businessName}</b>
                      <small>
                        {v.accountHandle} · {v.occasion}
                      </small>
                      <div className="mini">
                        <span className="p" style={{ width: (100 * p) / (p + s || 1) + "%" }} />
                        <span className="s" style={{ width: (100 * s) / (p + s || 1) + "%" }} />
                      </div>
                      <small>
                        Pwòp {p} · Slop {s} · {c?.total ?? 0} votes
                      </small>
                    </div>
                    <div className="controls">
                      {v.sourceUrl && (
                        <a href={v.sourceUrl} target="_blank" rel="noreferrer">
                          Voir le post ↗
                        </a>
                      )}
                      {v.status !== "removed" && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              run(async () => {
                                const hide = v.status === "published";
                                await moderate({ id: v._id, status: hide ? "hidden" : "published" });
                                setUndo(hide ? v._id : undefined);
                              })
                            }
                          >
                            {v.status === "hidden" ? "Republier" : "Masquer"}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              confirm("Supprimer définitivement de la galerie ?") &&
                              run(() => moderate({ id: v._id, status: "removed" }))
                            }
                          >
                            Supprimer
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
        <div className="syncbox box">
          <NewsAdmin />
          <PointsAdmin />
        </div>
      </div>
    </main>
  );
}
function PointsAdmin() {
  const status = useQuery(api.zikak.status);
  const restart = useMutation(api.zikak.restart);
  const [message, set] = useState("");
  return (
    <section>
      <h3>ZIKAK</h3>
      {status && (
        <>
          <p>
            {status.enabled ? "Activé" : "Désactivé"} · {status.signupPoints} ZIKAK à l’inscription ·{" "}
            {status.bonusPoints} ZIKAK tous les {status.votesPerBonus} votes · sans plafond ·{" "}
            {status.pending} en attente
          </p>
          {Object.entries(status.states).map(([state, count]) => (
            <p key={state}>
              {state} · {count}
            </p>
          ))}
          <button
            className="pill"
            type="button"
            disabled={!status.enabled || !status.pending}
            onClick={() =>
              restart({})
                .then((r) => set(r.scheduled + " reprises programmées"))
                .catch(() => set("Relance impossible."))
            }
          >
            Relancer ZIKAK
          </button>
          <span role="status">{message}</span>
        </>
      )}
    </section>
  );
}
