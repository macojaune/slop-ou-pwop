import limiter from "@convex-dev/rate-limiter/test";
import counter from "@convex-dev/sharded-counter/test";
import { convexTest } from "convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { imageInfo } from "./cli/image";
import schema from "./convex/schema";
import { api } from "./src/api";

const token = "t".repeat(40);
const digest = async (text: string) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
const visual = {
  businessName: "Test",
  accountHandle: "test",
  sector: "Resto",
  type: "Menu",
  occasion: "Noël",
  territory: "Guadeloupe",
  text: "",
  width: 10,
  height: 10,
  publishedAt: Date.UTC(2026, 11, 1),
  imageKey: `images/${crypto.randomUUID()}.jpg`,
  sourceUrl: "https://www.instagram.com/p/abc",
};
function setup() {
  const t = convexTest(schema, {
    ...import.meta.glob("./convex/**/*.ts"),
    "./convex/_generated/api.ts": () => import("./src/api"),
  });
  counter.register(t);
  limiter.register(t);
  const call = (op: string, args: object = {}, key = token) =>
    t.fetch("/admin", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ op, args }),
    });
  return { t, call };
}
afterEach(() => vi.unstubAllEnvs());

test("API admin fermée sans jeton configuré ou valide", async () => {
  const { call } = setup();
  vi.stubEnv("ADMIN_API_TOKENS_SHA256", "");
  expect((await call("whoami")).status).toBe(401);
  vi.stubEnv("ADMIN_API_TOKENS_SHA256", `${"0".repeat(64)},${await digest(token)}`);
  expect((await call("whoami", {}, "x".repeat(40))).status).toBe(401);
  expect((await call("whoami", {}, "court")).status).toBe(401);
  expect((await call("create", visual, "x".repeat(40))).status).toBe(401);
  expect(await (await call("whoami")).json()).toEqual({
    actor: `cli:${(await digest(token)).slice(0, 8)}`,
  });
});

test("création, modération et refus de données invalides via le jeton", async () => {
  const { t, call } = setup();
  vi.stubEnv("ADMIN_API_TOKENS_SHA256", await digest(token));
  const created = await call("create", visual);
  expect(created.status).toBe(200);
  const { id } = await created.json();
  expect(await t.query(api.game.gallery)).toMatchObject([{ _id: id, sourceUrl: visual.sourceUrl }]);
  expect(await t.query(api.game.stats)).toEqual({ visuals: 1, votes: 0 });
  for (const bad of [
    { ...visual, sourceUrl: "http://example.org" },
    { ...visual, sector: "Garage" },
    { ...visual, imageKey: "images/../x.gif" },
    { ...visual, publishedAt: Date.now() + 86_400_000 },
  ]) {
    const response = await call("create", bad);
    expect(response.status).toBe(400);
  }
  expect((await call("moderate", { id, status: "hidden" })).status).toBe(200);
  expect(await t.query(api.game.stats)).toEqual({ visuals: 0, votes: 0 });
  const { visuals } = await (await call("queue")).json();
  expect(visuals).toMatchObject([
    { _id: id, status: "hidden", createdBy: expect.stringMatching(/^cli:/) },
  ]);
  expect((await call("inconnue")).status).toBe(400);
});

test("lecture des dimensions PNG, JPEG et WebP", () => {
  const png = new Uint8Array(32);
  png.set([0x89, 0x50, 0x4e, 0x47], 0);
  new DataView(png.buffer).setUint32(16, 800);
  new DataView(png.buffer).setUint32(20, 1000);
  expect(imageInfo(png)).toEqual({ ext: "png", width: 800, height: 1000 });
  const jpg = new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x04, 0xb0, 0x03, 0x20,
    0, 0, 0, 0,
  ]);
  expect(imageInfo(jpg)).toEqual({ ext: "jpg", width: 800, height: 1200 });
  const webp = new Uint8Array(32);
  webp.set(new TextEncoder().encode("RIFF"), 0);
  webp.set(new TextEncoder().encode("WEBPVP8X"), 8);
  webp.set([0x1f, 0x03, 0x00, 0xe7, 0x03, 0x00], 24);
  expect(imageInfo(webp)).toEqual({ ext: "webp", width: 800, height: 1000 });
  expect(() => imageInfo(new Uint8Array(40))).toThrow(/non reconnue/);
});
