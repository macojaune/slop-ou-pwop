import { actionGeneric, anyApi } from "convex/server";
import { ConvexError, v } from "convex/values";
import { imageInfo } from "../cli/image";
import {
  type Context,
  internalMutation,
  limits,
  mutation,
  query,
  type ReadContext,
  totals,
  type Visual,
} from "./db";
import { proof, voteFields } from "./schema";
import { countVote, publicRewards, welcome } from "./zikak";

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

export const zero = { yes: 0, no: 0, unsure: 0, pwop: 0, slop: 0, total: 0 };
async function fromCounters(ctx: ReadContext, id: string) {
  const [yes, no, unsure, pwop, slop] = await Promise.all(
    ["yes", "no", "unsure", "pwop", "slop"].map((k) => totals.count(ctx, id + k)),
  );
  return { yes, no, unsure, pwop, slop, total: yes + no + unsure };
}
export const backfill = internalMutation({
  args: { dryRun: v.boolean() },
  handler: async (ctx, { dryRun }) => {
    const rows = await ctx.db.query("visuals").collect();
    let changed = 0,
      votes = 0;
    for (const row of rows) {
      const counts = await fromCounters(ctx, row._id);
      if (row.status === "published") votes += counts.total;
      if (
        !row.counts ||
        Object.entries(counts).some(([k, n]) => row.counts?.[k as keyof typeof counts] !== n)
      ) {
        changed++;
        if (!dryRun) await ctx.db.patch(row._id, { counts });
      }
    }
    return { rows: rows.length, changed, votes, global: await totals.count(ctx, "votes") };
  },
});
function published(ctx: ReadContext) {
  return ctx.db
    .query("visuals")
    .withIndex("visible", (q) => q.eq("status", "published"))
    .order("desc");
}
function card({ createdBy, status, imageKey, counts, ...row }: Visual) {
  return { ...row, image: process.env.R2_PUBLIC_URL + "/" + imageKey, ...(counts ?? zero) };
}
// Compatibilité des anciens onglets pendant le déploiement.
export const gallery = query({
  args: {},
  handler: async (ctx) => (await published(ctx).collect()).map(card),
});
const facets = ["sector", "occasion", "territory", "type"] as const;
const filter = v.optional(v.string());
export const page = query({
  args: {
    sector: filter,
    occasion: filter,
    territory: filter,
    type: filter,
    q: filter,
    sort: filter,
    page: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const rows = await published(ctx).collect();
    const counts: Record<string, Record<string, number>> = {};
    for (const k of facets) {
      const group: Record<string, number> = {};
      for (const row of rows)
        group[encodeURIComponent(row[k])] = (group[encodeURIComponent(row[k])] ?? 0) + 1;
      counts[k] = group;
    }
    function score(row: Visual) {
      const c = row.counts ?? zero;
      switch (args.sort) {
        case "yes":
          return Math.round((100 * c.yes) / (c.total || 1));
        case "pwop":
        case "slop":
          return Math.round((100 * c[args.sort]) / (c.pwop + c.slop || 1));
        case "publishedOnSiteAt":
          return row.publishedOnSiteAt;
        default:
          return c.total;
      }
    }
    const q = args.q?.trim().toLowerCase() ?? "";
    const matches = rows
      .filter(
        (r) =>
          facets.every((k) => !args[k] || r[k] === args[k]) &&
          [r.businessName, r.accountHandle, r.text].join(" ").toLowerCase().includes(q),
      )
      .sort((a, b) => score(b) - score(a));
    const pages = Math.max(1, Math.ceil(matches.length / 24));
    const page = Math.max(1, Math.min(pages, Math.floor(args.page || 1)));
    return {
      items: matches.slice(24 * (page - 1), 24 * page).map(card),
      page,
      pages,
      total: matches.length,
      all: rows.length,
      counts,
    };
  },
});
export const wall = query({
  args: {},
  handler: async (ctx) =>
    (await published(ctx).take(18)).map((r) => ({
      image: process.env.R2_PUBLIC_URL + "/" + r.imageKey,
    })),
});
export const choices = query({
  args: {},
  handler: async (ctx) =>
    (await published(ctx).collect()).map(({ _id, businessName, occasion }) => ({
      _id,
      businessName,
      occasion,
    })),
});
export async function account(ctx: Context) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError("Connexion requise.");
  const subject = identity.subject;
  const existing = await ctx.db
    .query("users")
    .withIndex("subject", (q) => q.eq("subject", subject))
    .unique();
  if (existing) return existing;
  const values = { subject, createdAt: Date.now(), newsletter: false, zikak: "disabled" };
  const user = { ...values, _id: await ctx.db.insert("users", values) };
  await welcome(ctx, user);
  return user;
}
export const register = mutation({
  args: {},
  handler: async (ctx) => {
    await account(ctx);
  },
});
async function historyFor(ctx: ReadContext) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return [];
  return ctx.db
    .query("votes")
    .withIndex("account", (q) => q.eq("subject", identity.subject))
    .collect();
}
function business(row: Visual) {
  return row.businessName.trim().toLowerCase();
}

