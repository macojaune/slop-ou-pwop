import { writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 1100 } });
  await page.goto(new URL("../docs/maquette-v5.html", import.meta.url).href);
  const data = await page.evaluate(async () => {
    await document.fonts.ready;
    return D.map(
      (
        [name, title, , price, caption, s, occasion, territory, type, accountHandle, yes, slop, year],
        i,
      ) => ({
        businessName: /exemple|ficti/i.test(name) ? name : `${name} exemple`,
        accountHandle: `@${accountHandle}`,
        sector: SECT[s][1],
        occasion,
        territory,
        type,
        yes,
        slop,
        text: `${title.replace("<br>", " ")} ${price} ${caption}`,
        publishedAt: Date.UTC(year || 2026, year ? 2 : 11, year ? 12 : 11 + (i % 9)),
      }),
    );
  });
  for (const i of data.keys()) {
    await page.evaluate((i) => {
      document.body.innerHTML = `<div class="fx" style="width:800px">${flyer(i)}</div>`;
    }, i);
    await page.locator(".flyer").screenshot({ path: `seed/flyers/${i}.png` });
  }
  await writeFile("seed/data.json", JSON.stringify(data, null, 2));
} finally {
  await browser.close();
}
