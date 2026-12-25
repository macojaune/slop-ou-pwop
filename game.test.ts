import limiter from "@convex-dev/rate-limiter/test";
import counter from "@convex-dev/sharded-counter/test";
import { anyApi, makeFunctionReference } from "convex/server";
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
    source: "connexion",
  });
  expect(await admin.query(api.news.status)).toEqual({ configured: false, pending: 1, subscribed: 1 });
  await user.action(api.news.change, { enabled: false, source: "bloc" });
  expect((await admin.query(api.news.status)).subscribed).toBe(0);
  const consents = await t.run((ctx) => ctx.db.query("consents").collect());
  expect(consents.map((c) => [c.source, c.enabled])).toEqual([
    ["connexion", true],
    ["bloc", false],
  ]);
});
test("ZIKAK fermé par défaut et réservé aux admins", async () => {
  const { t, admin } = await setup();
  await expect(t.query(api.zikak.status)).rejects.toThrow();
  await expect(t.withIdentity({ subject: "reader" }).mutation(api.zikak.restart)).rejects.toThrow();
  expect(await admin.query(api.zikak.status)).toMatchObject({
    configured: false,
    enabled: false,
    pending: 0,
  });
});
test("ZIKAK distingue la configuration de l'activation sans exposer de secrets", async () => {
  const { admin, t } = await setup();
  vi.stubEnv("ZIKAK_SYNC_ENABLED", undefined);
  vi.stubEnv("ZIKAK_API_ORIGIN", "https://fixture.invalid");
  vi.stubEnv("ZIKAK_INTEGRATION_TOKEN", "fixture");
  vi.stubEnv("CLERK_SECRET_KEY", "fixture");
  try {
    expect((await t.query(api.game.deck, {})).rewards).toBeNull();
    expect(await admin.query(api.zikak.status)).toEqual({
      configured: true,
      enabled: false,
      signupPoints: 5,
      votesPerBonus: 10,
      bonusPoints: 1,
      dailyCap: null,
      states: {},
      pending: 0,
    });
    vi.stubEnv("ZIKAK_SYNC_ENABLED", "true");
    expect(await admin.query(api.zikak.status)).toMatchObject({ configured: true, enabled: true });
    expect((await t.query(api.game.deck, {})).rewards).toEqual({
      signupPoints: 5,
      votesPerBonus: 10,
      bonusPoints: 1,
    });
    vi.stubEnv("ZIKAK_INTEGRATION_TOKEN", undefined);
    expect(await admin.query(api.zikak.status)).toMatchObject({ configured: false, enabled: false });
    expect((await t.query(api.game.deck, {})).rewards).toBeNull();
  } finally {
    vi.unstubAllEnvs();
  }
});
test("ZIKAK isole les gains par compte et préserve les anciens montants même hors activation", async () => {
  const { t } = await setup();
  await expect(t.query(api.zikak.mine)).rejects.toThrow(/Connexion/);
  const subject = "fixture-player";
  const player = t.withIdentity({ subject });
  const empty = {
    enabled: false,
    earned: 0,
    pending: 0,
    blocked: 0,
    votesToBonus: 10,
    signupPoints: 5,
    bonusPoints: 1,
    votesPerBonus: 10,
  };
  expect(await player.query(api.zikak.mine)).toEqual(empty);
  await t.run(async (ctx) => {
    const accounts = await ctx.db.query("users").collect();
    expect(accounts.map((u) => u.subject)).toEqual(["visitor"]);
    const userId = await ctx.db.insert("users", {
      subject,
      createdAt: 1,
      newsletter: false,
      zikak: "pending",
      zikakVotes: 24,
    });
    const row = { userId, subject, occurredAt: new Date().toISOString(), attempt: 1 };
    await ctx.db.insert("rewards", { ...row, state: "sent", amount: 3, kind: "welcome" });
    await ctx.db.insert("rewards", { ...row, state: "sent", amount: 1, receipt: "privé" });
    await ctx.db.insert("rewards", { ...row, state: "pending", amount: 1, attempt: 0 });
    await ctx.db.insert("rewards", { ...row, state: "retry", amount: 1, attempt: 6 });
    await ctx.db.insert("rewards", { ...row, state: "identity_unresolved", amount: 1 });
    await ctx.db.insert("rewards", { ...row, state: "blocked_409", amount: 1 });
    await ctx.db.insert("rewards", { ...row, state: "retry", amount: 1, attempt: 7 });
    await ctx.db.insert("rewards", {
      ...row,
      state: "sent",
      amount: 5,
      subject: "visitor",
      userId: accounts[0]._id,
    });
  });
  expect(await player.query(api.zikak.mine)).toEqual({
    ...empty,
    earned: 4,
    pending: 3,
    blocked: 2,
    votesToBonus: 6,
  });
  expect(await t.withIdentity({ subject: "visitor" }).query(api.zikak.mine)).toEqual({
    ...empty,
    earned: 5,
  });
});
test("ZIKAK attend la liaison, reprend les reçus et distingue les conflits", async () => {
  const { deliver, outcome } = await import("./convex/zikak");
  for (const code of [400, 401, 409, 413, 415, 422]) expect(outcome(code)).toBe("blocked_" + code);
  expect(outcome(409, "identity_unresolved")).toBe("identity_unresolved");
  expect(outcome(500)).toBe("retry");
  const row = {
    subject: "fixture",
    voteId: "demo",
    amount: 1,
    occurredAt: new Date().toISOString(),
    attempt: 0,
  };
  const mock = vi.fn();
  vi.stubGlobal("fetch", mock);
  vi.stubEnv("ZIKAK_SYNC_ENABLED", "true");
  vi.stubEnv("ZIKAK_API_ORIGIN", "https://fixture.invalid");
  vi.stubEnv("ZIKAK_INTEGRATION_TOKEN", "fixture");
  vi.stubEnv("CLERK_SECRET_KEY", "fixture");
  try {
    const identity = { subject_id: row.subject, application_id: "demo", can_sync_points: false };
    mock.mockResolvedValueOnce(Response.json(identity));
    expect((await deliver(row, [])).state).toBe("identity_unresolved");
    expect(mock).toHaveBeenCalledTimes(1);
    mock
      .mockResolvedValueOnce(Response.json({ ...identity, can_sync_points: true }))
      .mockResolvedValueOnce(Response.json({ error: "identity_unresolved" }, { status: 409 }));
    expect((await deliver(row, [])).state).toBe("identity_unresolved");
    mock.mockResolvedValueOnce(
      Response.json({
        batch_id: "vote-demo",
        entries_count: 1,
        applied: true,
        application_id: "demo",
        applied_at: row.occurredAt,
      }),
    );
    expect((await deliver({ ...row, attempt: 1 }, [])).state).toBe("sent");
    expect(mock.mock.calls.at(-1)?.[1].method).toBe("GET");
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
test("masquer et clore exige le rôle admin et ne rejoue pas un retrait", async () => {
  const { t, admin, visualId } = await setup();
  await t.mutation(api.game.remove, {
    device,
    visualId,
    contact: "fixture",
    reason: "test",
    proofUrl: submission.url,
  });
  const args = { id: (await admin.query(api.admin.queue)).requests[0]._id, hide: true };
  await expect(t.mutation(api.admin.close, args)).rejects.toThrow();
  await admin.mutation(api.admin.close, args);
  expect((await admin.query(api.admin.queue)).requests).toHaveLength(0);
  expect((await t.query(api.game.stats)).visuals).toBe(0);
  await expect(admin.mutation(api.admin.close, args)).rejects.toThrow();
});

test("ZIKAK crédite une inscription puis chaque dizaine de votes, même sur plusieurs jours", async () => {
  const { t, visualId, admin } = await setup();
  const voter = t.withIdentity({ subject: "fixture-voter" });
  const existing = t.withIdentity({ subject: "before" });
  await existing.mutation(api.game.register);
  const vote = { visualId, ai: "no", verdict: null } as const;
  await existing.mutation(api.game.vote, vote);
  const ids = await t.run(async (ctx) => {
    const row = await ctx.db.get(visualId);
    if (!row) throw Error();
    const { _id, _creationTime, ...data } = row;
    const ids = [visualId];
    for (let i = 1; i < 210; i++) ids.push(await ctx.db.insert("visuals", { ...data, fixture: true }));
    return ids;
  });
  const movements = () => t.run((ctx) => ctx.db.query("rewards").collect());
  vi.useFakeTimers();
  vi.stubEnv("ZIKAK_SYNC_ENABLED", "true");
  vi.stubEnv("ZIKAK_API_ORIGIN", "https://fixture.invalid");
  vi.stubEnv("ZIKAK_INTEGRATION_TOKEN", "fixture");
  vi.stubEnv("CLERK_SECRET_KEY", "fixture");
  const posts: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.startsWith("https://api.clerk.com/"))
      return Response.json({
        id: "fixture-voter",
        primary_email_address_id: "mail",
        email_addresses: [
          { id: "mail", email_address: "fixture@example.test", verification: { status: "verified" } },
        ],
      });
    const data = JSON.parse(String(init.body));
    const application_id = "slop-ou-pwop-dev";
    if (url.endsWith("/subjects/resolve"))
      return Response.json({ subject_id: data.subject_id, application_id, can_sync_points: true });
    posts.push(data.entries[0]);
    return Response.json({
      application_id,
      batch_id: data.batch_id,
      entries_count: 1,
      applied: true,
      applied_at: new Date().toISOString(),
    });
  });
  try {
    await existing.mutation(api.game.register);
    for (const visualId of ids.slice(1, 10))
      await existing.mutation(api.game.vote, { ...vote, visualId });
    expect(await movements()).toEqual([]);
    expect(await existing.query(api.zikak.mine)).toMatchObject({
      enabled: true,
      earned: 0,
      votesToBonus: 1,
    });
    await voter.mutation(api.game.register);
    await voter.mutation(api.game.register);
    expect(await voter.query(api.zikak.mine)).toMatchObject({ earned: 0, pending: 5 });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(posts).toMatchObject([{ reason: "welcome", reference: "welcome-fixture-voter", amount: 5 }]);
    for (const visualId of ids.slice(0, 9)) await voter.mutation(api.game.vote, { ...vote, visualId });
    await expect(voter.mutation(api.game.vote, vote)).rejects.toThrow(/Déjà/);
    await expect(
      voter.mutation(api.game.vote, { ...vote, visualId: ids[9], ai: "yes" }),
    ).rejects.toThrow();
    expect(await movements()).toHaveLength(1);
    vi.setSystemTime(Date.now() + 86400000);
    await voter.mutation(api.game.vote, { ...vote, visualId: ids[9], ai: "unsure", verdict: "pwop" });
    expect(await voter.query(api.zikak.mine)).toMatchObject({ earned: 5, pending: 1, votesToBonus: 10 });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await voter.query(api.zikak.mine)).toMatchObject({ earned: 6, pending: 0, votesToBonus: 10 });
    expect(await movements()).toHaveLength(2);
    for (const visualId of ids.slice(10, 19)) await voter.mutation(api.game.vote, { ...vote, visualId });
    expect(await movements()).toHaveLength(2);
    await voter.mutation(api.game.vote, { ...vote, visualId: ids[19], ai: "yes", verdict: "slop" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const rows = await movements();
    expect(rows.map((r) => [r.kind, r.amount, r.state])).toEqual([
      ["welcome", 5, "sent"],
      ["vote_bonus", 1, "sent"],
      ["vote_bonus", 1, "sent"],
    ]);
    expect(posts.slice(1)).toMatchObject(
      rows.slice(1).map((r) => ({ reason: "vote_bonus", reference: `vote-${r.voteId}`, amount: 1 })),
    );
    expect(rows[1].voteId).not.toEqual(rows[2].voteId);
    // 21 paliers le même jour, en respectant la limite de débit des votes.
    for (let i = 20; i < ids.length; i += 10) {
      vi.setSystemTime(Date.now() + 60000);
      for (const visualId of ids.slice(i, i + 10))
        await voter.mutation(api.game.vote, { ...vote, visualId });
      await t.finishAllScheduledFunctions(vi.runAllTimers);
    }
    const credits = await movements();
    expect(credits).toHaveLength(22);
    expect(credits.reduce((sum, row) => sum + row.amount, 0)).toBe(26);
    expect(await admin.mutation(api.zikak.restart)).toEqual({ scheduled: 0 });
    // Les comptes antérieurs à l'activation reçoivent leur bonus une fois, sans leurs anciens votes.
    const credit = (dryRun: boolean) => t.mutation(anyApi.zikak.creditAccounts, { dryRun });
    expect(await credit(true)).toMatchObject({ credited: 2 });
    expect(await movements()).toHaveLength(22);
    expect(await credit(false)).toMatchObject({ credited: 2 });
    expect(await credit(false)).toMatchObject({ credited: 0 });
    const added = (await movements()).slice(22);
    expect(added.map((r) => [r.subject, r.kind, r.amount])).toEqual([
      ["visitor", "welcome", 5],
      ["before", "welcome", 5],
    ]);
  } finally {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});

async function menus(names: string[]) {
  const { t, visualId } = await setup();
  const voter = t.withIdentity({ subject: "player" });
  await t.run(async (ctx) => {
    const row = await ctx.db.get(visualId);
    if (!row) throw Error();
    const { _id, _creationTime, ...data } = row;
    for (const [i, businessName] of names.entries()) {
      await ctx.db.insert("visuals", {
        ...data,
        businessName,
        publishedOnSiteAt: row.publishedOnSiteAt + names.length - i,
        imageKey: `images/${i}.png`,
      });
    }
  });
  return { t, voter, gallery: await t.query(api.game.gallery) };
}

test("le jeu espace quatre menus du même commerce et conserve le choix de la galerie", async () => {
  const { t, voter, gallery } = await menus(["A", "A", "A", "A", "B", "C"]);
  const picked = gallery[2]._id;
  const manual = await voter.query(api.game.deck, { selected: picked });
  expect(manual.items[0]._id).toBe(picked);
  expect(manual.items.map((row) => row.businessName)).toEqual(["A", "Test", "A"]);
  const wrap = await voter.query(api.game.deck, { selected: gallery[3]._id });
  expect(wrap.items[1]._id).toBe(gallery[0]._id);

  let selected: typeof picked | undefined;
  for (const [done, expected] of ["A", "B", "A", "C", "A", "Test", "A"].entries()) {
    const deck = await voter.query(api.game.deck, { selected });
    expect(deck).toMatchObject({ done, remaining: gallery.length - done });
    if (selected) expect(deck.items.some((v) => v._id === selected)).toBe(true);
    const [current] = deck.items;
    expect(current.businessName).toBe(expected);
    selected = current._id;
    await voter.mutation(api.game.vote, { visualId: selected, ai: "no", verdict: null });
  }
  expect((await voter.query(api.game.deck, {})).remaining).toBe(0);
  expect(await t.query(api.game.gallery)).toEqual(gallery.map((v) => ({ ...v, no: 1, total: 1 })));
});

test("le jeu garde de quoi alterner quand les menus similaires sont les plus anciens", async () => {
  const { voter, gallery } = await menus(["B", "Test", "Test"]);
  expect((await voter.query(api.game.deck, {})).items.map((r) => r.businessName)).toEqual([
    "Test",
    "B",
    "Test",
  ]);
  await voter.mutation(api.game.vote, { visualId: gallery[0]._id, ai: "no", verdict: null });
  const deck = await voter.query(api.game.deck, {});
  expect(deck.remaining).toBe(3);
  expect(deck.items.slice(0, 3)).toEqual(gallery.slice(1));
});
