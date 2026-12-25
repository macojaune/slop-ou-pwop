import { Check, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { track } from "./audience";

export function ShareGame() {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  async function share() {
    const url = new URL("/", window.location.origin).href;
    setBusy(true);
    try {
      if (navigator.share) {
        try {
          await navigator.share({ title: "Slop ou Pwòp", url });
          track({ name: "share", data: { method: "native" } });
          return;
        } catch (error) {
          if (error instanceof Error && error.name === "AbortError") return;
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        track({ name: "share", data: { method: "copy" } });
      } catch {
        if (input.current) input.current.value = url;
        dialog.current?.showModal();
        input.current?.select();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="share-game">
      <button
        type="button"
        className="pill dark"
        aria-label="Partager le jeu"
        title="Partager le jeu"
        onClick={share}
        disabled={busy}
      >
        {copied ? <Check size={18} aria-hidden="true" /> : <Share2 size={18} aria-hidden="true" />}
        <span>Partager</span>
      </button>
      <span className="share-status" role="status">
        {copied && "Lien copié !"}
      </span>
      <dialog className="box" ref={dialog} aria-labelledby="share-title">
        <h2 className="t" id="share-title">
          Partager le jeu
        </h2>
        <label>
          Copie ce lien pour le partager.
          <input ref={input} readOnly onFocus={(event) => event.target.select()} />
        </label>
        <button type="button" className="pill dark" onClick={() => dialog.current?.close()}>
          Fermer
        </button>
      </dialog>
    </div>
  );
}
