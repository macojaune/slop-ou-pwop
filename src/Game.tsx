import { useEffect, useState } from "react";
import type { Item, Vote } from "./api";

const cutoff = Date.UTC(2022, 7, 1);
export const labels = { yes: "Oui", no: "Non", unsure: "Je sais pas", pwop: "Pwòp", slop: "Slop" };
export function percent(item: Item, key: keyof typeof labels) {
  const n = key === "pwop" || key === "slop" ? item.pwop + item.slop : item.total;
  return n ? Math.round((item[key] * 100) / n) : 0;
}
export function Source({ item }: { item: Item }) {
  return item.fixture ? (
    <>@{item.accountHandle} · fictif</>
  ) : (
    <a href={item.sourceUrl} target="_blank" rel="noreferrer">
      @{item.accountHandle} ↗
    </a>
  );
}
function Result({ item, vote }: { item: Item; vote: Vote }) {
  const key = vote.verdict ?? vote.ai;
  const p = percent(item, key);
  function bar(k: keyof typeof labels) {
    const value = percent(item, k);
    const mine = vote.ai === k || vote.verdict === k;
    return (
      <div key={k} className={`bar ${mine ? "me" : ""}`}>
        <span>
          {k === "unsure" ? "Sais pas" : labels[k]}
          {mine ? " · toi" : ""}
        </span>
        <span className="tr">
          <i
            style={{
              width: `${value}%`,
              background: k === "slop" ? "var(--sl)" : k === "pwop" ? "var(--pw)" : undefined,
            }}
          />
        </span>
        <span className="v">{value} %</span>
      </div>
    );
  }
  return (
    <>
      <div className="fx">
        <img src={item.image} alt="" />
      </div>
      <div>
        <p className="lt">Ton dernier vote · {item.businessName}</p>
        <p className="agree">
          {p >= 50 ? "Comme toi," : "Seuls"} <em>{p} %</em> ont dit {labels[key]}.
        </p>
        <details>
          <summary>{bar(key)}</summary>
        </details>
        <div className="lcols">
          <div>
            <h4>Pwòp ou slop ?</h4>
            {item.pwop + item.slop ? (
              <>
                {bar("pwop")}
                {bar("slop")}
              </>
            ) : (
              "Aucun verdict"
            )}
          </div>
          <div>
            <h4>C'est de l'IA ?</h4>
            {bar("yes")}
            {bar("no")}
            {bar("unsure")}
          </div>
        </div>
        {item.publishedAt < cutoff && (
          <p className="fact">
            Ce visuel date de {new Date(item.publishedAt).getUTCFullYear()} : pas d'IA générative
            possible.
          </p>
        )}
      </div>
    </>
  );
}
type Props = {
  items: Item[];
  mine: Vote[];
  selected?: string;
  select: (id?: string) => void;
  save: (v: Vote) => Promise<unknown>;
  withdraw: (id: string) => void;
};
export function Game({ items, mine, selected, select, save, withdraw }: Props) {
  const voted = new Map(mine.map((v) => [v.visualId, v]));
  const queue = items.filter((v) => !voted.has(v._id));
  const [last, setLast] = useState<Vote>();
  const [sending, send] = useState<Vote>();
  const [choice, choose] = useState<Pick<Vote, "ai" | "visualId">>();
  const [error, setError] = useState("");
  const item = sending
    ? items.find((v) => v._id === sending.visualId)
    : (queue.find((v) => v._id === selected) ?? queue[0]);
  const previous = items.find((v) => v._id === last?.visualId);
  const ai = choice && choice.visualId === item?._id ? choice.ai : undefined;
  useEffect(() => {
    if (item && !sending && selected !== item._id) select(item._id);
  }, [item, selected, select, sending]);
  async function commit(v: Vote) {
    send(v);
    setError("");
    try {
      await save(v);
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        await new Promise((r) => setTimeout(r, 370));
      setLast(v);
      choose(undefined);
      select(undefined);
    } catch {
      setError("Vote impossible. Réessaie.");
    } finally {
      send(undefined);
    }
  }
  function answer(k: keyof typeof labels) {
    if (!item || sending) return;
    const visualId = item._id;
    if (k === "pwop" || k === "slop") {
      if (ai) void commit({ visualId, ai, verdict: k });
    } else if (k === "no") void commit({ visualId, ai: k, verdict: null });
    else choose({ visualId, ai: k });
  }
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      const rect = document.getElementById("voter")?.getBoundingClientRect();
      if (
        !rect ||
        rect.top >= innerHeight ||
        rect.bottom <= 0 ||
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector("dialog[open]") ||
        (e.target instanceof Element && e.target.closest("input,textarea,select"))
      )
        return;
      const keys: Record<string, keyof typeof labels> = {
        "1": "yes",
        "2": "no",
        "3": "unsure",
        ArrowLeft: "pwop",
        ArrowRight: "slop",
      };
      if (keys[e.key]) {
        e.preventDefault();
        answer(keys[e.key]);
      }
    }
    document.addEventListener("keydown", handle);
    return () => document.removeEventListener("keydown", handle);
  });
  function button(k: keyof typeof labels) {
    const second = k === "pwop" || k === "slop";
    return (
      <button
        type="button"
        className={`vbtn ${second ? (k === "pwop" ? "pw" : "sl") : ""}`}
        aria-pressed={ai === k}
        disabled={!!sending || (second && !ai)}
        onClick={() => answer(k)}
      >
        {labels[k]}
      </button>
    );
  }
  return (
    <section id="voter" className="vote">
      <div className="wrap">
        <div className="vhead">
          <h2 className="t h2">
            À toi de <em>voter</em>
          </h2>
          <span className="vcount" aria-live="polite">
            {items.length - queue.length} votes · {queue.length} à voter
          </span>
        </div>
        {item ? (
          <div className="stage">
            <div className="deck">
              <span className="back b1" />
              <span className="back b2" />
              <div
                key={item._id}
                className={`fx cur ${sending ? (sending.verdict === "slop" ? "out-l" : "out-r") : "in"}`}
              >
                <img src={item.image} alt={item.text || item.businessName} />
              </div>
            </div>
            <div className="box vpanel">
              <span className="pill sm">
                {item.sector} · {item.occasion}
              </span>
              <p className="vname">{item.businessName}</p>
              <p className="vmeta">
                <Source item={item} /> · {item.type} · {item.territory} ·{" "}
                {new Date(item.publishedAt).toLocaleDateString("fr-FR", { timeZone: "UTC" })}
              </p>
              <p className="vq">
                <i>1</i>C'est de l'IA ?
              </p>
              <div className="vrow">
                {button("yes")}
                {button("no")}
                {button("unsure")}
              </div>
              <p className="vq">
                <i>2</i>Pwòp ou slop ?
              </p>
              <div className="vrow">
                {button("pwop")}
                {button("slop")}
              </div>
              <div className="vfoot">
                <span className="keys">Clavier : 1 2 3 puis ← Pwòp → Slop</span>
                <button
                  type="button"
                  disabled={!!sending}
                  onClick={() => {
                    choose(undefined);
                    select(queue[(queue.indexOf(item) + 1) % queue.length]?._id);
                  }}
                >
                  Passer →
                </button>
                <button type="button" className="retrait" onClick={() => withdraw(item._id)}>
                  C'est ton visuel ? Demander le retrait
                </button>
              </div>
              {error && <p role="alert">{error}</p>}
            </div>
          </div>
        ) : (
          <p>
            Tu as voté sur tous les visuels.{" "}
            <a className="pill primary" href="#galerie">
              Voir la galerie ↓
            </a>
          </p>
        )}
        <div className={`last ${previous ? "" : "wait"}`} aria-live="polite">
          {previous && last ? (
            <Result item={previous} vote={last} />
          ) : (
            "Ton premier vote s'affichera ici, avec ce qu'en pense la foule."
          )}
        </div>
      </div>
    </section>
  );
}
