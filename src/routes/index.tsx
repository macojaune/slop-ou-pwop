import { convexQuery } from "@convex-dev/react-query";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { type FormEvent, useRef, useState } from "react";
import { taxonomy } from "../../convex/schema";
import { api, type Item, type Vote } from "../api";
import { Explanation } from "../Explanation";
import { Loader } from "../Fallback";
import { Game, labels, percent, plural, Source } from "../Game";
import { Hero, stripe } from "../Hero";
import { Zoomable } from "../Zoom";

const signature = "Slopé avec le ❤️ par";

const sorts = {
  total: "Les plus votés",
  slop: "Les plus slop",
  pwop: "Les plus pwòp",
  yes: "Les plus « IA »",
  publishedOnSiteAt: "Les plus récents",
};
const filters = { sector: "Secteur", occasion: "Occasion", territory: "Territoire", type: "Type" };
type Search = Partial<Record<keyof typeof filters | "q" | "sort", string>>;
export const Route = createFileRoute("/")({
  ssr: false,
  validateSearch: (s): Search =>
    Object.fromEntries(
      Object.entries(s).filter(
        ([k, v]) => [...Object.keys(filters), "q", "sort"].includes(k) && typeof v === "string",
      ),
    ),
  component: Home,
});
function deviceId() {
  const valid = (id: string | null | undefined) =>
    id && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id) ? id : null;
  let id = valid(document.cookie.match(/(?:^|; )pwop=([^;]+)/)?.[1]) ?? crypto.randomUUID();
  try {
    id = valid(localStorage.getItem("pwop")) ?? id;
    localStorage.setItem("pwop", id);
  } catch {}
  // biome-ignore lint/suspicious/noDocumentCookie: restauration synchrone sur les navigateurs sans Cookie Store.
  document.cookie = `pwop=${id}; Path=/; Max-Age=31536000; SameSite=Lax`;
  return id;
}
function Home() {
  const [device] = useState(deviceId);
  const stats = useQuery(convexQuery(api.game.stats, {}));
  const gallery = useQuery(convexQuery(api.game.gallery, {}));
  const history = useQuery(convexQuery(api.game.mine, { device }));
  const vote = useMutation(api.game.vote);
  const [selected, select] = useState<string>();
  const [target, setTarget] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  function withdraw(id = "") {
    setTarget(id);
    dialog.current?.showModal();
  }
  if (stats.error || gallery.error || history.error)
    return <p role="alert">Impossible de charger les visuels.</p>;
  if (!stats.data || !gallery.data || !history.data) return <Loader />;
  const items = gallery.data;
  return (
    <>
      <header>
        <div className="wrap">
          <a className="logo t" href="/">
            Slop <em>ou Pwòp</em>
          </a>
          <nav>
            <a href="#voter">Voter</a>
            <a href="#galerie">La galerie</a>
            <a href="#comment">Comment ça marche</a>
            <a href="#proposer">Proposer un visuel</a>
          </nav>
        </div>
      </header>
      <main>
        <Hero items={items} stats={stats.data} />
        <Game
          items={items}
          mine={history.data}
          selected={selected}
          select={select}
          save={(v) => vote({ ...v, device })}
          withdraw={withdraw}
        />
        <Gallery
          items={items}
          mine={history.data}
          pick={(id) => {
            select(id);
            document.getElementById("voter")?.scrollIntoView();
          }}
        />
        <Explanation />
        <section id="proposer">
          <div className="wrap">
            <div className="box propose">
              <div>
                <h2 className="t">
                  Tu as vu <em>passer un flyer ?</em>
                </h2>
                <p className="lead">
                  Colle le lien du post Instagram ou Facebook. On l'ajoute à la galerie avec le crédit de
                  son auteur.
                </p>
              </div>
              <Request device={device} />
            </div>
          </div>
        </section>
        <dialog ref={dialog} className="box">
          <h2>Demander le retrait</h2>
          <Request key={target} device={device} items={items} target={target} />
          <button type="button" onClick={() => dialog.current?.close()}>
            Fermer
          </button>
        </dialog>
      </main>
      <footer>
        <div className="wrap">
          <p className="signature">
            {signature}{" "}
            <a href="https://marvinl.com" target="_blank" rel="noreferrer">
              MarvinL.com ↗
            </a>
          </p>
          <p className="logo t">
            Slop <em>ou Pwòp</em>
          </p>
          <div className="footer-links">
            <a href="#voter">Voter</a>
            <a href="#galerie">La galerie</a>
            <a href="#proposer">Proposer un visuel</a>
            <button type="button" onClick={() => withdraw()}>
              Demander un retrait
            </button>
          </div>
          <p className="ethics">
            Chaque visuel est crédité et relié à sa publication. Les résultats sont l'avis des votants,
            pas celui du site.
          </p>
        </div>
      </footer>
    </>
  );
}
function Request({ device, items, target }: { device: string; items?: Item[]; target?: string }) {
  const propose = useMutation(api.game.propose);
  const remove = useMutation(api.game.remove);
  const [message, set] = useState("");
  const [busy, lock] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const field = (k: string) => String(data.get(k) ?? "").trim();
    lock(true);
    try {
      if (items) {
        const visualId = items.find((v) => v._id === field("id"))?._id;
        if (!visualId) throw Error();
        await remove({
          device,
          visualId,
          contact: field("contact"),
          reason: field("reason"),
          proofUrl: field("proof"),
        });
      } else await propose({ device, url: field("url"), note: field("note") });
      form.reset();
      set("Merci, demande envoyée en modération.");
    } catch {
      set("Envoi impossible. Vérifie le lien et les champs ou réessaie plus tard.");
    } finally {
      lock(false);
    }
  }
  return (
    <form onSubmit={submit}>
      {items ? (
        <>
          <label>
            Visuel
            <select name="id" defaultValue={target} required>
              <option value="" disabled>
                Choisir un visuel
              </option>
              {items.map((v) => (
                <option key={v._id} value={v._id}>
                  {v.businessName} · {v.occasion}
                </option>
              ))}
            </select>
          </label>
          <label>
            Lien de preuve (compte ou post)
            <input type="url" name="proof" required />
          </label>
          <label>
            Moyen de recontact
            <input name="contact" required />
          </label>
          <label>
            Motif
            <textarea name="reason" required />
          </label>
        </>
      ) : (
        <>
          <input
            type="url"
            name="url"
            required
            placeholder="https://instagram.com/p/…"
            aria-label="Lien du post"
          />
          <textarea
            name="note"
            maxLength={500}
            aria-label="Note facultative"
            placeholder="Note facultative"
          />
        </>
      )}
      <button type="submit" className="pill primary" disabled={busy}>
        {items ? "Demander le retrait" : "Proposer ce visuel"}
      </button>
      <span role="status">{message}</span>
    </form>
  );
}
function Gallery({ items, mine, pick }: { items: Item[]; mine: Vote[]; pick: (id: string) => void }) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  function update(k: keyof Search, v: string) {
    void navigate({
      search: (old) => ({ ...old, [k]: v || undefined }),
      replace: true,
      resetScroll: false,
    });
  }
  function score(v: Item) {
    switch (search.sort) {
      case "yes":
      case "pwop":
      case "slop":
        return percent(v, search.sort);
      case "publishedOnSiteAt":
        return v.publishedOnSiteAt;
      default:
        return v.total;
    }
  }
  const keys = Object.keys(filters) as (keyof typeof filters)[];
  const count = (k: keyof typeof filters, value: string) => items.filter((v) => v[k] === value).length;
  // Une valeur sans visuel n'est pas proposée, sauf si elle est déjà sélectionnée.
  const options = (k: keyof typeof filters) =>
    taxonomy[k].filter((value) => search[k] === value || count(k, value) > 0);
  const list = items
    .filter(
      (v) =>
        keys.every((k) => !search[k] || v[k] === search[k]) &&
        [v.businessName, v.accountHandle, v.text]
          .join(" ")
          .toLowerCase()
          .includes(search.q?.toLowerCase() ?? ""),
    )
    .sort((a, b) => score(b) - score(a));
  return (
    <section id="galerie">
      <div className="wrap">
        <div className="panel box">
          <h2 className="t h2">
            Tous les <em>visuels</em>
          </h2>
          <p className="lead">
            Flyers, menus, affiches et posts de commerces, crédités et reliés à leur publication
            d'origine, avec les résultats des votes.
          </p>
          <form
            className="search"
            onSubmit={(e) => {
              e.preventDefault();
              update("q", String(new FormData(e.currentTarget).get("q") ?? ""));
            }}
          >
            <input
              key={search.q}
              name="q"
              type="search"
              defaultValue={search.q}
              placeholder="Un commerce, un compte, un plat…"
              aria-label="Rechercher un visuel"
            />
            <button className="pill primary" type="submit">
              Chercher
            </button>
          </form>
          <div className="cats">
            {["", ...options("sector")].map((s, i) => (
              <button
                type="button"
                key={s}
                className="cat"
                style={stripe(i)}
                aria-pressed={(search.sector ?? "") === s}
                onClick={() => update("sector", s)}
              >
                {s || "Tous"}
                <sup>{s ? count("sector", s) : items.length}</sup>
              </button>
            ))}
          </div>
          <div className="filters">
            {keys.slice(1).map((k) => {
              const values = options(k);
              // Un seul choix possible ne filtre rien : le groupe est masqué.
              if (values.length < 2 && !search[k]) return null;
              return (
                <div key={k} className="fg">
                  <span className="lbl">{filters[k]}</span>
                  {values.map((s) => (
                    <button
                      type="button"
                      key={s}
                      className="pill sm"
                      aria-pressed={search[k] === s}
                      onClick={() => update(k, search[k] === s ? "" : s)}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              );
            })}
            <select
              className="sort"
              aria-label="Trier"
              value={search.sort ?? "total"}
              onChange={(e) => update("sort", e.target.value)}
            >
              {Object.entries(sorts).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div className="count" aria-live="polite">
            {list.length} visuels
          </div>
        </div>
        <div className="grid">
          {list.map((v, i) => {
            const vote = mine.find((m) => m.visualId === v._id);
            const p = percent(v, "pwop"),
              s = percent(v, "slop");
            return (
              <article
                className="card"
                key={v._id}
                style={{ ...stripe(i), ...{ "--rot2": i % 2 ? "1.4deg" : "-1.6deg" } }}
              >
                <div className="top">
                  <span className="tag">{v.occasion}</span>
                  <div className="fx">
                    <Zoomable lazy src={v.image} alt={v.text || v.businessName} />
                  </div>
                </div>
                <div className="bd">
                  <h3>{v.businessName}</h3>
                  <p className="meta">
                    <Source item={v} /> · {v.sector} · {v.territory}
                  </p>
                  <div className="leg">
                    <span>Pwòp {p} %</span>
                    <span>Slop {s} %</span>
                  </div>
                  <div className="mini">
                    <span className="p" style={{ width: `${p}%` }} />
                    <span className="s" style={{ width: `${s}%` }} />
                  </div>
                  <div className="cfoot">
                    <span>
                      {percent(v, "yes")} % IA · {v.total} {plural(v.total, "vote")}
                    </span>
                    {vote ? (
                      <span className="voted">Toi : {labels[vote.verdict ?? vote.ai]}</span>
                    ) : (
                      <button type="button" className="go" onClick={() => pick(v._id)}>
                        Voter →
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
          {!list.length && <p>Aucun visuel ne correspond. Retire un filtre.</p>}
        </div>
      </div>
    </section>
  );
}
