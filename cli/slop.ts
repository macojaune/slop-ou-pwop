#!/usr/bin/env bun
// CLI d'administration de Slop ou Pwòp. Voir docs/CLI.md.
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { taxonomy } from "../convex/schema";
import { imageInfo } from "./image";

const HELP = `slop : administration de Slop ou Pwòp (cible : SLOP_API_URL)

Configuration (variables d'environnement, ou .env.local du dossier courant) :
  SLOP_API_URL       URL HTTP Convex du déploiement, ex. https://xxx.convex.site
  SLOP_ADMIN_TOKEN   jeton d'admin (empreinte enregistrée côté Convex)

Commandes :
  zikak | zikak-retry [--dry-run]
  newsletter | newsletter-retry [--dry-run]
  whoami                         vérifie le jeton
  taxonomy                       valeurs autorisées (secteur, occasion, territoire, type)
  queue                          propositions et demandes de retrait en attente
  visuals [--status <s>] [--search <q>]         liste les visuels (published | hidden | removed)
  add <image> [options]          envoie l'image (fichier ou URL https) et publie le visuel
  publish <submissionId> [image] [options]
                                 publie une proposition en attente (lien source = la proposition)
  reject <submissionId>          refuse une proposition
  hide-close <requestId>         masque et clôt en une opération
  close <requestId>              clôt une demande de retrait
  status <visualId> <published|hidden|removed>
                                 masque, republie ou supprime (définitif) un visuel

Options de add / publish :
  --business <nom>        nom du commerce (obligatoire, 60 car. max)
  --handle <crédit>       crédit affiché tel quel : @compte ou site (obligatoire)
  --source <url>          lien https du post d'origine (obligatoire pour add)
  --date <AAAA-MM-JJ>     date de publication du visuel d'origine (obligatoire)
  --sector <v>  --occasion <v>  --territory <v>  --type <v>   (voir taxonomy)
  --text <texte>          texte lisible sur le visuel (facultatif, 2000 car. max)
  --allow-same-source     accepte un 2e visuel avec le même lien (carrousel)
  --dry-run               vérifie tout sans envoyer ni publier

Sortie : JSON sur stdout. Code de sortie non nul en cas d'erreur.`;

type Args = Record<string, string | boolean | undefined>;
const MAX_BYTES = 15 * 1024 * 1024;

function fail(message: string): never {
  console.error(`Erreur : ${message}`);
  process.exit(1);
}
function config() {
  const url = process.env.SLOP_API_URL?.replace(/\/$/, "");
  const token = process.env.SLOP_ADMIN_TOKEN;
  if (!url || !token) fail("SLOP_API_URL et SLOP_ADMIN_TOKEN sont requis (voir docs/CLI.md).");
  return { url, token };
}
async function call<T>(op: string, args: Record<string, unknown> = {}): Promise<T> {
  const { url, token } = config();
  const response = await fetch(`${url}/admin`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ op, args }),
  });
  if (op === "preview" && response.ok) return (await response.arrayBuffer()) as T;
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) fail(body.error ?? `HTTP ${response.status}`);
  return body;
}
function print(value: unknown) {
  console.log(JSON.stringify(value, null, 2));
}
async function readImage(source: string) {
  let bytes: Uint8Array;
  if (/^https:\/\//.test(source)) {
    const response = await fetch(source);
    if (!response.ok) fail(`téléchargement impossible (${response.status}) : ${source}`);
    bytes = new Uint8Array(await response.arrayBuffer());
  } else
    bytes = new Uint8Array(await readFile(source).catch(() => fail(`fichier introuvable : ${source}`)));
  if (bytes.length > MAX_BYTES) fail("image trop lourde (15 Mo max).");
  return { bytes, ...imageInfo(bytes) };
}
function metadataFrom(values: Args) {
  const need = (name: string) => {
    const value = values[name];
    if (typeof value !== "string" || !value.trim()) fail(`--${name} est obligatoire.`);
    return value.trim();
  };
  const date = need("date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail("--date attend AAAA-MM-JJ.");
  const publishedAt = Date.parse(`${date}T12:00:00Z`);
  if (!Number.isFinite(publishedAt) || publishedAt > Date.now()) fail("--date invalide ou future.");
  const picked = {
    sector: need("sector"),
    occasion: need("occasion"),
    territory: need("territory"),
    type: need("type"),
  };
  for (const [key, value] of Object.entries(picked))
    if (!taxonomy[key as keyof typeof taxonomy].includes(value))
      fail(
        `--${key} « ${value} » refusé. Valeurs : ${taxonomy[key as keyof typeof taxonomy].join(", ")}`,
      );
  return {
    businessName: need("business"),
    accountHandle: need("handle"),
    publishedAt,
    text: typeof values.text === "string" ? values.text : "",
    ...picked,
  };
}
async function sendImage(image: Awaited<ReturnType<typeof readImage>>) {
  const signed = await call<{ imageKey: string; url: string; contentType: string; publicUrl: string }>(
    "upload",
    { ext: image.ext },
  );
  const response = await fetch(signed.url, {
    method: "PUT",
    body: new Blob([image.bytes as Uint8Array<ArrayBuffer>]),
    headers: { "Content-Type": signed.contentType },
  });
  if (!response.ok) fail(`envoi R2 refusé (${response.status}).`);
  return signed;
}

type Visual = {
  accountHandle: string;
  text: string;
  _id: string;
  status: string;
  sourceUrl: string;
  businessName: string;
};
type Queue = { submissions: { _id: string; url: string }[]; requests: unknown[]; visuals: Visual[] };

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    business: { type: "string" },
    handle: { type: "string" },
    source: { type: "string" },
    date: { type: "string" },
    sector: { type: "string" },
    occasion: { type: "string" },
    territory: { type: "string" },
    type: { type: "string" },
    text: { type: "string" },
    status: { type: "string" },
    search: { type: "string" },
    "allow-same-source": { type: "boolean" },
    "dry-run": { type: "boolean" },
    help: { type: "boolean", short: "h" },
  },
});
const [command, ...rest] = positionals;

