import { AwsClient } from "aws4fetch";
import { type Auth, actionGeneric, anyApi } from "convex/server";
import { ConvexError, type Infer, v } from "convex/values";
import {
  type Context,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type ReadContext,
  totals,
} from "./db";
import { zero } from "./game";
import { metadata, status, taxonomy } from "./schema";

// Chaque opération d'admin existe en deux portes : Clerk (site /admin) et jeton (CLI, via http.ts).
// La logique est partagée ; seule l'identification change.
export async function requireAdmin(ctx: { auth: Auth }) {
  const user = await ctx.auth.getUserIdentity();
  if (user?.role !== "admin") throw new ConvexError("Accès refusé.");
  return user.subject;
}
const fields = v.object(metadata);
type Fields = Infer<typeof fields>;
export const imageTypes = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" } as const;
export type ImageExt = keyof typeof imageTypes;

function validate(data: Fields) {
  if (
    !Object.entries(taxonomy).every(([k, list]) => list.includes(data[k as keyof typeof taxonomy])) ||
    ![data.businessName, data.accountHandle].every((x) => x.trim() && x.length <= 60) ||
    data.text.length > 2000 ||
    !Number.isFinite(data.publishedAt) ||
    data.publishedAt <= 0 ||
    data.publishedAt > Date.now() ||
    ![data.width, data.height].every((n) => Number.isInteger(n) && n > 0 && n <= 16000) ||
    !/^images\/[a-f0-9-]{36}\.(png|jpg|webp)$/.test(data.imageKey)
  )
    throw new ConvexError("Publication invalide.");
}
function sourceOf(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConvexError("Lien source invalide.");
  }
  if (value.length > 2048 || url.protocol !== "https:" || url.username || url.password)
    throw new ConvexError("Lien source invalide.");
  return value;
}
async function insertVisual(ctx: Context, data: Fields, sourceUrl: string, createdBy: string) {
  validate(data);
  const visualId = await ctx.db.insert("visuals", {
    counts: zero,
    ...data,
    sourceUrl: sourceOf(sourceUrl),
    fixture: false,
    createdBy,
    status: "published",
    publishedOnSiteAt: Date.now(),
  });
  await totals.inc(ctx, "visuals");
  return visualId;
}

const submissionId = v.id("submissions");
const requestId = v.id("removalRequests");
const visualId = v.id("visuals");

const ops = {
  async queue(ctx: ReadContext) {
    return {
      submissions: await ctx.db
        .query("submissions")
        .withIndex("status", (q) => q.eq("status", "pending"))
        .collect(),
      requests: await ctx.db
        .query("removalRequests")
        .withIndex("status", (q) => q.eq("status", "pending"))
        .collect(),
      visuals: (await ctx.db.query("visuals").order("desc").collect()).map((row) => ({
        ...row,
        image: process.env.R2_PUBLIC_URL + "/" + row.imageKey,
      })),
    };
  },
  async reject(ctx: Context, id: Infer<typeof submissionId>) {
    const row = await ctx.db.get(id);
    if (row?.status !== "pending") throw new ConvexError("Déjà traité.");
    if (row.storageId) await ctx.storage.delete(row.storageId);
    await ctx.db.patch(id, { status: "rejected", storageId: undefined });
  },
  async close(ctx: Context, id: Infer<typeof requestId>, hide = false) {
    const request = await ctx.db.get(id);
    if (request?.status !== "pending") throw new ConvexError("Demande déjà traitée.");
    if (hide) await ops.moderate(ctx, request.visualId, "hidden");
    await ctx.db.patch(id, { status: "closed" });
  },
  async moderate(ctx: Context, id: Infer<typeof visualId>, next: Infer<typeof status>) {
    const current = await ctx.db.get(id);
    if (!current || current.status === "removed") throw new ConvexError("Visuel supprimé.");
    const delta = Number(next === "published") - Number(current.status === "published");
    if (delta) {
      const counts = await Promise.all(["yes", "no", "unsure"].map((k) => totals.count(ctx, id + k)));
      await totals.add(ctx, "visuals", delta);
      const n = counts.reduce((sum, n) => sum + n, 0);
      if (n) await totals.add(ctx, "votes", delta * n);
    }
    await ctx.db.patch(
      id,
      next === "published" ? { status: next, publishedOnSiteAt: Date.now() } : { status: next },
    );
  },
  async publish(
    ctx: Context,
    id: Infer<typeof submissionId>,
    data: Fields,
    createdBy: string,
    sourceUrl?: string,
  ) {
    const row = await ctx.db.get(id);
    if (row?.status !== "pending") throw new ConvexError("Publication invalide.");
    const visualId = await insertVisual(ctx, data, sourceUrl || row.url, createdBy);
    if (row.storageId) await ctx.storage.delete(row.storageId);
    await ctx.db.patch(id, { visualId, status: "accepted", storageId: undefined });
    return visualId;
  },
};

