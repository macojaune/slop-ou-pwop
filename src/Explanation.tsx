import { useEffect, useRef } from "react";
import { observeView } from "./audience";

export function Explanation() {
  const section = useRef<HTMLElement>(null);
  useEffect(() => observeView(section.current, "explanation_view"), []);
  return (
    <section id="comment" className="altsec" ref={section}>
      <div className="wrap">
        <h2 className="t h2">
          Comment <em>ça marche ?</em>
        </h2>
        <div className="steps">
          <div className="step">
            <span className="n">01</span>
            <b>Un visuel arrive</b>Avec sa source : le compte, le post, la date, le secteur.
          </div>
          <div className="step">
            <span className="n">02</span>
            <b>Tu votes</b>C'est de l'IA ou pas ? Si tu réponds « Oui » ou « Je sais pas », pwòp ou
            slop ?
          </div>
          <div className="step">
            <span className="n">03</span>
            <b>La foule répond</b>Tu vois le résultat, puis le visuel suivant arrive. Les chiffres
            jugent, pas nous.
          </div>
        </div>
        <div className="chips">
          <span>✓ Chaque visuel crédité</span>
          <span>✓ Lien vers le post d'origine</span>
          <span>✓ Retrait sur demande</span>
        </div>
      </div>
    </section>
  );
}
