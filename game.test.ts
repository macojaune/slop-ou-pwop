import limiter from "@convex-dev/rate-limiter/test";
import counter from "@convex-dev/sharded-counter/test";
import { makeFunctionReference } from "convex/server";
import { convexTest } from "convex-test";
import { expect, test, vi } from "vitest";
import schema from "./convex/schema";
import { api } from "./src/api";

const device = crypto.randomUUID();
const submission = { url: "https://instagram.com/p/abc", note: "" };
async function setup() {
  const t = convexTest(schema, {
    ...import.meta.glob("./convex/**/*.ts"),
    "./convex/_generated/api.ts": () => import("./src/api"),
  });
  counter.register(t);
  limiter.register(t);
  const admin = t.withIdentity({ subject: "admin", role: "admin" });
  await t.withIdentity({ subject: "visitor" }).mutation(api.game.propose, submission);
  const {
    submissions: [{ _id: id }],
  } = await admin.query(api.admin.queue);
  const publish = {
    id,
    businessName: "Test",
    accountHandle: "test",
    sector: "Bar",
    type: "Menu",
    occasion: "Noël",
    territory: "Guadeloupe",
    text: "",
    width: 10,
    height: 10,
    publishedAt: 1,
    imageKey: `images/${crypto.randomUUID()}.png`,
  };
  await admin.mutation(api.admin.publish, publish);
  const [{ _id: visualId }] = await t.query(api.game.gallery);
  return { t, admin, visualId, publish };
}
test("vote conditionnel, unicité et compteurs", async () => {
  const { t, visualId } = await setup();
  const vote = { visualId, ai: "no", verdict: null } as const;
  await expect(t.mutation(api.game.vote, vote)).rejects.toThrow(/Connexion/);
  await expect(
    t.withIdentity({ subject: "a" }).mutation(api.game.vote, { ...vote, verdict: "slop" }),
  ).rejects.toThrow();
  await expect(
    t.withIdentity({ subject: "a" }).mutation(api.game.vote, { ...vote, ai: "yes" }),
  ).rejects.toThrow();
  await t.withIdentity({ subject: "a" }).mutation(api.game.vote, vote);
  await expect(t.withIdentity({ subject: "a" }).mutation(api.game.vote, vote)).rejects.toThrow(/Déjà/);
  await t.withIdentity({ subject: "b" }).mutation(api.game.vote, {
    ...vote,
    ai: "unsure",
    verdict: "slop",
  });
  expect(await t.query(api.game.gallery)).toMatchObject([
    { total: 2, no: 1, unsure: 1, slop: 1, pwop: 0 },
  ]);
});
test("modération privée et votes conservés", async () => {
  const { t, admin, visualId: id, publish } = await setup();
  const params = { id, status: "hidden" } as const;
  await t
    .withIdentity({ subject: "a" })
    .mutation(api.game.vote, { visualId: id, ai: "yes", verdict: "pwop" });
  await t.mutation(api.game.remove, {
    device,
    visualId: id,
    proofUrl: submission.url,
    contact: "test",
    reason: "test",
  });
  const {
    requests: [request],
  } = await admin.query(api.admin.queue);
  for (const user of [t, t.withIdentity({ subject: "reader" })]) {
    await expect(user.query(api.admin.queue)).rejects.toThrow(/refusé/);
    await expect(user.mutation(api.admin.publish, publish)).rejects.toThrow(/refusé/);
    await expect(user.mutation(api.admin.reject, { id: publish.id })).rejects.toThrow(/refusé/);
    await expect(user.mutation(api.admin.moderate, params)).rejects.toThrow(/refusé/);
    await expect(user.mutation(api.admin.close, { id: request._id })).rejects.toThrow(/refusé/);
    await expect(user.action(api.admin.upload)).rejects.toThrow(/refusé/);
  }
  await admin.mutation(api.admin.close, { id: request._id });
  await admin.mutation(api.admin.moderate, params);
  expect(await t.query(api.game.gallery)).toEqual([]);
  expect(await t.query(api.game.stats)).toEqual({ visuals: 0, votes: 0 });
  await admin.mutation(api.admin.moderate, { id, status: "published" });
  expect(await t.query(api.game.gallery)).toMatchObject([{ pwop: 1 }]);
});

test("propositions filtrées et limitées par compte", async () => {
  const { t, admin } = await setup();
  await expect(
    t
      .withIdentity({ subject: "visitor" })
      .mutation(api.game.propose, { ...submission, url: "https://instagram.com.example.org/p/abc" }),
  ).rejects.toThrow();
  for (let n = 0; n < 2; n++)
    await t.withIdentity({ subject: "visitor" }).mutation(api.game.propose, submission);
  await expect(
    t.withIdentity({ subject: "visitor" }).mutation(api.game.propose, submission),
  ).rejects.toThrow(/Trop/);
  const { submissions } = await admin.query(api.admin.queue);
  await admin.mutation(api.admin.reject, { id: submissions[0]._id });
  expect((await admin.query(api.admin.queue)).submissions).toHaveLength(1);
});

