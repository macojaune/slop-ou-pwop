import { useEffect, useState } from "react";
import type { Item, Vote } from "./api";
import { outbound, track, trackVote } from "./audience";
import { Zoomable } from "./Zoom";

export function plural(count: number, word: string) {
  return count > 1 ? `${word}s` : word;
}
export const labels = { yes: "Oui", no: "Non", unsure: "Je sais pas", pwop: "Pwòp", slop: "Slop" };
export function percent(item: Item, key: keyof typeof labels) {
  const n = key === "pwop" || key === "slop" ? item.pwop + item.slop : item.total;
  return n ? Math.round((item[key] * 100) / n) : 0;
}
export function Source({ item }: { item: Item }) {
  return item.fixture ? (
    <>{item.accountHandle} · fictif</>
  ) : (
    <a href={item.sourceUrl} target="_blank" rel="noreferrer" onClick={outbound("source")}>
      {item.accountHandle} ↗
    </a>
  );
}
const colors = {
  pwop: "var(--pw)",
  slop: "var(--sl)",
  yes: "var(--ink)",
  no: "var(--acc)",
  unsure: "var(--ink)",
};
type Answer = keyof typeof labels;

function Split({
  item,
  question,
  choice,
}: {
  item: Item;
  question: "ai" | "verdict";
  choice: Answer | null;
}) {
  const keys: Answer[] = question === "ai" ? ["yes", "unsure", "no"] : ["pwop", "slop"];
  const max = Math.max(...keys.map((k) => item[k]));
  return (
    <div className="distribution">
      <h4>{question === "ai" ? "C'est de l'IA ?" : "Pwòp ou slop ?"}</h4>
      {max === 0 ? (
        <p>Aucun verdict</p>
      ) : (
        <>
          <div className="split-labels">
            {keys.map((k) => (
              <span key={k}>
                {k !== "unsure" && labels[k]}
                {choice === k && <span className="you">toi</span>}
              </span>
            ))}
          </div>
          <div className="split" aria-hidden="true">
            {keys.map(
              (k) =>
                item[k] > 0 && (
                  <span
                    key={k}
                    className={k === "unsure" ? "hatch" : undefined}
                    style={{ flex: item[k], backgroundColor: colors[k] }}
                  />
                ),
            )}
          </div>
          <div className="split-values">
            {keys.map((k) => (
              <span
                key={k}
                className={item[k] === max ? "winner" : undefined}
                style={{ color: item[k] === max ? colors[k] : undefined }}
              >
                {percent(item, k)} %{k === "unsure" && <small> sais pas</small>}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Result({ item, vote }: { item: Item; vote: Vote }) {
  const key = vote.verdict ?? vote.ai;
  const p = percent(item, key);
  return (
    <>
      <p className="lt">
        <img src={item.image} alt="" />
        Ton dernier vote · {item.businessName}
      </p>
      <p className="t agree">
        {p >= 50 ? "Comme toi," : "Seuls"} <em>{p} %</em>
        <br />
        ont dit {labels[key]}
        {p < 50 && " comme toi"}.
      </p>
      <div className="lcols">
        <Split item={item} question="verdict" choice={vote.verdict} />
        <Split item={item} question="ai" choice={vote.ai} />
      </div>
      <p className="note">
        {item.total} {plural(item.total, "vote")}
      </p>
    </>
  );
}
type Props = {
  login?: React.ReactNode;
  rewards?: React.ReactNode;
  items: Item[];
  progress?: { done: number; remaining: number };
  mine: Vote[];
  selected?: string;
  select: (id?: string) => void;
  save: (v: Vote) => Promise<unknown>;
  withdraw: (id: string) => void;
};
export function Game({
  login,
  rewards,
  progress,
  items,
  mine,
  selected,
  select,
  save,
  withdraw,
}: Props) {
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
    if (item && !sending && !selected) select(item._id);
  }, [item, selected, select, sending]);
  async function commit(v: Vote) {
    send(v);
    setError("");
    try {
      await save(v);
      setTimeout(() => trackVote(v), 0);
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        await new Promise((r) => setTimeout(r, 370));
      setLast(v);
      choose(undefined);
      select(undefined);
    } catch {
      setError("Vote impossible. Réessaie.");
      track({ name: "play_error", data: { step: "vote" } });
    } finally {
      send(undefined);
    }
  }
  function answer(k: Answer) {
    if (!item || sending) return;
    const visualId = item._id;
    if (k === "pwop" || k === "slop") {
      if (ai) void commit({ visualId, ai, verdict: k });
    } else if (k === "no") void commit({ visualId, ai: k, verdict: null });
    else choose({ visualId, ai: k });
  }
  function button(k: Answer) {
    return (
      <button
        type="button"
        className={k === "unsure" ? "unsure" : `vbtn ${k}`}
        disabled={!!sending}
        onClick={() => answer(k)}
      >
        {labels[k]}
      </button>
    );
  }
  const done = progress?.done ?? items.length - queue.length,
    remaining = progress?.remaining ?? queue.length;
  return (
    <section id="voter" className="vote">
      <div className="wrap">
        <div className="vhead">
          <h2 className="t h2">
            À toi de <em>voter</em>
          </h2>
          <span className="vcount" aria-live="polite">
            {done} {plural(done, "voté")} · {remaining} {plural(remaining, "restant")}
          </span>
          {rewards}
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
                <Zoomable from="game" src={item.image} alt={item.text || item.businessName} />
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
              {login ||
                (ai ? (
                  <>
                    <div className="choice">
                      IA ? <strong>{labels[ai]}</strong>
                      <button
                        type="button"
                        disabled={!!sending}
                        onClick={() => {
                          choose(undefined);
                          setError("");
                        }}
                      >
                        changer
                      </button>
                    </div>
                    <p className="vq">
                      <i>2/2</i>Pwòp ou slop ?
                    </p>
                    <div className="vrow">
                      {button("pwop")}
                      {button("slop")}
                    </div>
                  </>
                ) : (
                  <>
                    <p className="vq">
                      <i>1/2</i>C'est de l'IA ?
                    </p>
                    <div className="vrow">
                      {button("yes")}
                      {button("no")}
                    </div>
                    {button("unsure")}
                  </>
                ))}
              {error && <p role="alert">{error}</p>}
            </div>
            <div className="vfoot">
              <button
                type="button"
                disabled={!!sending}
                onClick={() => {
                  choose(undefined);
                  setError("");
                  select(queue[(queue.indexOf(item) + 1) % queue.length]?._id);
                }}
              >
                Passer →
              </button>
              <button
                type="button"
                aria-label="C'est ton visuel ? Demander le retrait"
                onClick={() => withdraw(item._id)}
              >
                C'est ton visuel ?
              </button>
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
        <div aria-live="polite">
          {previous && last && (
            <div className="box last">
              <Result item={previous} vote={last} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
