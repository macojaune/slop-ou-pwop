import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
export const taxonomy = {
  sector: ["Resto", "Traiteur", "Snack", "Soirée", "Bar", "Commerce", "Beauté"],
  occasion: ["Noël", "Réveillon", "Nouvel An", "Carnaval", "Toute l'année"],
  territory: ["Guadeloupe", "Martinique"],
  type: ["Flyer", "Menu", "Affiche 4x3", "Post Insta"],
};
export const metadata = {
  businessName: v.string(),
  accountHandle: v.string(),
  publishedAt: v.number(),
  sector: v.string(),
  occasion: v.string(),
  territory: v.string(),
  type: v.string(),
  text: v.string(),
  imageKey: v.string(),
  width: v.number(),
  height: v.number(),
};
export const status = v.union(v.literal("published"), v.literal("hidden"), v.literal("removed"));
export const voteFields = {
  visualId: v.id("visuals"),
  ai: v.union(v.literal("yes"), v.literal("no"), v.literal("unsure")),
  verdict: v.union(v.literal("pwop"), v.literal("slop"), v.null()),
};
export const proof = {
  visualId: v.id("visuals"),
  proofUrl: v.string(),
  contact: v.string(),
  reason: v.string(),
};
export default defineSchema({
  visuals: defineTable({
    ...metadata,
    counts: v.optional(
      v.object({
        yes: v.number(),
        no: v.number(),
        unsure: v.number(),
        pwop: v.number(),
        slop: v.number(),
        total: v.number(),
      }),
    ),
    status,
    sourceUrl: v.string(),
    publishedOnSiteAt: v.number(),
    createdBy: v.string(),
    fixture: v.boolean(),
  })
    .index("visible", ["status", "publishedOnSiteAt"])
    .index("image", ["imageKey"]),
  consents: defineTable({
    subject: v.string(),
    email: v.string(),
    source: v.string(),
    at: v.number(),
    enabled: v.boolean(),
    text: v.string(),
  }),
  users: defineTable({
    subject: v.string(),
    createdAt: v.number(),
    newsletter: v.boolean(),
    newsSeen: v.optional(v.boolean()),
    newsEmail: v.optional(v.string()),
    newsPending: v.optional(v.boolean()),
    revision: v.optional(v.id("consents")),
    busyUntil: v.optional(v.number()),
    zikak: v.string(),
    zikakVotes: v.optional(v.number()),
  }).index("subject", ["subject"]),
  rewards: defineTable({
    subject: v.string(),
    userId: v.id("users"),
    kind: v.optional(v.union(v.literal("welcome"), v.literal("vote_bonus"))),
    voteId: v.optional(v.id("votes")),
    day: v.optional(v.string()), // Anciens crédits par vote.
    amount: v.number(),
    occurredAt: v.string(),
    state: v.string(),
    attempt: v.number(),
    lease: v.optional(v.number()),
    receipt: v.optional(v.string()),
  }).index("account", ["subject", "userId"]),
  votes: defineTable({
    ...voteFields,
    deviceId: v.optional(v.string()),
    subject: v.optional(v.string()),
  })
    .index("account", ["subject", "visualId"])
    .index("device", ["deviceId", "visualId"]),
  submissions: defineTable({
    url: v.string(),
    note: v.string(),
    deviceId: v.optional(v.string()),
    subject: v.optional(v.string()),
    storageId: v.optional(v.id("_storage")),
    status: v.union(v.literal("pending"), v.literal("accepted"), v.literal("rejected")),
    visualId: v.optional(v.id("visuals")),
  }).index("status", ["status"]),
  removalRequests: defineTable({
    ...proof,
    status: v.union(v.literal("pending"), v.literal("closed")),
  }).index("status", ["status"]),
});
