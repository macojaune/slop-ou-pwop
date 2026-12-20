import assert from "node:assert/strict";
import { chromium } from "playwright";

const deployment = process.env.CONVEX_DEPLOYMENT;
if (
  !deployment?.startsWith("dev:") ||
  process.env.VITE_CONVEX_URL !== `https://${deployment.slice(4)}.convex.cloud`
)
  throw Error("Cible DEV requise");
const browser = await chromium.launch();
try {
  const pages = await Promise.all(
    [
      { width: 1440, height: 900 },
      { width: 390, height: 700 },
    ].map(async (viewport) => {
      const page = await browser.newPage({ viewport });
      const sockets = new Set();
      page.on("websocket", (socket) => sockets.add(new URL(socket.url()).hostname));
      await page.goto("http://localhost:5173/");
      await page.locator(".vcount").waitFor();
      assert(sockets.has(new URL(process.env.VITE_CONVEX_URL).hostname));
      assert.equal(await page.locator(".card .meta a").count(), 0, "Réservé aux fixtures");
      assert.equal(await page.locator(".card").count(), 16);
      await page.locator("#voter").evaluate((el) => el.scrollIntoView());
      await page.evaluate(() => document.fonts.ready);
      return page;
    }),
  );
  for (const [i, page] of pages.entries()) {
    const other = pages[1 - i];
    for (const keys of [["1", "ArrowRight"], ["2"], ["3", "ArrowLeft"]]) {
      const count = Number(await other.locator(".hbar b").last().innerText());
      const name = await page.locator(".vname").innerText();
      assert.match(await page.locator(".vmeta").innerText(), /fictif/);
      for (const key of keys) await page.keyboard.press(key);
      await page.waitForFunction((old) => document.querySelector(".vname")?.textContent !== old, name);
      await other.waitForFunction(
        (old) => Number(document.querySelector(".hbar b:last-of-type")?.textContent) === old + 1,
        count,
      );
      assert(
        await page
          .locator("#voter")
          .evaluate((el) => el.scrollHeight <= innerHeight && el.scrollWidth <= innerWidth),
      );
    }
  }
} finally {
  await browser.close();
}
