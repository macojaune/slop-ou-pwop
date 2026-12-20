import { anyApi, internalActionGeneric } from "convex/server";
import { type GenericId, v } from "convex/values";
import { requireAdmin } from "./admin";
import { type Context, internalMutation, internalQuery, mutation, query, type ReadContext } from "./db";
import { verifiedEmails } from "./identity";

const self = anyApi.zikak;
const id = v.id("rewards");
function config() {
  const origin = process.env.ZIKAK_API_ORIGIN?.replace(/\/$/, "");
  const token = process.env.ZIKAK_INTEGRATION_TOKEN;
  const points = Number(process.env.ZIKAK_POINTS_PER_VOTE ?? 1),
    cap = Number(process.env.ZIKAK_DAILY_CAP ?? 20);
  const configured =
    !!origin &&
    /^https:\/\/[\w.-]+(:\d+)?$/.test(origin) &&
    !!token &&
    !!process.env.CLERK_SECRET_KEY &&
    [points, cap].every((n) => Number.isSafeInteger(n) && n > 0);
  const enabled = configured && process.env.ZIKAK_SYNC_ENABLED === "true";
  return { configured, enabled, origin, token, points, cap };
}
export async function reward(
  ctx: Context,
  user: { subject: string; _id: GenericId<"users"> },
  voteId: GenericId<"votes">,
) {
  const { enabled, points, cap } = config();
  if (!enabled) return;
  const now = Date.now(),
    day = new Date(now - 4 * 3600000).toISOString().slice(0, 10);
  const rows = await ctx.db
    .query("rewards")
    .withIndex("day", (q) => q.eq("subject", user.subject).eq("day", day))
    .collect();
  const amount = Math.min(points, cap - rows.reduce((n, r) => n + r.amount, 0));
  if (amount <= 0) return;
  const id = await ctx.db.insert("rewards", {
    subject: user.subject,
    userId: user._id,
    voteId,
    day,
    amount,
    occurredAt: new Date(now).toISOString(),
    state: "pending",
    attempt: 0,
  });
  await ctx.db.patch(user._id, { zikak: "pending" });
  await ctx.scheduler.runAfter(0, self.send, { id });
}
export const claim = internalMutation({
  args: { id },
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    if (!config().enabled || !row || row.state === "sent" || (row.lease ?? 0) > Date.now()) return null;
    await ctx.db.patch(id, { lease: Date.now() + 90000 });
    return row;
  },
});
export const complete = internalMutation({
  args: { id, state: v.string(), receipt: v.optional(v.string()) },
  handler: async (ctx, { id, state, receipt }) => {
    const row = await ctx.db.get(id);
    if (!row || row.state === "sent") return;
    await ctx.db.patch(id, { state, receipt, lease: undefined, attempt: row.attempt + 1 });
    await ctx.db.patch(row.userId, { zikak: state });
    if ((state === "retry" || state === "identity_unresolved") && row.attempt < 6)
      await ctx.scheduler.runAfter(30000 * 2 ** row.attempt, self.send, { id });
  },
});
export function outcome(status: number, error?: string) {
  if (status === 409 && error === "identity_unresolved") return "identity_unresolved";
  if (status >= 500 || status === 429 || status === 408) return "retry";
  return "blocked_" + status;
}
type Movement = { subject: string; voteId: string; amount: number; occurredAt: string; attempt: number };
export async function deliver(row: Movement, emails: string[]) {
  const { origin, token, enabled } = config();
  if (!enabled) return { state: "disabled" };
  async function request(path: string, data?: unknown) {
    const response = await fetch(origin + "/api/integrations/v1/" + path, {
      method: data ? "POST" : "GET",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: data ? JSON.stringify(data) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    const body = await response.json().catch(() => null);
    return { status: response.status, body };
  }
  const batch_id = "vote-" + row.voteId;
  const path = "point-batches/" + encodeURIComponent(batch_id);
  function receipt({ status, body }: Awaited<ReturnType<typeof request>>, app?: string) {
    if (status !== 200) return { state: outcome(status, body?.error) };
    if (
      body?.applied !== true ||
      body.batch_id !== batch_id ||
      body.entries_count !== 1 ||
      !body.application_id ||
      (app && app !== body.application_id) ||
      !body.applied_at
    )
      return { state: "invalid_receipt" };
    return { state: "sent", receipt: JSON.stringify(body) };
  }
  if (row.attempt) {
    const previous = await request(path);
    if (previous.status !== 404) return receipt(previous);
  }
  const subject_id = row.subject;
  const identity = await request("subjects/resolve", {
    subject_id,
    emails: [...new Set(emails.map((e) => e.trim().toLowerCase()))]
      .slice(0, 10)
      .map((address) => ({ address, verified: true, verification_source: "clerk" })),
  });
  if (identity.status !== 200) return { state: outcome(identity.status, identity.body?.error) };
  if (
    identity.body?.subject_id !== subject_id ||
    !identity.body.application_id ||
    identity.body.can_sync_points !== true
  )
    return { state: "identity_unresolved" };
  const entries = [
    { subject_id, reference: batch_id, amount: row.amount, reason: "vote", occurred_at: row.occurredAt },
  ];
  return receipt(await request("point-batches", { batch_id, entries }), identity.body.application_id);
}
export const send = internalActionGeneric({
  args: { id },
  handler: async (ctx, { id }) => {
    const row = await ctx.runMutation(self.claim, { id });
    if (!row) return;
    let result: { state: string; receipt?: string } = { state: "retry" };
    try {
      result = await deliver(row, await verifiedEmails(row.subject));
    } catch {
      /* Une reprise relit le reçu avant toute écriture. */
    }
    await ctx.runMutation(self.complete, { id, ...result });
  },
});
async function summary(ctx: ReadContext) {
  const { configured, enabled, points, cap } = config();
  const rows = await ctx.db.query("rewards").collect();
  const states: Record<string, number> = {};
  for (const r of rows) states[r.state] = (states[r.state] ?? 0) + 1;
  return { configured, enabled, points, cap, states, pending: rows.length - (states.sent ?? 0) };
}
async function retry(ctx: Context) {
  if (!config().enabled) return { scheduled: 0 };
  const rows = (await ctx.db.query("rewards").collect()).filter((r) => r.state !== "sent").slice(0, 100);
  for (const r of rows) await ctx.scheduler.runAfter(0, self.send, { id: r._id });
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
