import { AwsClient } from "aws4fetch";
import { type Auth, actionGeneric } from "convex/server";
import { ConvexError, v } from "convex/values";
import { mutation, query, totals } from "./db";
import { metadata, status, taxonomy } from "./schema";

async function requireAdmin(ctx: { auth: Auth }) {
  const user = await ctx.auth.getUserIdentity();
  if (user?.role !== "admin") throw new ConvexError("Accès refusé.");
  return user.subject;
}
export const queue = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return {
      submissions: await ctx.db
        .query("submissions")
        .withIndex("status", (q) => q.eq("status", "pending"))
        .collect(),
      requests: await ctx.db
        .query("removalRequests")
        .withIndex("status", (q) => q.eq("status", "pending"))
        .collect(),
      visuals: await ctx.db.query("visuals").collect(),
    };
  },
});
export const reject = mutation({
  args: { id: v.id("submissions") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    if ((await ctx.db.get(id))?.status !== "pending") throw new ConvexError("Déjà traité.");
    await ctx.db.patch(id, { status: "rejected" });
  },
});
export const close = mutation({
  args: { id: v.id("removalRequests") },
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    await ctx.db.patch(id, { status: "closed" });
  },
});
export const moderate = mutation({
  args: { id: v.id("visuals"), status },
  handler: async (ctx, { id, status }) => {
    await requireAdmin(ctx);
    const current = await ctx.db.get(id);
    if (!current || current.status === "removed") throw new ConvexError("Visuel supprimé.");
    const delta = Number(status === "published") - Number(current.status === "published");
    if (delta) {
      const counts = await Promise.all(["yes", "no", "unsure"].map((k) => totals.count(ctx, id + k)));
      await totals.add(ctx, "visuals", delta);
      const n = counts.reduce((sum, n) => sum + n, 0);
      if (n) await totals.add(ctx, "votes", delta * n);
    }
    await ctx.db.patch(
      id,
      status === "published" ? { status, publishedOnSiteAt: Date.now() } : { status },
    );
  },
});
export const publish = mutation({
  args: { id: v.id("submissions"), ...metadata },
  handler: async (ctx, { id, ...data }) => {
    const createdBy = await requireAdmin(ctx);
    const row = await ctx.db.get(id);
    if (
      row?.status !== "pending" ||
      !Object.entries(taxonomy).every(([k, list]) => list.includes(data[k as keyof typeof taxonomy])) ||
      ![data.businessName, data.accountHandle].every((x) => x.trim() && x.length <= 60) ||
      data.text.length > 2000 ||
      !Number.isFinite(data.publishedAt) ||
      data.publishedAt <= 0 ||
      data.publishedAt > Date.now() ||
      ![data.width, data.height].every((n) => Number.isInteger(n) && n > 0 && n <= 16000) ||
      !/^images\/[a-f0-9-]{36}\.png$/.test(data.imageKey)
    )
      throw new ConvexError("Publication invalide.");
    const visualId = await ctx.db.insert("visuals", {
      ...data,
      sourceUrl: row.url,
      fixture: false,
      createdBy,
      status: "published",
      publishedOnSiteAt: Date.now(),
    });
    await totals.inc(ctx, "visuals");
    await ctx.db.patch(id, { visualId, status: "accepted" });
  },
});
export async function signed(imageKey: string) {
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
      headers: { "Content-Type": "image/png" },
      aws: { signQuery: true, allHeaders: true },
    },
  );
  return { imageKey, url: request.url };
}
export const upload = actionGeneric({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return signed(`images/${crypto.randomUUID()}.png`);
  },
});
