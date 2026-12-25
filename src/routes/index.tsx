import { UserButton, useAuth, useClerk } from "@clerk/react";
import { convexQuery } from "@convex-dev/react-query";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery as live, useAction, useConvex, useConvexAuth, useMutation } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { taxonomy } from "../../convex/schema";
import { Login, takeNewsChoice } from "../Auth";
import { api, type Item, type Vote } from "../api";
import { finishSSO, outbound, track } from "../audience";
import { ClerkRoot } from "../Clerk";
import { Explanation } from "../Explanation";
import { Loader } from "../Fallback";
import { Game, labels, percent, plural, Source } from "../Game";
import { Hero, stripe } from "../Hero";
import { Proposal } from "../Images";
import { News } from "../News";
import { Pagination } from "../Pagination";
import { MyRewards, RewardRules } from "../Rewards";
import { ShareGame } from "../Share";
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
type Search = { page?: number } & Partial<Record<keyof typeof filters | "q" | "sort", string>>;
export const Route = createFileRoute("/")({
  ssr: false,
  errorComponent: LoadFailure,
  validateSearch: (s): Search => ({
    page: Number.isSafeInteger(s.page) && Number(s.page) > 1 ? Number(s.page) : undefined,
    ...Object.fromEntries(
      Object.entries(s).filter(
        ([k, v]) => [...Object.keys(filters), "q", "sort"].includes(k) && typeof v === "string",
      ),
    ),
  }),
  component: Home,
});
function LoadFailure() {
  useEffect(() => track({ name: "play_error", data: { step: "load" } }), []);
  return <p role="alert">Impossible de charger les visuels.</p>;
}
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
  const client = useConvex();
  return (
    <ClerkRoot>
      <ConvexProviderWithClerk client={client} useAuth={useAuth}>
        <Site />
      </ConvexProviderWithClerk>
    </ClerkRoot>
  );
}
function Site() {
  const { isAuthenticated } = useConvexAuth();
  const { userId, sessionId, isLoaded } = useAuth();
  const clerk = useClerk();
  useEffect(() => {
    if (isLoaded)
      finishSSO(!!userId, !!sessionId && clerk.client?.signUp?.createdSessionId === sessionId);
  }, [isLoaded, userId, sessionId, clerk]);
  const register = useMutation(api.game.register);
  const subscribe = useAction(api.news.change);
  useEffect(() => {
    if (!userId || !isAuthenticated) return;
    void register({})
      .then(() => (takeNewsChoice() ? subscribe({ enabled: true, source: "connexion" }) : undefined))
      .catch(() => {});
  }, [isAuthenticated, register, subscribe, userId]);

  const [device] = useState(deviceId);
  const stats = useQuery(convexQuery(api.game.stats, {}));
  const wall = useQuery(convexQuery(api.game.wall, {}));
  const choices = useQuery(convexQuery(api.game.choices, {}));
  const history = live(api.game.mine, {});
  const vote = useMutation(api.game.vote);
  const [selected, select] = useState<string>();
  const deck = live(api.game.deck, { selected });
  const [cached, cache] = useState<typeof deck>();
  useEffect(() => {
    if (deck) cache(deck);
  }, [deck]);
  const gallery = deck ?? cached;
  const [target, setTarget] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  function withdraw(id = "") {
    setTarget(id);
    dialog.current?.showModal();
  }
  if (stats.error) return <LoadFailure />;
  if (!stats.data || !gallery || !history) return <Loader />;
  const items = gallery.items;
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
            <ShareGame />
            {isAuthenticated ? <UserButton /> : <Login className="pill" label="Connexion" />}
          </nav>
        </div>
      </header>
      <main>
        <Hero items={wall.data ?? []} stats={stats.data} />
        <Game
          key={userId ?? "public"}
          login={!isAuthenticated && <Login className="pill dark" label="Connecte-toi pour voter" />}
          rewards={isAuthenticated && userId ? <MyRewards /> : <RewardRules rules={gallery.rewards} />}
          progress={gallery}
          items={items}
          mine={history}
          selected={selected}
          select={select}
          save={(v) => vote(v)}
          withdraw={withdraw}
        />
        <Gallery
          mine={history}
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
                  Envoie une image, le lien du post Instagram ou Facebook, ou les deux. On l'ajoute à la
                  galerie avec le crédit de son auteur.
                </p>
              </div>
              {isAuthenticated ? (
                <Proposal />
              ) : (
                <Login className="pill dark" label="Connecte-toi pour proposer" />
              )}
            </div>
          </div>
        </section>
        <dialog ref={dialog} className="box">
          <h2>Demander le retrait</h2>
          <Request key={target} device={device} items={choices.data ?? []} target={target} />
          <button type="button" onClick={() => dialog.current?.close()}>
            Fermer
          </button>
        </dialog>
      </main>
      <News key={userId ?? "public"} />
      <footer>
        <div className="wrap">
          <p className="signature">
            {signature}{" "}
            <a
              href="https://marvinl.com"
              target="_blank"
              rel="noreferrer"
              onClick={outbound("macojaune")}
            >
              macojaune ↗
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
            <Link to="/confidentialite">Confidentialité</Link>
            <a
              href="https://macojaune.com/macomisyon"
              target="_blank"
              rel="noreferrer"
              onClick={outbound("macomisyon")}
            >
              Maco’misyon ↗
            </a>
          </div>
          <p className="ethics">
            Chaque visuel est crédité et relié à sa publication. Les résultats sont l'avis des votants,
            pas celui du site. Avec ton accord, ton email vérifié sert uniquement aux annonces de
            projets. Tu peux te désinscrire ici.
          </p>
        </div>
      </footer>
    </>
  );
}
function Request({
  device,
  items,
  target,
}: {
  device: string;
  items: Pick<Item, "_id" | "businessName" | "occasion">[];
  target?: string;
}) {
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
      const visualId = items.find((v) => v._id === field("id"))?._id;
      if (!visualId) throw Error();
      await remove({
        device,
        visualId,
        contact: field("contact"),
        reason: field("reason"),
        proofUrl: field("proof"),
      });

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
      <button type="submit" className="pill primary" disabled={busy}>
        Demander le retrait
      </button>
      <span role="status">{message}</span>
    </form>
  );
}
function Gallery({ mine, pick }: { mine: Vote[]; pick: (id: string) => void }) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  function update(k: keyof Search, v: string) {
    void navigate({
      search: (old) => ({ ...old, page: undefined, [k]: v || undefined }),
      replace: true,
      resetScroll: false,
    });
  }

  const client = useQueryClient();
  const { data, error } = useQuery({
    ...convexQuery(api.game.page, search),
    placeholderData: keepPreviousData,
  });
  useEffect(() => {
    if (data && data.page < data.pages)
      void client.prefetchQuery(convexQuery(api.game.page, { ...search, page: data.page + 1 }));
  }, [client, data, search]);
  if (error) return <p>Galerie indisponible.</p>;
  if (!data) return <Loader />;
  const { items: list, page, pages, total, counts } = data;
  const keys = Object.keys(filters) as (keyof typeof filters)[];
  const count = (k: keyof typeof filters, value: string) => counts[k][encodeURIComponent(value)] ?? 0;
  const options = (k: keyof typeof filters) =>
    taxonomy[k].filter((value) => search[k] === value || count(k, value) > 0);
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
          {(options("sector").length > 1 || search.sector) && (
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
                  <sup>{s ? count("sector", s) : data.all}</sup>
                </button>
              ))}
            </div>
          )}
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
            {total} visuels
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
                    <Zoomable from="gallery" src={v.image} alt={v.text || v.businessName} />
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
        {total > 0 && (
          <>
            <Pagination
              page={page}
              totalPages={pages}
              onPageChange={(page) => {
                void navigate({
                  search: { ...search, page: page === 1 ? undefined : page },
                  resetScroll: false,
                });
                document.getElementById("galerie")?.scrollIntoView();
              }}
            />
            <p className="pinfo" aria-live="polite">
              Visuels {(page - 1) * 24 + 1} à {Math.min(total, page * 24)} sur {total}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