test("fixtures désactivées par défaut et idempotentes", async () => {
  const { t } = await setup();
  const insert = makeFunctionReference<"mutation", { index: number }>("fixtures:insert");
  vi.stubEnv("SEED_DEV_URL", undefined);
  try {
    await expect(t.mutation(insert, { index: 0 })).rejects.toThrow(/désactivé/);
    vi.stubEnv("CONVEX_CLOUD_URL", "https://fixture.invalid");
    vi.stubEnv("SEED_DEV_URL", "https://fixture.invalid");
    for (let index = 0; index < 16; index++) {
      await t.mutation(insert, { index });
      await t.mutation(insert, { index });
    }
    const rows = (await t.query(api.game.gallery)).filter((v) => v.fixture);
    expect(rows).toHaveLength(16);
    expect(await t.query(api.game.stats)).toEqual({ visuals: 17, votes: 1600 });
    expect(rows.every((v) => v.total === 100 && v.pwop + v.slop === 100 - v.no)).toBe(true);
    await t
      .withIdentity({ subject: "a" })
      .mutation(api.game.vote, { visualId: rows[0]._id, ai: "no", verdict: null });
    const purge = makeFunctionReference<"mutation">("fixtures:purge");
    expect(await t.mutation(purge, {})).toEqual({ visuals: 16, votes: 1 });
    expect(await t.query(api.game.stats)).toEqual({ visuals: 1, votes: 0 });
    expect((await t.query(api.game.gallery)).some((v) => v.fixture)).toBe(false);
  } finally {
    vi.unstubAllEnvs();
  }
});
test("pagination, recherche, facettes et migration rejouable", async () => {
  const { t, visualId } = await setup();
  await t.run(async (ctx) => {
    const row = await ctx.db.get(visualId);
    if (!row) throw Error();
    const { _id, _creationTime, ...data } = row;
    for (let i = 0; i < 24; i++)
      await ctx.db.insert("visuals", { ...data, businessName: "Autre", counts: undefined });
  });
  const page = await t.query(api.game.page, { page: 2 });
  expect(page.items).toHaveLength(1);
  expect(page.counts.sector.Bar).toBe(25);
  expect((await t.query(api.game.page, { q: "AUTRE" })).total).toBe(24);
  for (const [dryRun, changed] of [
    [true, 24],
    [false, 24],
    [true, 0],
  ] as const)
    expect((await t.mutation(api.game.backfill, { dryRun })).changed).toBe(changed);
});

test("images privées, refus anonyme et suppression après rejet", async () => {
  const { t, admin } = await setup();
  const user = t.withIdentity({ subject: "visitor" });
  await expect(t.mutation(api.game.propose, submission)).rejects.toThrow();
  const image = new Uint8Array(
    await (await import("node:fs/promises")).readFile(
      "seed/flyers/" +
        (await import("node:fs")).readdirSync("seed/flyers").find((s) => s.endsWith(".png")),
    ),
  ).buffer;
  const data = { url: "", note: "", image };
  await expect(t.action(api.game.proposeImage, data)).rejects.toThrow();
  await user.action(api.game.proposeImage, data);
  const row = (await admin.query(api.admin.queue)).submissions.find((r) => r.storageId);
  if (!row?.storageId) throw Error();
  const args = { id: row._id };
  await expect(user.action(api.admin.preview, args)).rejects.toThrow();
  await expect(
    admin.mutation(api.admin.publish, { ...(await setup()).publish, ...args }),
  ).rejects.toThrow();
  await admin.mutation(api.admin.reject, args);
  expect(
    await t.run((ctx) => ctx.storage.get(row.storageId as NonNullable<typeof row.storageId>)),
  ).toBeNull();
});
test("consentement explicite et retrait sans Brevo, relance privée", async () => {
  const { t, admin } = await setup();
  const user = t.withIdentity({ subject: "visitor" });
  await expect(user.query(api.news.status)).rejects.toThrow();
  await expect(user.mutation(api.news.restart)).rejects.toThrow();
  await expect(t.action(api.news.change, { enabled: true, source: "bloc" })).rejects.toThrow();
  await user.mutation(api.news.record, {
    enabled: true,
    email: "fixture@example.invalid",
    source: "bloc",
  });
  expect(await admin.query(api.news.status)).toEqual({ configured: false, pending: 1, subscribed: 1 });
  await user.action(api.news.change, { enabled: false, source: "bloc" });
  expect((await admin.query(api.news.status)).subscribed).toBe(0);
  expect(await t.run((ctx) => ctx.db.query("consents").collect())).toHaveLength(2);
});