switch (values.help ? "help" : command) {
  case "zikak":
  case "zikak-retry":
    print(values["dry-run"] ? { dryRun: true, status: await call("zikak") } : await call(command));
    break;
  case "newsletter":
  case "newsletter-retry":
    print(values["dry-run"] ? { dryRun: true, status: await call("newsletter") } : await call(command));
    break;
  case "whoami":
    print(await call("whoami"));
    break;
  case "taxonomy":
    print(taxonomy);
    break;
  case "queue": {
    const { submissions, requests } = await call<Queue>("queue");
    print({ submissions, requests });
    break;
  }
  case "visuals": {
    const { visuals } = await call<Queue>("queue");
    const q = values.search?.toLowerCase() ?? "";
    print(
      visuals.filter(
        (row) =>
          (!values.status || row.status === values.status) &&
          [row.businessName, row.accountHandle, row.text].join(" ").toLowerCase().includes(q),
      ),
    );
    break;
  }
  case "add":
  case "publish": {
    const isAdd = command === "add";
    const [first, second] = rest;
    const source = isAdd ? first : second;
    if (!first) fail(`usage : slop ${isAdd ? "add <image>" : "publish <submissionId> [image]"} …`);
    const data = metadataFrom(values);
    let sourceUrl = "";
    if (isAdd) {
      sourceUrl = typeof values.source === "string" ? values.source : fail("--source est obligatoire.");
      if (!/^https:\/\//.test(sourceUrl)) fail("--source doit être une URL https.");
    }
    const { visuals, submissions } = await call<Queue>("queue");
    if (!isAdd) {
      const row = submissions.find((r) => r._id === first);
      if (!row) fail("Proposition introuvable.");
      sourceUrl = values.source || row.url;
      if (!/^https:\/\//.test(sourceUrl)) fail("Lien source obligatoire.");
    }
    const bytes = source ? null : new Uint8Array(await call<ArrayBuffer>("preview", { id: first }));
    const image = bytes ? { bytes, ...imageInfo(bytes) } : await readImage(source as string);

    if (isAdd && !values["allow-same-source"]) {
      const twin = visuals.find((row) => row.status !== "removed" && row.sourceUrl === sourceUrl);
      if (twin)
        fail(
          `un visuel existe déjà pour ce lien (${twin._id}). Ajoute --allow-same-source si c'est voulu.`,
        );
    }
    const preview = {
      ...data,
      sourceUrl: sourceUrl || undefined,
      width: image.width,
      height: image.height,
      ext: image.ext,
    };
    if (values["dry-run"]) {
      print({ dryRun: true, ...preview });
      break;
    }
    const signed = await sendImage(image);
    const payload = { ...data, imageKey: signed.imageKey, width: image.width, height: image.height };
    const { id } = isAdd
      ? await call<{ id: string }>("create", { ...payload, sourceUrl })
      : await call<{ id: string }>("publish", { ...payload, sourceUrl, id: first });
    print({ id, image: signed.publicUrl, ...preview });
    break;
  }
  case "hide-close":
    if (!rest[0]) fail("Identifiant de retrait obligatoire.");
    print(
      values["dry-run"]
        ? { dryRun: true, id: rest[0], hide: true }
        : await call("close", { id: rest[0], hide: true }),
    );
    break;
  case "reject":
  case "close":
    if (!rest[0]) fail(`usage : slop ${command} <id>`);
    print(
      values["dry-run"] ? { dryRun: true, command, id: rest[0] } : await call(command, { id: rest[0] }),
    );
    break;
  case "status": {
    const [id, status] = rest;
    if (!id || !["published", "hidden", "removed"].includes(status ?? ""))
      fail("usage : slop status <visualId> <published|hidden|removed>");
    print(values["dry-run"] ? { dryRun: true, id, status } : await call("moderate", { id, status }));
    break;
  }
  case "help":
  case undefined:
    console.log(HELP);
    break;
  default:
    fail(`commande inconnue « ${command} ». Lance slop --help.`);
}
