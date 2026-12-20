import { actionGeneric, anyApi, internalActionGeneric } from "convex/server";
import { ConvexError, v } from "convex/values";
import { consent, privacy } from "../src/consent";
import { requireAdmin } from "./admin";
import { type Context, internalMutation, internalQuery, mutation, query, type ReadContext } from "./db";
import { verifiedEmails } from "./identity";

const self = anyApi.news;
const source = v.union(v.literal("bloc"), v.literal("inscription"), v.literal("connexion"));
const args = { enabled: v.boolean(), source };
const id = v.id("users");
const configured = () =>
  !!process.env.BREVO_API_KEY &&
  Number.isSafeInteger(Number(process.env.BREVO_LIST_ID)) &&
  Number(process.env.BREVO_LIST_ID) > 0;
async function current(ctx: ReadContext) {
  const auth = await ctx.auth.getUserIdentity();
  if (!auth) throw new ConvexError("Connexion requise.");
  return ctx.db
    .query("users")
    .withIndex("subject", (q) => q.eq("subject", auth.subject))
    .unique();
}
export const preference = query({
  args: {},
  handler: async (ctx) => {
    const row = await current(ctx);
    return row ? { enabled: row.newsletter } : null;
  },
});
export const change = actionGeneric({
  args,
  handler: async (ctx, data) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Connexion requise.");
    const email = data.enabled ? (await verifiedEmails(identity.subject))[0] : undefined;
    if (data.enabled && !email) throw new ConvexError("Vérifie ton adresse email.");
    await ctx.runMutation(self.record, { ...data, email });
  },
});
export const record = internalMutation({
  args: { ...args, email: v.optional(v.string()) },
  handler: async (ctx, { email, enabled, source }) => {
    const row = await current(ctx);
    if (!row || (!email && enabled)) throw new ConvexError("Compte indisponible.");
    await ctx.db.patch(row._id, { newsSeen: true });
    if (enabled === row.newsletter) return;
    const address = email ?? row.newsEmail;
    if (!address) throw new ConvexError("Adresse absente.");
    const revision = await ctx.db.insert("consents", {
      subject: row.subject,
      email: address,
      enabled,
      source,
      at: Date.now(),
      text: consent + " " + privacy,
    });
    await ctx.db.patch(row._id, {
      newsletter: enabled,
      newsEmail: address,
      revision,
      newsPending: true,
    });
    if (configured()) await ctx.scheduler.runAfter(0, self.send, { id: row._id });
  },
});
export const claim = internalMutation({
  args: { id },
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    if (
      !configured() ||
      !row?.newsPending ||
      !row.newsEmail ||
      !row.revision ||
      (row.busyUntil ?? 0) > Date.now()
    )
      return null;
    await ctx.db.patch(id, { busyUntil: Date.now() + 60000 });
    return { email: row.newsEmail, enabled: row.newsletter, revision: row.revision };
  },
});
export const finish = internalMutation({
  args: { id, revision: v.id("consents"), ok: v.boolean() },
  handler: async (ctx, { id, revision, ok }) => {
    const row = await ctx.db.get(id);
    if (!row) return;
    await ctx.db.patch(id, { busyUntil: undefined, newsPending: row.revision !== revision || !ok });
    if (row.revision !== revision) await ctx.scheduler.runAfter(0, self.send, { id });
  },
});
export const send = internalActionGeneric({
  args: { id },
  handler: async (ctx, { id }) => {
    const row = await ctx.runMutation(self.claim, { id });
    if (!row) return;
    let ok = false;
    try {
      const list = Number(process.env.BREVO_LIST_ID);
      const response = await fetch(
        "https://api.brevo.com/v3/contacts" + (row.enabled ? "" : "/lists/" + list + "/contacts/remove"),
        {
          method: "POST",
          headers: { "api-key": process.env.BREVO_API_KEY ?? "", "Content-Type": "application/json" },
          redirect: "error",
          signal: AbortSignal.timeout(15000),
          body: JSON.stringify(
            row.enabled
              ? { email: row.email, listIds: [list], updateEnabled: true }
              : { emails: [row.email] },
          ),
        },
      );
      ok =
        response.ok &&
        (row.enabled || ((await response.json()).contacts?.success ?? []).includes(row.email));
    } finally {
      await ctx.runMutation(self.finish, { id, revision: row.revision, ok });
    }
  },
});
async function summary(ctx: ReadContext) {
  const rows = await ctx.db.query("users").collect();
  return {
    subscribed: rows.filter((r) => r.newsletter).length,
    pending: rows.filter((r) => r.newsPending).length,
    configured: configured(),
  };
}
async function retry(ctx: Context) {
  if (!configured()) return { scheduled: 0 };
  const rows = (await ctx.db.query("users").collect()).filter((r) => r.newsPending).slice(0, 100);
  for (const row of rows) await ctx.scheduler.runAfter(0, self.send, { id: row._id });
  return { scheduled: rows.length };
}
export const status = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return summary(ctx);
  },
});
export const restart = mutation({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return retry(ctx);
  },
});
export const statusAs = internalQuery({ args: {}, handler: summary });
export const restartAs = internalMutation({ args: {}, handler: retry });
