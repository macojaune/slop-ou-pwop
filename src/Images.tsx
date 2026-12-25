import { useAction, useMutation } from "convex/react";
import { type FormEvent, useEffect, useState } from "react";
import { api } from "./api";
import { track } from "./audience";
export async function resize(file: Blob) {
  if (file.size > 15 * 1024 ** 2) throw Error();
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const body = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!body) throw Error();
  return { body, width: canvas.width, height: canvas.height };
}
function Thumb({ file }: { file: Blob }) {
  const [url, set] = useState<string>();
  useEffect(() => {
    const u = URL.createObjectURL(file);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return <img src={url} alt="Aperçu de la proposition" />;
}
export function Images({
  files,
  set,
  max = 1,
  disabled = false,
}: {
  files: Blob[];
  set: (files: Blob[]) => void;
  max?: number;
  disabled?: boolean;
}) {
  const [error, warn] = useState("");
  function add(list: FileList) {
    if (disabled || !list.length) return;
    const incoming = Array.from(list);
    if (
      (max > 1 && files.length + incoming.length > max) ||
      incoming.length > max ||
      incoming.some(
        (f) => !["image/png", "image/jpeg", "image/webp"].includes(f.type) || f.size > 15 * 1024 ** 2,
      )
    ) {
      warn("Vérifie le nombre, le format et la taille des images.");
      return;
    }
    set(max === 1 ? incoming : [...files, ...incoming]);
    warn("");
  }
  return (
    <fieldset
      className="upload-area"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        add(e.dataTransfer.files);
      }}
      onPaste={(e) => add(e.clipboardData.files)}
    >
      <label>
        Dépose, colle ou choisis {max === 1 ? "une image" : "tes images"}
        <small>
          PNG, JPG ou WebP · 15 Mo max · {max} fichier{max > 1 ? "s" : ""}
        </small>
        <input
          type="file"
          disabled={disabled}
          accept="image/png,image/jpeg,image/webp"
          multiple={max > 1}
          onChange={(e) => {
            if (e.target.files) add(e.target.files);
            e.target.value = "";
          }}
        />
      </label>
      {files.map((file, i) => (
        <button
          type="button"
          disabled={disabled}
          key={file.size + "-" + String(i)}
          onClick={() => set(files.filter((f) => f !== file))}
        >
          <Thumb file={file} />
          Retirer
        </button>
      ))}
      <span role="alert">{error}</span>
    </fieldset>
  );
}
export function Proposal() {
  const [files, set] = useState<Blob[]>([]);
  const [busy, lock] = useState(false),
    [message, say] = useState("");
  const propose = useMutation(api.game.propose),
    send = useAction(api.game.proposeImage);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      d = new FormData(form),
      data = { url: String(d.get("url")).trim(), note: String(d.get("note")).trim() };
    lock(true);
    let n = 0;
    try {
      if (!files.length) {
        await propose(data);
        track({ name: "proposal", data: { kind: "link" } });
      }
      for (const file of files) {
        say("Envoi en cours…");
        await send({ ...data, image: await (await resize(file)).body.arrayBuffer() });
        track({ name: "proposal", data: { kind: data.url ? "both" : "image" } });
        set(files.slice(++n));
      }
      form.reset();
      say("Merci, envoi reçu en modération.");
    } catch {
      say(n + " image(s) reçue(s). Vérifie les fichiers et le lien ou réessaie plus tard.");
    } finally {
      lock(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <Images files={files} set={set} max={10} disabled={busy} />
      <label>
        Lien du post {files.length > 0 && "(facultatif)"}
        <input name="url" type="url" required={!files.length} placeholder="https://instagram.com/p/…" />
      </label>
      <label>
        Note (facultative)
        <textarea name="note" maxLength={500} />
      </label>
      <button className="pill primary" disabled={busy} type="submit">
        Proposer {files.length > 1 ? files.length + " visuels" : "ce visuel"}
      </button>
      <span role="status">{message}</span>
    </form>
  );
}
