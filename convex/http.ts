import { anyApi, httpActionGeneric, httpRouter } from "convex/server";
import { ConvexError } from "convex/values";
import { type ImageExt, newImage } from "./admin";

// API admin pour la CLI (cli/slop.ts) et les agents. Une seule route : POST /admin {op, args}.
// Jetons : ADMIN_API_TOKENS_SHA256 côté Convex, liste d'empreintes SHA-256 séparées par des virgules.
// Aucun jeton configuré = API fermée.
const admin = anyApi.admin;

async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, "0")).join("");
}
export async function actorOf(header: string | null) {
  const token = header?.match(/^Bearer (\S{32,})$/)?.[1];
  const allowed = (process.env.ADMIN_API_TOKENS_SHA256 ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[a-f0-9]{64}$/.test(s));
  if (!token || !allowed.length) return null;
  const hash = await sha256(token);
  return allowed.includes(hash) ? `cli:${hash.slice(0, 8)}` : null;
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

const http = httpRouter();
http.route({
  path: "/admin",
  method: "POST",
  handler: httpActionGeneric(async (ctx, request) => {
    const actor = await actorOf(request.headers.get("Authorization"));
    if (!actor) return json({ error: "Accès refusé." }, 401);
    let body: { op?: unknown; args?: Record<string, unknown> };
    try {
      body = await request.json();
    } catch {
      return json({ error: "JSON invalide." }, 400);
    }
    const args = { ...(body.args ?? {}), actor };
    try {
      switch (body.op) {
        case "zikak":
          return json(await ctx.runQuery(anyApi.zikak.statusAs, {}));
        case "zikak-retry":
          return json(await ctx.runMutation(anyApi.zikak.restartAs, {}));
        case "newsletter":
          return json(await ctx.runQuery(anyApi.news.statusAs, {}));
        case "newsletter-retry":
          return json(await ctx.runMutation(anyApi.news.restartAs, {}));
        case "whoami":
          return json({ actor });
        case "queue":
          return json(await ctx.runQuery(admin.queueAs, { actor }));
        case "preview": {
          const file = await ctx.storage.get(await ctx.runQuery(admin.privateId, { id: body.args?.id }));
          return file
            ? new Response(file, {
                headers: { "Cache-Control": "no-store", "Content-Type": "application/octet-stream" },
              })
            : json({ error: "Image absente" }, 404);
        }
        case "upload":
          return json(await newImage(((body.args?.ext as string) ?? "png") as ImageExt));
        case "create":
          return json({ id: await ctx.runMutation(admin.createAs, args) });
        case "publish":
          return json({ id: await ctx.runMutation(admin.publishAs, args) });
        case "reject":
          await ctx.runMutation(admin.rejectAs, args);
          return json({ ok: true });
        case "close":
          await ctx.runMutation(admin.closeAs, args);
          return json({ ok: true });
        case "moderate":
          await ctx.runMutation(admin.moderateAs, args);
          return json({ ok: true });
        default:
          return json({ error: "Opération inconnue." }, 400);
      }
    } catch (error) {
      const message =
        error instanceof ConvexError
          ? String(error.data)
          : error instanceof Error
            ? error.message
            : String(error);
      return json({ error: message }, 400);
    }
  }),
});
export default http;
