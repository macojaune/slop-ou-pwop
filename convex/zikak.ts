import { anyApi, internalActionGeneric } from "convex/server";
import { ConvexError, type GenericId, v } from "convex/values";
import { requireAdmin } from "./admin";
import { type Context, internalMutation, internalQuery, mutation, query, type ReadContext } from "./db";
import { verifiedEmails } from "./identity";

const self = anyApi.zikak;
const id = v.id("rewards");
const rules = { signupPoints: 5, votesPerBonus: 10, bonusPoints: 1, dailyCap: null };
function config() {
  const origin = process.env.ZIKAK_API_ORIGIN?.replace(/\/$/, "");
  const token = process.env.ZIKAK_INTEGRATION_TOKEN;
  const configured =
    !!origin && /^https:\/\/[\w.-]+(:\d+)?$/.test(origin) && !!token && !!process.env.CLERK_SECRET_KEY;
  const enabled = configured && process.env.ZIKAK_SYNC_ENABLED === "true";
  return { configured, enabled, origin, token };
}
type Player = { subject: string; _id: GenericId<"users">; zikakVotes?: number };

function rewardRules() {
  const { signupPoints, votesPerBonus, bonusPoints } = rules;
  return { signupPoints, votesPerBonus, bonusPoints };
}

export function publicRewards() {
  return config().enabled ? rewardRules() : null;
}

function willRetry(state: string, attempts: number) {
  return (state === "retry" || state === "identity_unresolved") && attempts <= 6;
}

/** Gains confirmés sur ce jeu uniquement. La lecture ne crée ni compte ni crédit. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Connexion requise.");
    const user = await ctx.db
      .query("users")
      .withIndex("subject", (q) => q.eq("subject", identity.subject))
      .unique();
    const totals = { earned: 0, pending: 0, blocked: 0 };
    if (user) {
      const rewards = await ctx.db
        .query("rewards")
        .withIndex("account", (q) => q.eq("subject", identity.subject).eq("userId", user._id))
        .collect();
      for (const { state, amount, attempt } of rewards) {
        if (state === "sent") totals.earned += amount;
        else if (state === "pending" || willRetry(state, attempt)) totals.pending += amount;
        else totals.blocked += amount;
      }
    }
    const { votesPerBonus } = rules;
    return {
      enabled: config().enabled,
      ...totals,
      ...rewardRules(),
      votesToBonus: votesPerBonus - ((user?.zikakVotes ?? 0) % votesPerBonus),
    };
  },
});

export async function welcome(ctx: Context, user: Player) {
  if (config().enabled) await enqueue(ctx, user, { kind: "welcome" });
}

export async function countVote(ctx: Context, user: Player, voteId: GenericId<"votes">) {
  if (!config().enabled) return;
  const votes = (user.zikakVotes ?? 0) + 1;
  await ctx.db.patch(user._id, { zikakVotes: votes });
  if (votes % rules.votesPerBonus === 0) await enqueue(ctx, user, { kind: "vote_bonus", voteId });
}

async function enqueue(
  ctx: Context,
  user: Player,
  event: { kind: "welcome" } | { kind: "vote_bonus"; voteId: GenericId<"votes"> },
) {
  const id = await ctx.db.insert("rewards", {
    subject: user.subject,
    userId: user._id,
    ...event,
    amount: event.kind === "welcome" ? rules.signupPoints : rules.bonusPoints,
    occurredAt: new Date().toISOString(),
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
    if (willRetry(state, row.attempt + 1))
      await ctx.scheduler.runAfter(30000 * 2 ** row.attempt, self.send, { id });
  },
});
export function outcome(status: number, error?: string) {
  if (status === 409 && error === "identity_unresolved") return "identity_unresolved";
  if (status >= 500 || status === 429 || status === 408) return "retry";
  return "blocked_" + status;
}
type Movement = {
  subject: string;
  kind?: "welcome" | "vote_bonus";
  voteId?: string;
  amount: number;
  occurredAt: string;
  attempt: number;
};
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
  // Les anciens mouvements gardent exactement leur référence et leur motif.
  const reason = row.kind ?? "vote";
  if (reason !== "welcome" && !row.voteId) return { state: "invalid_reference" };
  const batch_id = reason === "welcome" ? `welcome-${row.subject}` : `vote-${row.voteId}`;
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
    { subject_id, reference: batch_id, amount: row.amount, reason, occurred_at: row.occurredAt },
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
  const { configured, enabled } = config();
  const rows = await ctx.db.query("rewards").collect();
  const states: Record<string, number> = {};
  for (const r of rows) states[r.state] = (states[r.state] ?? 0) + 1;
  return { configured, enabled, ...rules, states, pending: rows.length - (states.sent ?? 0) };
}
async function retry(ctx: Context) {
  if (!config().enabled) return { scheduled: 0 };
  const rows = (await ctx.db.query("rewards").collect()).filter((r) => r.state !== "sent").slice(0, 100);
  for (const r of rows) await ctx.scheduler.runAfter(0, self.send, { id: r._id });
  return { scheduled: rows.length };
}
/** Crédite les comptes créés avant l'activation, une seule fois. Leurs votes passés ne comptent pas. */
export const creditAccounts = internalMutation({
  args: { dryRun: v.boolean() },
  handler: async (ctx, { dryRun }) => {
    if (!config().enabled) return { enabled: false, credited: 0 };
    const rewards = await ctx.db.query("rewards").collect();
    const welcomed = new Set(rewards.filter((r) => r.kind === "welcome").map((r) => r.subject));
    const users = (await ctx.db.query("users").collect()).filter((u) => !welcomed.has(u.subject));
    if (!dryRun) for (const user of users) await welcome(ctx, user);
    return { enabled: true, dryRun, credited: users.length };
  },
});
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
