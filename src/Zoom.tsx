import { type MouseEvent, useEffect, useRef, useState } from "react";
import { observeView, track } from "./audience";

/**
 * Visuel cliquable : un clic l'ouvre en plein écran, ajusté à l'écran.
 * Dans le plein écran, un clic sur l'image passe en taille réelle (on fait défiler
 * pour voir les détails), un second clic revient à l'écran entier.
 */
export function Zoomable({ src, alt, from }: { src: string; alt: string; from: "game" | "gallery" }) {
  const [open, setOpen] = useState(false);
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (from === "game") return observeView(image.current, "first_image");
  }, [from]);
  return (
    <>
      <button
        type="button"
        className="zoomable"
        aria-label={alt ? `Agrandir : ${alt}` : "Agrandir le visuel"}
        onClick={() => {
          setOpen(true);
          track({ name: "image_zoom", data: { from } });
        }}
      >
        <img
          ref={image}
          loading={from === "gallery" ? "lazy" : undefined}
          src={src}
          alt={alt}
          onError={() => {
            if (from === "game") track({ name: "play_error", data: { step: "image" } });
          }}
        />
      </button>
      {open && <Zoom src={src} alt={alt} onClose={() => setOpen(false)} />}
    </>
  );
}

function Zoom({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const [full, setFull] = useState(false);
  const dialog = useRef<HTMLDialogElement | null>(null);

  function toggle(e: MouseEvent<HTMLButtonElement>) {
    const box = dialog.current;
    const img = e.currentTarget.querySelector("img");
    if (!box || !img) return setFull(!full);
    // Garde sous le curseur le point cliqué quand on passe en taille réelle.
    const r = img.getBoundingClientRect();
    const rx = (e.clientX - r.left) / r.width;
    const ry = (e.clientY - r.top) / r.height;
    const zoomIn = !full;
    setFull(zoomIn);
    if (!zoomIn) return;
    requestAnimationFrame(() => {
      const n = img.getBoundingClientRect();
      box.scrollLeft += n.left + rx * n.width - e.clientX;
      box.scrollTop += n.top + ry * n.height - e.clientY;
    });
  }

  return (
    <dialog
      ref={(d) => {
        dialog.current = d;
        if (d && !d.open) d.showModal();
      }}
      className={full ? "zoom full" : "zoom"}
      aria-label="Visuel en grand"
      onClose={onClose}
    >
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: le clavier ferme avec Échap ou le bouton Fermer. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: clic sur le fond pour fermer. */}
      <div
        className="zoom-stage"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <button
          type="button"
          className="zoom-img"
          aria-label={full ? "Ajuster à l'écran" : "Voir en taille réelle"}
          onClick={toggle}
        >
          <img src={src} alt={alt} />
        </button>
      </div>
      <button type="button" className="zoom-close pill sm" onClick={() => dialog.current?.close()}>
        Fermer ✕
      </button>
    </dialog>
  );
}
