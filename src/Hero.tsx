import { plural } from "./Game";

const DT = 192,
  BY = [
    [0, 32, 8, 40, 2, 34, 10, 42],
    [48, 16, 56, 24, 50, 18, 58, 26],
    [12, 44, 4, 36, 14, 46, 6, 38],
    [60, 28, 52, 20, 62, 30, 54, 22],
    [3, 35, 11, 43, 1, 33, 9, 41],
    [51, 19, 59, 27, 49, 17, 57, 25],
    [15, 47, 7, 39, 13, 45, 5, 37],
    [63, 31, 55, 23, 61, 29, 53, 21],
  ];
export function dither(col: string) {
  const px = 3,
    n = DT / px,
    dpr = Math.min(2, Math.ceil(devicePixelRatio || 1)),
    c = document.createElement("canvas");
  c.width = c.height = DT * dpr;
  const g = c.getContext("2d");
  if (!g) return "";
  g.fillStyle = col;
  const T = (Math.PI * 2) / n;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const t =
        0.2 + 0.13 * Math.sin(x * T * 2 + Math.sin(y * T) * 1.6) + 0.1 * Math.cos(y * T * 3 - x * T);
      if (BY[y % 8][x % 8] / 64 < t) g.fillRect(x * px * dpr, y * px * dpr, px * dpr, px * dpr);
    }
  return c.toDataURL();
}
const L = [
  "L'IA est accessible à tous.",
  "Chacun peut créer ce qu'il a en tête, pour son business.",
  "C'est bien moins cher qu'un graphiste.",
  "Mais pouvoir le faire, est-ce que ça veut dire qu'on doit le faire comme ça\u00a0?",
  "I bon konsa\u00a0?",
];
const rots = ["-1.5deg", "1.2deg", "-.8deg", "1.6deg", "-2deg"],
  cols = ["c3", "c1", "c2", "c3", "c4"];

import { type CSSProperties, useEffect, useState } from "react";
import type { Item } from "./api";

const length = L.join("").length;
export function stripe(i: number): CSSProperties {
  const col = cols[i % cols.length];
  return {
    "--rot": rots[i % 5],
    "--bc": `var(--${col})`,
    "--bo": `var(--o${col[1]})`,
  } as CSSProperties;
}
export function Hero({
  items,
  stats,
}: {
  items: Pick<Item, "image">[];
  stats: { votes: number; visuals: number };
}) {
  const [paused, pause] = useState(false);
  const [n, set] = useState(0);
  useEffect(() => {
    const style = document.body.style;
    style.setProperty(
      "--dotimg",
      `url(${dither(getComputedStyle(document.body).getPropertyValue("--dot"))})`,
    );
    style.setProperty("--dotsz", `${DT}px`);
  }, []);
  useEffect(() => {
    if (n >= length) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      set(length);
      return;
    }
    const timer = setTimeout(() => set(n + 1), 35);
    return () => clearTimeout(timer);
  }, [n]);
  return (
    <>
      <section className="hero" aria-label="Introduction">
        <div className={paused ? "wall paused" : "wall"} aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) => (
            <div className="strip" key={String(i)}>
              {items.length > 0 &&
                Array.from({ length: 12 }, (_, j) => (
                  <div className="fx" key={String(j)}>
                    <img alt="" src={items[(i * 5 + (j % 6) * 3) % items.length].image} />
                  </div>
                ))}
            </div>
          ))}
        </div>
        <div className="bands">
          {L.map((line, i) => {
            const shown = Math.max(0, n - L.slice(0, i).join("").length);
            return (
              <p
                key={line}
                className={
                  "band " +
                  (i === 4 ? "fin " : "") +
                  (shown === 0 ? "wait" : shown < line.length ? "typing" : "")
                }
                style={stripe(i)}
              >
                <span className="on">{line.slice(0, shown)}</span>
                <span className="off">{line.slice(shown)}</span>
              </p>
            );
          })}
          <div className="hctl">
            <button type="button" className="pill dark" onClick={() => set(n === length ? 0 : length)}>
              {n === length ? "Rejouer" : "Tout afficher"}
            </button>
            <a className="pill primary" href="#voter">
              Commencer à voter ↓
            </a>
          </div>
        </div>
      </section>
      <div className="hbar">
        <span aria-live="polite">
          <b>{stats.visuals}</b> {plural(stats.visuals, "visuel")} · <b>{stats.votes}</b>{" "}
          {plural(stats.votes, "vote")} · Guadeloupe × Martinique
        </span>
        <button type="button" id="pause" onClick={() => pause(!paused)}>
          {paused ? "Reprendre" : "Ⅱ Pause"}
        </button>
      </div>
    </>
  );
}