function voteOrder(rows: Visual[], previous?: Visual) {
  // Si un commerce est majoritaire, commencer par lui permet de garder
  // assez de cartes des autres commerces pour séparer les siennes.
  const counts = new Map<string, number>();
  for (const row of rows) {
    const name = business(row);
    const count = (counts.get(name) ?? 0) + 1;
    counts.set(name, count);
    if (count > rows.length / 2) {
      rows = rows.filter((r) => business(r) === name).concat(rows.filter((r) => business(r) !== name));
      break;
    }
  }

  // Les cartes mises de côté appartiennent toutes au même commerce.
  // En reprendre une dès qu'un autre commerce s'intercale.
  const ordered: Visual[] = [];
  const deferred: Visual[] = [];
  let avoid = previous && business(previous);
  let cursor = 0;
  for (const row of rows) {
    const name = business(row);
    if (name === avoid) {
      deferred.push(row);
      continue;
    }
    ordered.push(row);
    if (cursor < deferred.length) ordered.push(deferred[cursor++]);
    else avoid = name;
  }
  return ordered.concat(deferred.slice(cursor));
}

export const deck = query({
  args: { selected: filter },
  handler: async (ctx, { selected }) => {
    const history = await historyFor(ctx);
    const voted = new Set(history.map((v) => v.visualId));
    const rows = await published(ctx).collect();
    const last = history.sort((a, b) => b._creationTime - a._creationTime)[0];
    const previous = rows.find((r) => r._id === last?.visualId);
    const next = voteOrder(
      rows.filter((r) => !voted.has(r._id)),
      previous,
    );
    const pos = Math.max(
      0,
      next.findIndex((r) => r._id === selected),
    );
    const upcoming = next.slice(pos, pos + 3);
    const items = new Set([...upcoming, ...next.slice(0, 3 - upcoming.length)]);
    // Garder le résultat précédent et la carte en cours d'animation.
    if (previous) items.add(previous);
    const current = rows.find((r) => r._id === selected);
    if (current) items.add(current);
    return {
      rewards: publicRewards(),
      remaining: next.length,
      done: rows.length - next.length,
      items: Array.from(items, card),
    };
  },
});
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const rows = await historyFor(ctx);
    return rows.map(({ visualId, ai, verdict }) => ({ visualId, ai, verdict }));
  },
});
export const vote = mutation({
  args: voteFields,
  handler: async (ctx, data) => {
    const user = await account(ctx);
    const { subject } = user;
    const { visualId, ai, verdict } = data;
    check((ai === "no") === (verdict === null));
    const row = await ctx.db.get(visualId);
    if (row?.status !== "published") throw new ConvexError("Visuel indisponible.");
    if (!(await limits.limit(ctx, "vote", { key: subject })).ok) throw new ConvexError("Trop de votes.");
    if (
      await ctx.db
        .query("votes")
        .withIndex("account", (q) => q.eq("subject", subject).eq("visualId", visualId))
        .unique()
    )
      throw new ConvexError("Déjà voté.");
    const voteId = await ctx.db.insert("votes", { ...data, subject });
    await countVote(ctx, user, voteId);
    const counts = row.counts ?? (await fromCounters(ctx, visualId));
    counts[ai]++;
    counts.total++;
    if (verdict) counts[verdict]++;
    await ctx.db.patch(visualId, { counts });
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
function validatePost(url: string, note: string) {
  check(note.length <= 500);
  if (!url) return;
  const { hostname, pathname } = urlOf(url);
  check(
    note.length <= 500 &&
      (/^(www\.)?instagram\.com$/.test(hostname)
        ? /^\/(p|reel|tv)\/[\w-]+/.test(pathname)
        : /^(www\.|m\.)?facebook\.com$/.test(hostname) &&
          /\/(posts|share|reel|videos|photos)\/[^/]+|^\/(photo|story|permalink)\.php/.test(pathname)),
  );
}
const proposal = { url: v.string(), note: v.string() };
export const propose = mutation({
  args: proposal,
  handler: async (ctx, { url, note }) => {
    const { subject } = await account(ctx);
    check(url);
    validatePost(url, note);
    if (!(await limits.limit(ctx, "form", { key: subject })).ok)
      throw new ConvexError("Trop de propositions.");
    await ctx.db.insert("submissions", { subject, note, url, status: "pending" });
  },
});
export const reserveImage = internalMutation({
  args: {},
  handler: async (ctx) => {
    const { subject } = await account(ctx);
    if (!(await limits.limit(ctx, "image", { key: subject })).ok)
      throw new ConvexError("Trop de propositions.");
    return subject;
  },
});
export const saveImage = internalMutation({
  args: { ...proposal, storageId: v.id("_storage"), subject: v.string() },
  handler: async (ctx, data) => {
    await ctx.db.insert("submissions", { ...data, status: "pending" });
  },
});
export const proposeImage = actionGeneric({
  args: { ...proposal, image: v.bytes() },
  handler: async (ctx, { image, ...data }) => {
    if (!(await ctx.auth.getUserIdentity())) throw new ConvexError("Connexion requise.");
    validatePost(data.url, data.note);
    check(image.byteLength <= 15 * 1024 * 1024);
    const { width, height, ext } = imageInfo(new Uint8Array(image));
    check(width > 0 && height > 0 && width <= 1800 && height <= 1800);
    const subject = await ctx.runMutation(anyApi.game.reserveImage, {});
    const storageId = await ctx.storage.store(
      new Blob([image], { type: ext === "jpg" ? "image/jpeg" : "image/" + ext }),
    );
    try {
      await ctx.runMutation(anyApi.game.saveImage, { ...data, subject, storageId });
    } catch (e) {
      await ctx.storage.delete(storageId);
      throw e;
    }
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
