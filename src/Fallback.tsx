import { type CSSProperties, useEffect, useRef, useState } from "react";
import { outbound } from "./audience";
import { dither } from "./Hero";
export function Loader() {
  return (
    <div className="loader" aria-live="polite">
      <div className="coin" aria-hidden="true">
        <div className="in">
          <div className="face a">SLOP</div>
          <div className="face b">PWÒP</div>
        </div>
      </div>
      <p className="ltxt">
        Chargement des visuels <i />
        <i />
        <i />
      </p>
    </div>
  );
}
const palettes = [
  {
    bg: "#F9E5BA",
    ink: "#1A1030",
    paper: "#FBD5EB",
    dot: "#F8A6D1",
    pw: "#DCB4F0",
    sl: "#FF2E88",
    acc: "#FF2E88",
    onSl: "#1A1030",
  },
  {
    bg: "#FFD79B",
    ink: "#241047",
    paper: "#FFF6E6",
    dot: "#F2994A",
    pw: "#F2994A",
    sl: "#7A2B8E",
    acc: "#D44F70",
    onSl: "#FFD79B",
  },
  {
    bg: "#FDF6CD",
    ink: "#1A1030",
    paper: "#FFFDF0",
    dot: "#F6E14B",
    pw: "#7FD4A0",
    sl: "#FFB02E",
    acc: "#1A1030",
    onSl: "#1A1030",
  },
  {
    bg: "#F4F1E8",
    ink: "#0B3D4F",
    paper: "#FFFFFF",
    dot: "#9BE7D8",
    pw: "#9BE7D8",
    sl: "#2A6DF4",
    acc: "#2A6DF4",
    onSl: "#FFFFFF",
  },
];
const projects = [
  [
    "kalot-municipales",
    "Kalot Municipales",
    "Les musiques de campagne en compétition",
    "#111211",
    "#f6f6f2",
    "#91ff3c",
  ],
  [
    "stay-connect",
    "#StayConnect",
    "Les sorties musicales Antilles-Guyane",
    "#f4f5f7",
    "#16171a",
    "#f15a29",
  ],
  ["o-mas-la", "O Mas La ?", "Trouver son groupe à po au Carnaval", "#143a38", "#f5edda", "#ff8f5b"],
  [
    "pani-limye-pani-dlo",
    "Pani Limyè | Pani Dlo",
    "La carte des coupures",
    "#f7f7f4",
    "#131622",
    "#55c8ed",
  ],
  [
    "lejustecoin-jeu-en-ligne-sur-l-immobilier-en-guadeloupe",
    "LeJusteCoin",
    "Le jeu de l'immobilier en Guadeloupe",
    "#ffe6d7",
    "#171717",
    "#de571d",
  ],
  [
    "meet-pause",
    "Meet Pause",
    "Une pause pendant les longues réunions",
    "#152a25",
    "#f8f9f4",
    "#aee4ba",
  ],
];
const root = "https://www.marvinl.com/projets";
export function Missing() {
  const [i, set] = useState(1),
    [keep, react] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const palette = palettes[i];
  useEffect(() => {
    if (ref.current) ref.current.style.backgroundImage = `url(${dither(palette.dot)})`;
  }, [palette]);
  return (
    <main
      ref={ref}
      className="missing"
      style={Object.fromEntries(Object.entries(palette).map(([k, v]) => ["--" + k, v])) as CSSProperties}
    >
      <div className="e404">
        <div>
          <h1 className="big">404</h1>
          <span className="missing-band">Cette page n'existe pas, ou plus,</span>{" "}
          <span className="missing-band two">ou peut-être que si, mais non.</span>
          <div className="joke">
            Cette page, t'en penses quoi ?
            <button
              type="button"
              className="pill s"
              onClick={() => {
                set((i + 1) % palettes.length);
                react(false);
              }}
            >
              Slop
            </button>
            <button type="button" className="pill p" onClick={() => react(true)}>
              Pwòp
            </button>
            <span aria-live="polite">{keep && "On garde."}</span>
          </div>
        </div>
        <div>
          <div className="box missing-go">
            <p>Tu cherchais les visuels ?</p>
            <a className="pill" href="/">
              Retour à Slop ou Pwòp →
            </a>
          </div>
          <div className="box missing-go">
            <p>D'autres trucs codés par macojaune</p>
            <div className="projs">
              {projects.map(([slug, title, desc, background, color, accent]) => (
                <a
                  key={slug}
                  href={root + "/" + slug}
                  onClick={outbound("projects")}
                  className="proj"
                  style={{ background, color, boxShadow: "inset 5px 0 " + accent }}
                >
                  <b>{title}</b>
                  <span>{desc}</span>
                </a>
              ))}
            </div>
            <a href={root} onClick={outbound("projects")}>
              Tous les projets sur MarvinL.com ↗
            </a>
          </div>
        </div>
      </div>
    </main>
  );
}
