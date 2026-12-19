import { ConvexError, v } from "convex/values";
import { type Context, limits, mutation, query, totals } from "./db";
import { proof, voteFields } from "./schema";

function check(valid: unknown) {
  if (!valid) throw new ConvexError("Données invalides.");
}
async function hash(id: string) {
  check(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id));
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id))),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}
async function throttle(ctx: Context, id: string, name: "vote" | "form") {
  const key = await hash(id);
  if (!(await limits.limit(ctx, name, { key })).ok)
    throw new ConvexError("Trop de tentatives. Réessaie plus tard.");
  return key;
}
export const gallery = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("visuals")
      .withIndex("visible", (q) => q.eq("status", "published"))
      .order("desc")
      .collect();
    return Promise.all(
      rows.map(async ({ createdBy, status, imageKey, ...row }) => {
        const [yes, no, unsure, pwop, slop] = await Promise.all(
          ["yes", "no", "unsure", "pwop", "slop"].map((k) => totals.count(ctx, row._id + k)),
        );
        return {
          ...row,
          image: `${process.env.R2_PUBLIC_URL}/${imageKey}`,
          yes,
          no,
          unsure,
          pwop,
          slop,
          total: yes + no + unsure,
        };
      }),
    );
  },
});
export const mine = query({
  args: { device: v.string() },
  handler: async (ctx, { device }) => {
    const key = await hash(device);
    const rows = await ctx.db
      .query("votes")
      .withIndex("device", (q) => q.eq("deviceId", key))
      .collect();
    return rows.map(({ visualId, ai, verdict }) => ({ visualId, ai, verdict }));
  },
});
export const vote = mutation({
  args: { ...voteFields, device: v.string() },
  handler: async (ctx, { device, ...data }) => {
    const { visualId, ai, verdict } = data;
    check((ai === "no") === (verdict === null));
    check((await ctx.db.get(visualId))?.status === "published");
    const deviceId = await throttle(ctx, device, "vote");
    if (
      await ctx.db
        .query("votes")
        .withIndex("device", (q) => q.eq("deviceId", deviceId).eq("visualId", visualId))
        .unique()
    )
      throw new ConvexError("Déjà voté.");
    await ctx.db.insert("votes", { ...data, deviceId });
    await totals.inc(ctx, "votes");
    await totals.add(ctx, visualId + ai, 1);
    if (verdict) await totals.add(ctx, visualId + verdict, 1);
  },
});
function urlOf(value: string) {
  const url = new URL(value);
  check(value.length <= 2048 && url.protocol === "https:" && !url.username && !url.password);
  return url;
}
export const propose = mutation({
  args: { device: v.string(), url: v.string(), note: v.string() },
  handler: async (ctx, { device, url, note }) => {
    const { hostname, pathname } = urlOf(url);
    check(
      note.length <= 500 &&
        (/^(www\.)?instagram\.com$/.test(hostname)
          ? /^\/(p|reel|tv)\/[\w-]+/.test(pathname)
          : /^(www\.|m\.)?facebook\.com$/.test(hostname) &&
            /\/(posts|share|reel|videos|photos)\/[^/]+|^\/(photo|story|permalink)\.php/.test(pathname)),
    );
    await ctx.db.insert("submissions", {
      deviceId: await throttle(ctx, device, "form"),
      note,
      url,
      status: "pending",
    });
  },
});
export const remove = mutation({
  args: { ...proof, device: v.string() },
  handler: async (ctx, { device, ...data }) => {
    urlOf(data.proofUrl);
    check(
      [data.contact, data.reason].every((s) => s.trim() && s.length <= 1000) &&
        (await ctx.db.get(data.visualId))?.status === "published",
    );
    await throttle(ctx, device, "form");
    await ctx.db.insert("removalRequests", { ...data, status: "pending" });
  },
});

export const stats = query({
  args: {},
  handler: async (ctx) => ({
    visuals: await totals.count(ctx, "visuals"),
    votes: await totals.count(ctx, "votes"),
  }),
});
