// Régénère l'aperçu de partage et les icônes dans public/ : bun scripts/apercu.mjs
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const font = async (path) =>
  `url(data:font/woff2;base64,${(await readFile(new URL(`../node_modules/${path}`, import.meta.url))).toString("base64")})`;
const out = (name) => new URL(`../public/${name}`, import.meta.url).pathname;
const css = `
@font-face { font-family: Dela; src: ${await font("@fontsource/dela-gothic-one/files/dela-gothic-one-latin-400-normal.woff2")} }
@font-face { font-family: Brico; font-weight: 200 800; src: ${await font("@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2")} }
* { box-sizing: border-box; margin: 0 }
body { color: #241047; background: #ffd79b; overflow: hidden }
`;

// Le texte utile tient dans le carré central : WhatsApp recadre parfois l'image ainsi.
const share = `<style>${css}
body { width: 1200px; height: 630px; position: relative; font-family: Dela }
canvas { position: absolute; inset: 0 }
.b { position: absolute; border: 6px solid #241047; box-shadow: 10px 10px 0 #241047; line-height: 1; white-space: nowrap }
.c { left: 50%; translate: -50% }
.logo { top: 36px; font-size: 38px; background: #fff6e6; padding: 14px 24px 18px; border-width: 5px; box-shadow: 7px 7px 0 #241047 }
.un { top: 152px; font-size: 128px; background: #7a2b8e; color: #ffd79b; padding: 14px 36px 28px; rotate: -2.5deg; margin-left: -34px }
.deux { top: 310px; font-size: 128px; background: #7a2b8e; color: #ffd79b; padding: 14px 36px 28px; rotate: -2.5deg; margin-left: 0 }
.q { top: 532px; font: 800 31px/1 Brico; background: #fff6e6; padding: 14px 22px 17px; border-width: 5px; box-shadow: 7px 7px 0 #241047 }
.v { font-size: 58px; padding: 13px 22px 20px }
.p { left: 26px; top: 86px; background: #f2994a; rotate: -9deg }
.s { right: 22px; top: 478px; background: #d44f70; rotate: 8deg }
</style><canvas width="1200" height="630"></canvas>
<div class="b v p">Pwòp</div><div class="b v s">Slop</div>
<div class="b c un">I bon</div><div class="b c deux">konsa&nbsp;?</div>
<div class="b c logo">Slop ou Pwòp</div>
<div class="b c q">C'est de l'IA&nbsp;? À toi de voter</div>`;

const icon = (size) => `<style>${css}
body { width: ${size}px; height: ${size}px; background: #7a2b8e; color: #ffd79b; display: grid; place-items: center }
svg { width: 100%; height: 100%; display: block }
</style><svg viewBox="0 0 32 32"><text id="o" x="16" y="26" text-anchor="middle" font-family="Dela" font-size="32" fill="#ffd79b">ò</text></svg>`;

// Même trame que le fond du site (src/Hero.tsx).
function dither() {
  const bayer = (x, y, n = 8) =>
    n === 1
      ? 0
      : 4 * bayer(x % (n / 2), y % (n / 2), n / 2) + [0, 2, 3, 1][2 * +(y >= n / 2) + +(x >= n / 2)];
  const g = document.querySelector("canvas").getContext("2d");
  const T = (Math.PI * 2) / 64;
  g.fillStyle = "#f2994a";
  for (let y = 0; y < 158; y++)
    for (let x = 0; x < 300; x++) {
      const t =
        0.2 + 0.13 * Math.sin(x * T * 2 + Math.sin(y * T) * 1.6) + 0.1 * Math.cos(y * T * 3 - x * T);
      if (bayer(x % 8, y % 8) / 64 < t) g.fillRect(x * 4, y * 4, 4, 4);
    }
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.setContent(share);
  await page.evaluate(dither);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out("partage.png") });

  const shot = async (size) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(icon(size));
    await page.evaluate(async () => {
      await document.fonts.ready;
      // Centre le tracé réel du « ò », pas sa boîte de ligne.
      const c = document.createElement("canvas").getContext("2d");
      c.font = "32px Dela";
      const m = c.measureText("ò");
      const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
      const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
      const k = 25 / Math.max(h, w);
      const o = document.querySelector("#o");
      o.setAttribute("text-anchor", "start");
      o.setAttribute("font-size", String(32 * k));
      o.setAttribute("x", String(16 - (w * k) / 2 + m.actualBoundingBoxLeft * k));
      o.setAttribute("y", String(16 + (h * k) / 2 - m.actualBoundingBoxDescent * k));
    });
    return page.screenshot();
  };
  await writeFile(out("apple-touch-icon.png"), await shot(180));
  await writeFile(out("icone.png"), await shot(192));

  const sizes = [16, 32, 48];
  const pngs = [];
  for (const size of sizes) pngs.push(await shot(size));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  for (const [i, size] of sizes.entries()) {
    const at = 6 + 16 * i;
    head.set([size, size], at);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(pngs[i].length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += pngs[i].length;
  }
  await writeFile(out("favicon.ico"), Buffer.concat([head, ...pngs]));
} finally {
  await browser.close();
}
