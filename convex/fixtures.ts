import { internalActionGeneric } from "convex/server";
import { v } from "convex/values";
import data from "../seed/data.json";
import { signed } from "./admin";
import { internalMutation, totals } from "./db";

function key(index: number) {
  if (
    !process.env.CONVEX_CLOUD_URL ||
    process.env.SEED_DEV_URL !== process.env.CONVEX_CLOUD_URL ||
    !data[index] ||
    !Number.isInteger(index)
  )
    throw Error("Seed DEV désactivé");
  return `fixtures/${index}.png`;
}
export const upload = internalActionGeneric({
  args: { index: v.number() },
  handler: async (_, args) => signed(key(args.index)),
});
export const insert = internalMutation({
  args: { index: v.number() },
  handler: async (ctx, { index }) => {
    const imageKey = key(index);
    if (
      await ctx.db
        .query("visuals")
        .withIndex("image", (q) => q.eq("imageKey", imageKey))
        .unique()
    )
      return;
    const { yes, slop, ...row } = data[index];
    const id = await ctx.db.insert("visuals", {
      ...row,
      imageKey,
      width: 800,
      height: 1000,
      createdBy: "seed",
      sourceUrl: "",
      fixture: true,
      status: "published",
      publishedOnSiteAt: Date.now(),
    });
    await totals.inc(ctx, "visuals");
    await totals.add(ctx, "votes", 100);
    const no = Math.round((100 - yes) * 0.7);
    const bad = Math.round(((100 - no) * slop) / 100);
    await ctx.db.patch(id, {
      counts: { yes, no, unsure: 100 - yes - no, slop: bad, pwop: 100 - no - bad, total: 100 },
    });
    for (const [name, n] of Object.entries({
      yes,
      no,
      unsure: 100 - yes - no,
      slop: bad,
      pwop: 100 - no - bad,
    }))
      if (n) await totals.add(ctx, id + name, n);
  },
});

// Retire les 16 visuels fictifs, leurs votes et leurs compteurs (DEV, même garde que le seed).
export const purge = internalMutation({
  args: {},
  handler: async (ctx) => {
    key(0);
    const rows = (await ctx.db.query("visuals").collect()).filter((row) => row.fixture);
    const ids = new Set(rows.map((row) => row._id));
    const votes = (await ctx.db.query("votes").collect()).filter((vote) => ids.has(vote.visualId));
    for (const vote of votes) await ctx.db.delete(vote._id);
    for (const row of rows) {
      const counts = await Promise.all(
        ["yes", "no", "unsure"].map((k) => totals.count(ctx, row._id + k)),
      );
      const n = counts.reduce((sum, n) => sum + n, 0);
      if (row.status === "published") {
        await totals.add(ctx, "visuals", -1);
        if (n) await totals.add(ctx, "votes", -n);
      }
      for (const name of ["yes", "no", "unsure", "pwop", "slop"])
        await totals.reset(ctx, row._id + name);
      await ctx.db.delete(row._id);
    }
    return { visuals: rows.length, votes: votes.length };
  },
});