export const queue = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return ops.queue(ctx);
  },
});
export const reject = mutation({
  args: { id: submissionId },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    await ops.reject(ctx, id);
  },
});
export const close = mutation({
  args: { id: requestId, hide: v.optional(v.boolean()) },
  handler: async (ctx, { id, hide }) => {
    await requireAdmin(ctx);
    await ops.close(ctx, id, hide);
  },
});
export const moderate = mutation({
  args: { id: visualId, status },
  handler: async (ctx, { id, status }) => {
    await requireAdmin(ctx);
    await ops.moderate(ctx, id, status);
  },
});
export const publish = mutation({
  args: { id: submissionId, sourceUrl: v.optional(v.string()), ...metadata },
  handler: async (ctx, { id, sourceUrl, ...data }) => {
    const createdBy = await requireAdmin(ctx);
    await ops.publish(ctx, id, data, createdBy, sourceUrl);
  },
});

// Porte jeton : appelée uniquement par http.ts après vérification du jeton.
const actor = v.string();
export const queueAs = internalQuery({ args: { actor }, handler: (ctx) => ops.queue(ctx) });
export const rejectAs = internalMutation({
  args: { actor, id: submissionId },
  handler: (ctx, { id }) => ops.reject(ctx, id),
});
export const closeAs = internalMutation({
  args: { actor, id: requestId, hide: v.optional(v.boolean()) },
  handler: (ctx, { id, hide }) => ops.close(ctx, id, hide),
});
export const moderateAs = internalMutation({
  args: { actor, id: visualId, status },
  handler: (ctx, { id, status }) => ops.moderate(ctx, id, status),
});
export const publishAs = internalMutation({
  args: { actor, id: submissionId, sourceUrl: v.optional(v.string()), ...metadata },
  handler: (ctx, { actor, id, sourceUrl, ...data }) => ops.publish(ctx, id, data, actor, sourceUrl),
});
export const createAs = internalMutation({
  args: { actor, sourceUrl: v.string(), ...metadata },
  handler: (ctx, { actor, sourceUrl, ...data }) => insertVisual(ctx, data, sourceUrl, actor),
});

export async function signed(imageKey: string, contentType: string = imageTypes.png) {
  const { R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_URL } =
    process.env;
  if (!R2_ACCOUNT_ID || !R2_BUCKET || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_PUBLIC_URL)
    throw new ConvexError("Configuration R2 manquante.");
  const client = new AwsClient({
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
  });
  const request = await client.sign(
    "https://" +
      R2_ACCOUNT_ID +
      ".r2.cloudflarestorage.com/" +
      R2_BUCKET +
      "/" +
      imageKey +
      "?X-Amz-Expires=300",
    {
      method: "PUT",
      headers: { "Content-Type": contentType },
      aws: { signQuery: true, allHeaders: true },
    },
  );
  return { imageKey, url: request.url, contentType, publicUrl: `${R2_PUBLIC_URL}/${imageKey}` };
}
export function newImage(ext: ImageExt = "png") {
  if (!(ext in imageTypes)) throw new ConvexError("Format d'image refusé.");
  return signed(`images/${crypto.randomUUID()}.${ext}`, imageTypes[ext]);
}
export const upload = actionGeneric({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return newImage("png");
  },
});

export const privateId = internalQuery({
  args: { id: submissionId },
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    if (row?.status !== "pending" || !row.storageId) throw new ConvexError("Image indisponible.");
    return row.storageId;
  },
});
export const preview = actionGeneric({
  args: { id: submissionId },
  handler: async (ctx, { id }): Promise<ArrayBuffer> => {
    await requireAdmin(ctx);
    const file = await ctx.storage.get(await ctx.runQuery(anyApi.admin.privateId, { id }));
    if (!file) throw new ConvexError("Image indisponible.");
    return file.arrayBuffer();
  },
});
